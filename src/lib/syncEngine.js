import { supabase } from "./supabaseClient.js";
import { db } from "./localDb.js";
import { drainQueue } from "./writeQueue.js";
import {
  generateDueRecurring, runCreditCardAutoPay, seedDefaults, fetchAllRows, DEFAULT_SETTINGS,
} from "./evenCapitalData.js";
import { reconcileEvenGroup } from "./evenGroupSync.js";
import { probeOnline } from "./connectivity.js";

const MM_TABLES = [
  "mm_account_groups", "mm_accounts", "mm_categories", "mm_recurring",
  "sl_mm_links", "mm_transactions", "mm_description_rules", "mm_bookmarks",
];

// Red de seguridad: aunque las 8 tablas ya son de borrado blando (así que un
// pull incremental nunca debería perder nada), cada tanto se vuelve a traer
// todo de cero -- cubre cualquier corrupción/desfase del cursor que no
// hayamos previsto (ej. una fila que por lo que sea no actualizó
// updated_at). Barato (1 vez al día) comparado con el costo de antes
// (traer todo siempre, en cada sync).
const FULL_RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Margen de solapamiento al retomar desde el cursor guardado -- cubre el
// caso límite de 2 filas con el mismo updated_at justo en el borde (updates
// concurrentes en el mismo instante): sin esto, una de las dos podría
// quedar afuera para siempre. Reprocesar de más es gratis (bulkPut es
// idempotente, pisa la misma fila con el mismo dato).
const CURSOR_OVERLAP_MS = 5000;

function sinceCursor(query, cursor) {
  return cursor ? query.gt("updated_at", cursor) : query;
}

// Pura (sin Supabase/Dexie) para poder testearla sola -- decide si hay que
// retomar desde el cursor guardado (restándole el margen de solapamiento) o
// forzar un pull completo (primera vez en este dispositivo, o toca el
// resync periódico de arriba).
export function resolvePullCursor(cursorValue, lastFullPullAt, now = Date.now()) {
  const dueForFullResync = now - (lastFullPullAt || 0) > FULL_RESYNC_INTERVAL_MS;
  if (!cursorValue || dueForFullResync) return null;
  const parsed = new Date(cursorValue).getTime();
  // Un cursor corrupto (no debería pasar nunca, pero si pasa) es mejor
  // tratarlo como "sin cursor" -- un pull completo de más, no reventar
  // runFullSync entero y dejar el sync trabado hasta corregirlo a mano.
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed - CURSOR_OVERLAP_MS).toISOString();
}

// Pura -- el nuevo cursor a guardar es el updated_at más reciente entre las
// filas recién traídas y el cursor anterior (nunca retrocede, ni con un pull
// incremental vacío que no trajo nada nuevo).
export function computeNextCursor(rows, previousCursorValue) {
  const prevMax = previousCursorValue ? new Date(previousCursorValue).getTime() : 0;
  const maxUpdatedAt = rows.reduce((max, row) => {
    const t = row?.updated_at ? new Date(row.updated_at).getTime() : 0;
    return t > max ? t : max;
  }, prevMax);
  return maxUpdatedAt ? new Date(maxUpdatedAt).toISOString() : null;
}

