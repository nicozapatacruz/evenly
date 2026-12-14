import { describe, it, expect, vi } from "vitest";
import { withTimeout, cancelStaleRequests } from "../fetchTimeout.js";

describe("withTimeout", () => {
  it("resuelve normal si la consulta responde antes del timeout, sin abortar la señal", async () => {
    const result = await withTimeout(async (signal) => {
      expect(signal.aborted).toBe(false);
      return { data: "ok", error: null };
    });
    expect(result).toEqual({ data: "ok", error: null });
  });

  it("aborta la señal sola cuando se pasa el tiempo límite", async () => {
    vi.useFakeTimers();
    let capturedSignal;
    const pending = withTimeout((signal) => {
      capturedSignal = signal;
      return new Promise(() => {}); // nunca resuelve, simula una consulta colgada
    }, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(capturedSignal.aborted).toBe(true);
    vi.useRealTimers();
    pending.catch(() => {});
  });
});

// Regresión que motiva este archivo: un pedido que arranca justo antes de
// minimizar la app puede quedar colgado mientras no está visible y resolver
// recién segundos después de volver -- cancelStaleRequests() es lo que se
// dispara en ese momento (ver el listener de visibilitychange al fondo de
// fetchTimeout.js) para que esa respuesta vieja no pise a la fresca.
describe("cancelStaleRequests", () => {
  it("aborta cualquier pedido todavía en curso al llamarse", async () => {
    let capturedSignal;
    const pending = withTimeout((signal) => {
      capturedSignal = signal;
      return new Promise(() => {});
    }, 60000);
    await Promise.resolve();
    expect(capturedSignal.aborted).toBe(false);
    cancelStaleRequests();
    expect(capturedSignal.aborted).toBe(true);
    pending.catch(() => {});
  });

  it("no revienta si no hay ningún pedido en curso", () => {
    expect(() => cancelStaleRequests()).not.toThrow();
  });

  // Regresión del /code-review de hoy: una escritura de la cola (writeQueue.js)
  // puede haber llegado a confirmarse en el servidor justo antes de que esto
  // la aborte del lado del cliente -- el reintento posterior la duplicaría.
  // { cancelable: false } es lo que usa writeQueue.js para no quedar
  // expuesto a esto (sigue teniendo su propio timeout igual).
  it("{ cancelable: false } no se ve afectado -- sigue en curso después de llamar a cancelStaleRequests", async () => {
    let capturedSignal;
    const pending = withTimeout((signal) => {
      capturedSignal = signal;
      return new Promise(() => {});
    }, 60000, { cancelable: false });
    await Promise.resolve();
    cancelStaleRequests();
    expect(capturedSignal.aborted).toBe(false);
    pending.catch(() => {});
  });
});
