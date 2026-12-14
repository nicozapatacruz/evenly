import { describe, it, expect } from "vitest";
import { isPermanentError, compactQueue } from "../writeQueue.js";

// Regresión 2026-12-13 ("Escrituras siempre optimistas"): con escrituras
// que nunca esperan la red, un rechazo real del servidor (ej. un índice
// único) ya no se nota al toque -- isPermanentError es lo que decide si un
// fallo se reintenta solo en silencio (transitorio: sin señal, timeout) o
// si pasa a "failed" y se avisa al usuario (permanente: el pedido SÍ llegó
// al servidor y Postgres lo rechazó por un motivo real).
describe("isPermanentError", () => {
  it("un código de error de Postgres (SQLSTATE, 5 caracteres) es permanente", () => {
    expect(isPermanentError({ code: "23505", message: "duplicate key" })).toBe(true);
  });

  it("un AbortError de timeout (sin .code) es transitorio, no permanente", () => {
    const err = new DOMException("The operation was aborted.", "AbortError");
    expect(isPermanentError(err)).toBe(false);
  });

  // Regresión del /code-review de hoy: un código propio de PostgREST (no
  // SQLSTATE de Postgres, ej. PGRST116 de .single() con 0 o 2+ filas)
  // quedaba clasificado transitorio -- se reintentaba en silencio para
  // siempre, sin avisar nunca y con riesgo de duplicar un insert.
  it("un código de error de PostgREST (PGRST*, no SQLSTATE) también es permanente", () => {
    expect(isPermanentError({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" })).toBe(true);
  });

  it("una excepción de red genérica (TypeError, sin .code) es transitoria", () => {
    expect(isPermanentError(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("sin error (undefined/null) no revienta y no es permanente", () => {
    expect(isPermanentError(undefined)).toBe(false);
    expect(isPermanentError(null)).toBe(false);
  });
});

// compactQueue ya se usaba para drenar -- getFailedQueueItems (writeQueue.js)
// la reusa tal cual para agrupar fallos marcados "failed" por table+targetId,
// así el cartel muestra una fila por cambio real, no una por entrada cruda.
describe("compactQueue — reusada para agrupar fallos permanentes", () => {
  it("agrupa 2 entradas fallidas del mismo registro en un solo ítem", () => {
    const entries = [
      { id: 1, table: "mm_bookmarks", targetId: "tmp_a", op: "insert", payload: { title: "Café" } },
      { id: 2, table: "mm_bookmarks", targetId: "tmp_a", op: "update", payload: { title: "Café con leche" } },
    ];
    const result = compactQueue(entries);
    expect(result).toHaveLength(1);
    expect(result[0].rawIds).toEqual([1, 2]);
    expect(result[0].payload).toMatchObject({ title: "Café con leche" });
  });
});
