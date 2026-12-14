import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./localDb.js";
import { offlineSupabase as supabase } from "./offlineSupabase.js";

/* =========================================================================
   MARCADORES — plantillas de transacción reutilizables (EvenCapital, no
   EvenGroup). A propósito NO guardan fecha: siempre se usan con "hoy" al
   crear la transacción real a partir de uno. `sort_order` es un valor
   global en la tabla, pero cada pantalla lo usa agrupado por `type` — no
   hace falta que sea contiguo entre tipos distintos, cada grupo se reordena
   mirando solo sus propias filas.
   ========================================================================= */

// Lectura local-first, igual que el resto de EvenCapital (ver
// evenCapitalData.js) — la copia local la trae syncEngine.js.
export function useBookmarks(userId) {
  const rows = useLiveQuery(
    () => (userId ? db.mm_bookmarks.where("user_id").equals(userId).sortBy("sort_order") : []),
    [userId],
    undefined
  );
  return { bookmarks: (rows || []).filter((b) => !b.deleted), loading: rows === undefined, reload: () => {} };
}

// Mismas columnas y mismo criterio que el índice único del servidor
// (mm_bookmarks_unique: user_id, type, account_id, to_account_id,
// category_id, currency, amount, exchange_rate, title, memo -- con
// COALESCE a un valor centinela en las columnas opcionales, porque NULL
// nunca es "igual a" NULL en SQL). Exportada para poder testearla sola.
// OJO: ese índice no tiene WHERE, así que un marcador ya borrado (soft
// delete, `deleted:true`) sigue contando como "ya existe" para el
// servidor -- acá también hay que mirar TODOS los marcadores, no solo los
// visibles, para que el chequeo local coincida de verdad.
const NULL_UUID = "00000000-0000-0000-0000-000000000000";
export function bookmarkDuplicateKey(b) {
  return [
    b.user_id, b.type, b.account_id,
    b.to_account_id || NULL_UUID,
    b.category_id || NULL_UUID,
    b.currency, b.amount,
    b.exchange_rate != null ? b.exchange_rate : -1,
    b.title || "",
    b.memo || "",
  ].join("::");
}

// Crea un marcador a partir de una transacción (ya guardada, o lo que haya
// en el formulario en este momento) — va al final de su propio grupo (type).
// El chequeo de "ya existe" (y el conteo para sort_order) se hacen contra
// la copia local (Dexie), nunca contra el servidor -- con escrituras
// siempre optimistas (ver offlineSupabase.js, 2026-12-13) el insert ya no
// espera una respuesta real, así que esperar un error.code 23505 del
// servidor para detectar el duplicado ya no es posible. El índice único
// del servidor queda como red de seguridad silenciosa para el caso raro de
// que 2 dispositivos creen el mismo marcador casi al mismo tiempo (ver
// writeQueue.js/FailedWritesBanner -- ahí se resuelve con Descartar).
export async function createBookmark(userId, tx) {
  const candidate = {
    user_id: userId,
    type: tx.type,
    account_id: tx.account_id,
    to_account_id: tx.to_account_id || null,
    category_id: tx.category_id || null,
    currency: tx.currency,
    amount: tx.amount,
    exchange_rate: tx.exchange_rate || null,
    title: tx.title || null,
    memo: tx.memo || null,
  };
  const existing = await db.mm_bookmarks.where("user_id").equals(userId).toArray();
  const key = bookmarkDuplicateKey(candidate);
  const match = existing.find((b) => bookmarkDuplicateKey(b) === key);
  if (match) {
    if (!match.deleted) return { duplicate: true };
    // Coincide con uno YA BORRADO -- insertar una fila nueva igual
    // chocaría contra el índice único del servidor (no tiene WHERE, no
    // distingue borrados). En vez de bloquear para siempre, se "revive" el
    // que ya existía.
    const { error: reviveError } = await supabase.from("mm_bookmarks").update({ deleted: false }).eq("id", match.id);
    if (reviveError) throw reviveError;
    return { duplicate: false };
  }

  const sortOrder = existing.filter((b) => b.type === tx.type).length;
  const { error } = await supabase.from("mm_bookmarks").insert({ ...candidate, sort_order: sortOrder });
  if (error) throw error;
  return { duplicate: false };
}

// Borrado blando (mismo patrón que cuentas/categorías) -- permite que el
// pull incremental de syncEngine.js (basado en updated_at) detecte el
// borrado sin tener que volver a traer la tabla entera cada vez.
export async function deleteBookmark(id) {
  const { error } = await supabase.from("mm_bookmarks").update({ deleted: true }).eq("id", id);
  if (error) throw error;
}

// `orderedIds`: ids de un solo grupo (type), ya en el orden final — se
// reasignan 0..n solo entre ellos, sin tocar los de otros grupos.
export async function reorderBookmarks(orderedIds) {
  const results = await Promise.all(
    orderedIds.map((id, i) => supabase.from("mm_bookmarks").update({ sort_order: i }).eq("id", id))
  );
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
}