// Trae de Supabase solo lo que cambió desde el último pull exitoso (cursor
// guardado en sync_meta, en tiempo del SERVIDOR -- nunca Date.now() del
// dispositivo, para que un reloj desincronizado no afecte nada) y lo
// mezcla con la copia local, sin pisarla entera -- se llama solo cuando la
// cola ya está vacía (ver runFullSync), para no pisar con un pull viejo una
// escritura offline que todavía no llegó a subir.
//
// Sin cursor todavía (primera vez en este dispositivo para este usuario, o
// toca el resync completo periódico de arriba): se hace exactamente lo que
// se hacía antes, traer todo y reemplazar la tabla entera -- ahí sí hace
// falta el delete previo, porque un pull completo es la única forma de
// detectar que algo desapareció del servidor sin que este dispositivo se
// haya enterado por ningún otro medio.
async function pullEvenCapitalIntoLocal(userId) {
  const cursorKey = `mmPullCursor:${userId}`;
  const lastFullKey = `mmLastFullPullAt:${userId}`;
  const [cursorMeta, lastFullMeta] = await Promise.all([
    db.sync_meta.get(cursorKey),
    db.sync_meta.get(lastFullKey),
  ]);
  const cursor = resolvePullCursor(cursorMeta?.value, lastFullMeta?.value);

  const [s, g, a, c, r, sl, tx, dr, bm] = await Promise.all([
    supabase.from("mm_settings").select("*").eq("user_id", userId).maybeSingle(),
    sinceCursor(supabase.from("mm_account_groups").select("*").eq("user_id", userId), cursor),
    sinceCursor(supabase.from("mm_accounts").select("*").eq("user_id", userId), cursor),
    sinceCursor(supabase.from("mm_categories").select("*").eq("user_id", userId), cursor),
    sinceCursor(supabase.from("mm_recurring").select("*").eq("user_id", userId), cursor),
    sinceCursor(supabase.from("sl_mm_links").select("*").eq("user_id", userId), cursor),
    fetchAllRows((from, to) => sinceCursor(supabase.from("mm_transactions").select("*").eq("user_id", userId), cursor).order("id", { ascending: true }).range(from, to)),
    sinceCursor(supabase.from("mm_description_rules").select("*").eq("user_id", userId), cursor),
    sinceCursor(supabase.from("mm_bookmarks").select("*").eq("user_id", userId), cursor),
  ]);

  // Cuenta recién creada, nunca usada — mismo criterio que antes tenía
  // useEvenCapital.load() (ver evenCapitalData.js). Solo tiene sentido
  // chequearlo en un pull completo: en uno incremental, 0 filas nuevas
  // significa "no cambió nada", no "este usuario no tiene nada".
  if (!cursor && (g.data || []).length === 0 && (c.data || []).length === 0) {
    await seedDefaults(userId, s.data?.main_currency || DEFAULT_SETTINGS.main_currency);
    return pullEvenCapitalIntoLocal(userId);
  }

  // Segundo chequeo de la cola (ver "Escrituras siempre optimistas" en
  // PENDIENTES.md): algo pudo haberse encolado recién, mientras el fetch de
  // arriba estaba en curso -- runFullSync ya chequeó ANTES de llamar acá,
  // pero esa ventana entre ese chequeo y el `await db.transaction` de abajo
  // sigue abierta. Si pasó, no se toca nada local todavía -- se reintenta
  // en el próximo ciclo, para no reemplazar/mezclar sobre un guardado recién
  // encolado que todavía no subió.
  const pendingNow = await db.write_queue.where("status").equals("pending").count();
  if (pendingNow > 0) return;

  const tables = MM_TABLES.map((name) => db.table(name));
  await db.transaction("rw", db.mm_settings, ...tables, db.sync_meta, async () => {
    if (s.data) await db.mm_settings.put(s.data);
    if (!cursor) await db.mm_account_groups.where("user_id").equals(userId).delete();
    await db.mm_account_groups.bulkPut(g.data || []);
    if (!cursor) await db.mm_accounts.where("user_id").equals(userId).delete();
    await db.mm_accounts.bulkPut(a.data || []);
    if (!cursor) await db.mm_categories.where("user_id").equals(userId).delete();
    await db.mm_categories.bulkPut(c.data || []);
    if (!cursor) await db.mm_recurring.where("user_id").equals(userId).delete();
    await db.mm_recurring.bulkPut(r.data || []);
    if (!cursor) await db.sl_mm_links.where("user_id").equals(userId).delete();
    await db.sl_mm_links.bulkPut(sl.data || []);
    if (!cursor) await db.mm_transactions.where("user_id").equals(userId).delete();
    await db.mm_transactions.bulkPut(tx);
    if (!cursor) await db.mm_description_rules.where("user_id").equals(userId).delete();
    await db.mm_description_rules.bulkPut(dr.data || []);
    if (!cursor) await db.mm_bookmarks.where("user_id").equals(userId).delete();
    await db.mm_bookmarks.bulkPut(bm.data || []);

    const allRows = [...(g.data || []), ...(a.data || []), ...(c.data || []), ...(r.data || []), ...(sl.data || []), ...tx, ...(dr.data || []), ...(bm.data || [])];
    const nextCursor = computeNextCursor(allRows, cursorMeta?.value);
    if (nextCursor) await db.sync_meta.put({ key: cursorKey, value: nextCursor });
    if (!cursor) await db.sync_meta.put({ key: lastFullKey, value: Date.now() });
  });
}

// Único punto de entrada para sincronizar EvenCapital — drena la cola
// offline, corre las tareas de mantenimiento del servidor (mismo orden que
// antes tenía useEvenCapital.load(): recurrentes vencidas → reconcile de
// EvenGroup → auto-pago de tarjetas, el auto-pago necesita ver primero
// cualquier transferencia que el reconcile recién insertó) y vuelve a traer
// todo fresco.
export async function runFullSync(userId) {
  // Re-chequeo rápido y acotado antes de lanzar toda la cascada de
  // mantenimiento de abajo -- el `isOnline` de React que dispara esto puede
  // estar un render atrasado (ej. el primer render de AppShell, antes de
  // que useConnectivity termine de corregirlo), y sin este freno cada
  // consulta de ahí para abajo reintentaría con el backoff de supabase-js
  // contra una red que ya no está, sumando segundos reales de espera.
  if (!(await probeOnline())) return;
  await drainQueue();
  const stillPending = await db.write_queue.where("status").equals("pending").count();
  if (stillPending > 0) {
    // Algo falló al drenar (ej. se cortó la red a mitad de camino) — no se
    // pisa el estado local con un pull fresco todavía, para no perder una
    // escritura offline que no llegó a subir; se reintenta en el próximo sync.
    await db.sync_meta.put({ key: "lastSyncAt", value: Date.now() });
    return;
  }
  await generateDueRecurring(userId);
  await reconcileEvenGroup(userId);
  await runCreditCardAutoPay(userId);
  await pullEvenCapitalIntoLocal(userId);
  await db.sync_meta.put({ key: "lastSyncAt", value: Date.now() });
}
