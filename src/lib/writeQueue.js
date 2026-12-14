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
  // Si esta misma fila tenía un fallo permanente viejo (ver
  // getFailedQueueItems/FailedWritesBanner) sin resolver, esta edición
  // nueva lo retoma -- se reincorpora como "pending" para que el próximo
  // drenado lo compacte junto con el cambio nuevo (compactQueue agrupa por
  // table+targetId sin mirar el status), en orden, en vez de quedar
  // huérfano esperando un Reintentar manual que lo pisaría con el payload
  // viejo.
  await db.write_queue.where({ table, targetId, status: "failed" }).modify({ status: "pending", error: null });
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

// Distingue un error REAL de Postgres/PostgREST (el pedido llegó al
// servidor y lo rechazó por un motivo que reintentar sin cambiar nada no va
// a resolver nunca, ej. un índice único, una violación de RLS, 0 filas
// donde `.single()` esperaba una) de uno transitorio (sin señal, timeout,
// portal cautivo -- `withTimeout`/supabase-js tiran una excepción sin
// `.code`, o un `AbortError`). Dos formas de código reales: un SQLSTATE de
// Postgres (5 caracteres, letras mayúsculas y dígitos) o un código propio
// de PostgREST (siempre arranca con "PGRST", ej. "PGRST116" de
// `.single()` con 0 o 2+ filas).
export function isPermanentError(e) {
  return typeof e?.code === "string" && (/^[0-9A-Z]{5}$/.test(e.code) || e.code.startsWith("PGRST"));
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

// Vuelve a poner "pending" un cambio marcado como fallo permanente, y
// dispara el drenado -- sin este segundo paso, el cartel lo daba por
// resuelto (desaparecía de la lista de "failed") pero nada lo subía de
// verdad hasta que algo más disparara la cola.
export async function retryQueueItem(rawIds) {
  await db.write_queue.where("id").anyOf(rawIds).modify({ status: "pending", error: null });
  scheduleDrain();
}

// Abandona un cambio ("ya existe, no hay nada que arreglar") -- además de
// sacarlo de la cola, corrige la copia local contra lo que el servidor
// REALMENTE tiene (antes solo se borraba la entrada de la cola, dejando lo
// que `offlineSupabase` ya había escrito optimista en Dexie como si fuera
// válido, hasta el próximo resync completo de respaldo).
export async function discardQueueItem(rawIds, { table, op, targetId, payload } = {}) {
  await db.write_queue.bulkDelete(rawIds);
  if (!table || !targetId || targetId.startsWith("upsert::")) return;

  if (op === "insert") {
    // El id LOCAL de un insert que falló nunca llegó a existir en el
    // servidor (el insert entero fue rechazado) -- no hay nada que buscar
    // bajo ESE id. El caso real que motiva esto: 2 dispositivos crean el
    // mismo marcador casi a la vez, uno gana (bajo OTRO id, real) y el
    // otro choca contra el índice único -- la fila que sí existe nunca va
    // a aparecer buscando por el id de acá, hace falta un resync de la
    // tabla entera para que se vea. Se borra el fantasma local y se
    // dispara ese resync en segundo plano (no bloquea el botón).
    await db.table(table).delete(targetId);
    const userId = payload?.user_id;
    if (userId) {
      import("./syncEngine.js")
        .then(({ runFullSync }) => runFullSync(userId))
        .catch((e) => console.error("discardQueueItem: no se pudo resincronizar después de descartar", e));
    }
    return;
  }

  // update/hard_delete: targetId acá SÍ es un id real existente (o lo era)
  // del lado del servidor -- un lookup puntual alcanza.
  try {
    const { data } = await withTimeout((signal) => supabase.from(table).select("*").eq("id", targetId).maybeSingle().abortSignal(signal), undefined, { cancelable: false });
    if (data) await db.table(table).put(data);
    else await db.table(table).delete(targetId);
  } catch (e) {
    console.error("discardQueueItem: no se pudo corregir la copia local (se autocorrige solo en el próximo pull)", e);
  }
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

// Una vez que el servidor YA aceptó la escritura, un fallo al espejarla en
// Dexie (cuota, conflicto local) no debe volver a intentar la escritura en
// el servidor -- eso la duplicaría. Se traga acá (con log), Dexie queda
// desactualizado hasta el próximo pull en vez de arriesgar un duplicado.
async function mirrorLocal(fn) {
  try {
    await fn();
  } catch (e) {
    console.error("writeQueue: la copia local no se pudo actualizar después de una subida exitosa (se autocorrige solo en el próximo pull)", e);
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
        const { data, error } = await withTimeout((signal) => supabase.from(table).insert(row).select().single().abortSignal(signal), undefined, { cancelable: false });
        if (error) throw error;
        idMap.set(targetId, data.id);
        // Transacción única (no 2 awaits sueltos): para que un useLiveQuery
        // nunca vea un instante intermedio sin la fila (ni con el id viejo
        // ni con el nuevo todavía) -- eso podía hacer rebotar una pantalla
        // que acababa de navegar a ese id.
        await mirrorLocal(() => db.transaction("rw", db.table(table), async () => {
          await db.table(table).delete(targetId);
          await db.table(table).put(data);
        }));
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "update") {
        const realId = idMap.get(targetId) || targetId;
        const { error } = await withTimeout((signal) => supabase.from(table).update(payload).eq("id", realId).abortSignal(signal), undefined, { cancelable: false });
        if (error) throw error;
        await mirrorLocal(() => db.table(table).update(realId, payload));
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "hard_delete") {
        const realId = idMap.get(targetId) || targetId;
        const { error } = await withTimeout((signal) => supabase.from(table).delete().eq("id", realId).abortSignal(signal), undefined, { cancelable: false });
        if (error) throw error;
        await mirrorLocal(() => db.table(table).delete(realId));
        await db.write_queue.bulkDelete(rawIds);
      } else if (op === "upsert") {
        const { data, error } = await withTimeout((signal) => supabase.from(table).upsert(payload, { onConflict }).select().single().abortSignal(signal), undefined, { cancelable: false });
        if (error) throw error;
        await mirrorLocal(() => db.table(table).put(data));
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
