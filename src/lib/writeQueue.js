import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./localDb.js";
import { supabase } from "./supabaseClient.js";
import { withTimeout } from "./fetchTimeout.js";
import { getIsOnline } from "./connectivity.js";

// Toda escritura de EvenCapital pasa por acá (ver offlineSupabase.js) y
// queda encolada, haya o no señal — online, un drenador la vacía casi
// enseguida; offline, se acumula hasta reconectar (ver syncEngine.js).

export function generateLocalId() {
  return `tmp_${crypto.randomUUID()}`;
}

// Con escrituras siempre optimistas (2026-12-13, ver PENDIENTES.md), nada
// más dispara la subida real -- antes, con señal, la escritura YA viajaba
// sola a Supabase; ahora siempre queda encolada primero, así que la cola
// tiene que empujarse sola para no depender de que cada pantalla llame a
// reload()/runFullSync después de guardar (varias ya lo hacían, por otro
// motivo, pero confiar en eso a ciegas es frágil). Debounce de 300ms: una
// pantalla que encola 2-3 cosas seguidas (ej. una transacción + su
// recurrente) dispara un solo drenado, no uno por cada una.
let scheduledDrainTimer = null;
function scheduleDrain() {
  if (!getIsOnline()) return;
  clearTimeout(scheduledDrainTimer);
  scheduledDrainTimer = setTimeout(() => { drainQueue(); }, 300);
}

export async function enqueue(table, op, targetId, payload, meta = {}) {
  await db.write_queue.add({ table, op, targetId, payload, onConflict: meta.onConflict || null, createdAt: Date.now(), status: "pending" });
  scheduleDrain();
}

