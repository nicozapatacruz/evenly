import { describe, it, expect } from "vitest";
import { resolvePullCursor, computeNextCursor } from "../syncEngine.js";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("resolvePullCursor", () => {
  it("devuelve null (pull completo) si todavía no hay cursor guardado -- primera vez en este dispositivo", () => {
    expect(resolvePullCursor(undefined, undefined)).toBeNull();
  });

  it("devuelve null (pull completo) si ya toca el resync periódico de respaldo, aunque haya cursor", () => {
    const now = Date.parse("2026-12-12T12:00:00.000Z");
    const cursor = "2026-12-11T12:00:00.000Z";
    const lastFullPullAt = now - DAY_MS - 1000; // se pasó por 1s del intervalo de 1 día
    expect(resolvePullCursor(cursor, lastFullPullAt, now)).toBeNull();
  });

  it("retoma desde el cursor guardado, restándole el margen de solapamiento (5s)", () => {
    const now = Date.parse("2026-12-12T12:00:00.000Z");
    const cursor = "2026-12-12T11:00:00.000Z";
    const lastFullPullAt = now - 1000; // resync completo recién, no toca otro
    const result = resolvePullCursor(cursor, lastFullPullAt, now);
    expect(result).toBe("2026-12-12T10:59:55.000Z");
  });

  // Regresión del /code-review de hoy: un cursor corrupto en sync_meta
  // (no debería pasar nunca, pero si pasa) reventaba `new Date(...)` sin
  // capturarse, abortando toda la cascada de runFullSync en silencio en
  // cada ciclo hasta corregirlo a mano -- mejor tratarlo como "sin cursor".
  it("un cursor corrupto (no parseable) se trata como si no hubiera cursor, no revienta", () => {
    const now = Date.parse("2026-12-12T12:00:00.000Z");
    const lastFullPullAt = now - 1000;
    expect(resolvePullCursor("esto-no-es-una-fecha", lastFullPullAt, now)).toBeNull();
  });
});

describe("computeNextCursor", () => {
  it("usa el updated_at más reciente entre las filas recién traídas", () => {
    const rows = [
      { updated_at: "2026-12-12T10:00:00.000Z" },
      { updated_at: "2026-12-12T12:00:00.000Z" },
      { updated_at: "2026-12-12T11:00:00.000Z" },
    ];
    expect(computeNextCursor(rows, null)).toBe("2026-12-12T12:00:00.000Z");
  });

  it("nunca retrocede -- un pull incremental vacío mantiene el cursor anterior", () => {
    const previous = "2026-12-12T12:00:00.000Z";
    expect(computeNextCursor([], previous)).toBe(previous);
  });

  it("nunca retrocede aunque las filas traídas sean más viejas que el cursor anterior (solapamiento)", () => {
    const previous = "2026-12-12T12:00:00.000Z";
    const rows = [{ updated_at: "2026-12-12T11:59:58.000Z" }];
    expect(computeNextCursor(rows, previous)).toBe(previous);
  });

  it("devuelve null si no hay cursor anterior ni filas con updated_at (nada que guardar todavía)", () => {
    expect(computeNextCursor([], null)).toBeNull();
  });

  it("ignora filas sin updated_at sin reventar", () => {
    const rows = [{ id: "x" }, { updated_at: "2026-12-12T12:00:00.000Z" }];
    expect(computeNextCursor(rows, null)).toBe("2026-12-12T12:00:00.000Z");
  });
});
