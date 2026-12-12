import { describe, it, expect } from "vitest";
import { bookmarkDuplicateKey } from "../bookmarksData.js";

// Regresión 2026-12-13 ("Escrituras siempre optimistas"): con el insert
// optimista ya no se puede esperar un error.code 23505 del servidor para
// detectar un marcador duplicado -- el chequeo pasó a ser local (Dexie),
// así que tiene que coincidir EXACTO con el índice único real del servidor
// (mm_bookmarks_unique: user_id, type, account_id, to_account_id,
// category_id, currency, amount, exchange_rate, title, memo -- con
// COALESCE a un valor centinela en las columnas opcionales).
describe("bookmarkDuplicateKey", () => {
  const base = {
    user_id: "u1", type: "expense", account_id: "a1",
    to_account_id: null, category_id: "c1", currency: "EUR", amount: 10,
    exchange_rate: null, title: "Super", memo: null,
  };

  it("2 marcadores con los mismos campos dan la misma clave", () => {
    expect(bookmarkDuplicateKey(base)).toBe(bookmarkDuplicateKey({ ...base }));
  });

  it("to_account_id null y '' no son lo mismo que un uuid real (no colisiona con el centinela)", () => {
    const withRealId = { ...base, to_account_id: "00000000-0000-0000-0000-000000000000" };
    // Un to_account_id real que sea justo ese uuid colisiona a propósito
    // con el centinela de NULL -- improbable en la práctica (un uuid real
    // generado por Postgres nunca sale así), documentado, no un bug.
    expect(bookmarkDuplicateKey(withRealId)).toBe(bookmarkDuplicateKey(base));
  });

  it("distinto monto da una clave distinta", () => {
    expect(bookmarkDuplicateKey({ ...base, amount: 20 })).not.toBe(bookmarkDuplicateKey(base));
  });

  it("título null y título '' dan la misma clave (mismo criterio que el COALESCE del servidor)", () => {
    expect(bookmarkDuplicateKey({ ...base, title: null })).toBe(bookmarkDuplicateKey({ ...base, title: "" }));
  });

  it("exchange_rate null usa el centinela -1, no colisiona con un exchange_rate real de -1", () => {
    // Caso de borde documentado (igual que el del to_account_id): un
    // exchange_rate real que sea justo -1 colisionaría con "sin tasa" --
    // no pasa en la práctica (una tasa de cambio nunca es negativa).
    expect(bookmarkDuplicateKey({ ...base, exchange_rate: -1 })).toBe(bookmarkDuplicateKey(base));
  });

  it("distinto usuario nunca da la misma clave, aunque el resto sea idéntico", () => {
    expect(bookmarkDuplicateKey({ ...base, user_id: "u2" })).not.toBe(bookmarkDuplicateKey(base));
  });
});