// Agrupa por (tabla, fila) preservando el orden de llegada — una fila nueva
// creada offline y editada offline otra vez colapsa a un solo insert con el
// payload final; un hard_delete sobre algo que nunca llegó a existir en el
// servidor descarta el grupo entero (op:"noop"); un hard_delete sobre una
// fila que YA existía gana sobre cualquier update pendiente (una vez
// borrada, el resto del grupo no importa).
export function compactQueue(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = `${e.table}::${e.targetId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const result = [];
  for (const group of groups.values()) {
    const rawIds = group.map((e) => e.id);
    const first = group[0];
    if (first.op === "upsert") {
      const merged = group.reduce((acc, e) => ({ ...acc, ...e.payload }), {});
      result.push({ table: first.table, op: "upsert", targetId: first.targetId, payload: merged, onConflict: first.onConflict, rawIds });
      continue;
    }
    const isNewRow = first.op === "insert";
    const hasHardDelete = group.some((e) => e.op === "hard_delete");
    if (isNewRow && hasHardDelete) {
      result.push({ table: first.table, op: "noop", targetId: first.targetId, payload: null, rawIds });
      continue;
    }
    if (hasHardDelete) {
      result.push({ table: first.table, op: "hard_delete", targetId: first.targetId, payload: null, rawIds });
      continue;
    }
    const merged = group.reduce((acc, e) => ({ ...acc, ...e.payload }), {});
    result.push({ table: first.table, op: isNewRow ? "insert" : "update", targetId: first.targetId, payload: merged, rawIds });
  }
  return result;
}

// Reemplaza cualquier FK que todavía apunte a un id temporal ya resuelto en
// ESTE drenado (account_id, to_account_id, category_id, payment_account_id, etc.)
function remapPayloadIds(payload, idMap) {
  if (!payload) return payload;
  const out = { ...payload };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" && v.startsWith("tmp_") && idMap.has(v)) out[k] = idMap.get(v);
  }
  return out;
}

// Distingue un error REAL de Postgres (el pedido llegó al servidor y lo
// rechazó por un motivo que reintentar sin cambiar nada no va a resolver
// nunca, ej. un índice único, una violación de RLS) de uno transitorio (sin
// señal, timeout, portal cautivo -- `withTimeout`/supabase-js tiran una
// excepción sin `.code`, o un `AbortError`). Un código de error de Postgres
// es un SQLSTATE: 5 caracteres, letras mayúsculas y dígitos.
export function isPermanentError(e) {
  return typeof e?.code === "string" && /^[0-9A-Z]{5}$/.test(e.code);
}

// Agrupa (mismo table+targetId) los fallos permanentes marcados por
// drainQueue, para mostrar UNA fila por cambio real en el cartel de "no se
// pudo guardar" (ver FailedWritesBanner.jsx), no una por cada entrada cruda
// de la cola -- reusa compactQueue, que ya hace exactamente ese agrupado.
export async function getFailedQueueItems() {
  const failed = await db.write_queue.where("status").equals("failed").sortBy("id");
  if (!failed.length) return [];
  return compactQueue(failed).map((entry) => {
    const raws = failed.filter((f) => entry.rawIds.includes(f.id));
    return { ...entry, error: raws[raws.length - 1]?.error || null };
  });
}

// Vuelve a poner "pending" (se reintenta en el próximo drenado) o abandona
// del todo (ej. "ya existe, no hay nada que arreglar") un cambio marcado
// como fallo permanente -- ver FailedWritesBanner.jsx.
export async function retryQueueItem(rawIds) {
  await db.write_queue.where("id").anyOf(rawIds).modify({ status: "pending", error: null });
}

export async function discardQueueItem(rawIds) {
  await db.write_queue.bulkDelete(rawIds);
}

// Para el banner (ver FailedWritesBanner.jsx) -- se actualiza solo cuando
// cambia write_queue (nuevo fallo, un Reintentar/Descartar), vía Dexie.
export function useFailedQueueItems() {
  return useLiveQuery(() => getFailedQueueItems(), [], []) || [];
}

// Vacía la cola contra Supabase. Se asume llamada solo con señal real
// (el caller, syncEngine.js, ya lo confirmó vía useConnectivity). Un grupo
// que falla por algo TRANSITORIO queda con sus entradas originales todavía
// "pending" — se reintenta solo en el próximo drenado, sin bloquear a los
// demás grupos (salvo que dependan de un id temporal que ese grupo todavía
// no resolvió). Un fallo PERMANENTE pasa a "failed" en vez de reintentarse
// en silencio para siempre -- ver getFailedQueueItems/FailedWritesBanner.
//
// Guard de concurrencia: ahora se llama desde 2 lugares que pueden
// solaparse en el tiempo (runFullSync Y el drenado propio que dispara
// scheduleDrain en cada enqueue) -- sin esto, 2 drenados a la vez podrían
// leer el mismo "pending" antes de que ninguno termine de procesarlo, y
// subir la misma fila 2 veces.
let draining = false;
export async function drainQueue() {
  if (draining) return;
  draining = true;
  try {
    await drainQueueOnce();
  } finally {
    draining = false;
  }
}

async function drainQueueOnce() {
  const pending = await db.write_queue.where("status").equals("pending").sortBy("id");
  if (!pending.length) return;
  const compacted = compactQueue(pending);
  const idMap = new Map();

  for (const entry of compacted) {
    const { table, op, targetId, rawIds, onConflict } = entry;
    const payload = remapPayloadIds(entry.payload, idMap);
    try {
      if (op === "noop") {
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "insert") {
        const { id: _drop, ...row } = payload;
        const { data, error } = await withTimeout((signal) => supabase.from(table).insert(row).select().single().abortSignal(signal));
        if (error) throw error;
        idMap.set(targetId, data.id);
        await db.table(table).delete(targetId);
        await db.table(table).put(data);
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "update") {
        const realId = idMap.get(targetId) || targetId;
        const { error } = await withTimeout((signal) => supabase.from(table).update(payload).eq("id", realId).abortSignal(signal));
        if (error) throw error;
        await db.table(table).update(realId, payload).catch(() => {});
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "hard_delete") {
        const realId = idMap.get(targetId) || targetId;
        const { error } = await withTimeout((signal) => supabase.from(table).delete().eq("id", realId).abortSignal(signal));
        if (error) throw error;
        await db.table(table).delete(realId);
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "upsert") {
        const { data, error } = await withTimeout((signal) => supabase.from(table).upsert(payload, { onConflict }).select().single().abortSignal(signal));
        if (error) throw error;
        await db.table(table).put(data);
        await db.write_queue.bulkDelete(rawIds);
      }
    } catch (e) {
      if (isPermanentError(e)) {
        await db.write_queue.where("id").anyOf(rawIds).modify({ status: "failed", error: e.message || String(e) });
      } else {
        // Transitorio -- se reintenta solo, en silencio, en el próximo drenado.
        console.error(`writeQueue: no se pudo sincronizar ${table}/${targetId} (${op})`, e);
      }
    }
  }
}
