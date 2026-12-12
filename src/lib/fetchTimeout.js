// Timeout+abort único, reutilizable para toda consulta a Supabase que no
// debe colgarse esperando una red caída o un portal cautivo -- antes había 3
// copias idénticas de este mismo patrón sueltas (fetchProfile en
// EvenlyApp.jsx, offlineSupabase.js y probeOnline en connectivity.js).
//
// Además registra cada pedido en curso para poder cancelarlos todos de una
// cuando la app vuelve de segundo plano (ver cancelStaleRequests): un pedido
// que arrancó antes de minimizar la app puede quedar en pausa mientras no
// estaba visible y resolver recién segundos después de volver, pisando con
// una respuesta vieja a la consulta fresca que se dispara al volver.
const DEFAULT_TIMEOUT_MS = 1800;

const inFlight = new Set();

// `buildQuery(signal)` arma y ejecuta la consulta real, encadenando
// `.abortSignal(signal)` -- así este wrapper no necesita saber nada de la
// forma particular de cada consulta (select, insert, con o sin .single()).
export async function withTimeout(buildQuery, ms = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  inFlight.add(controller);
  const timeout = setTimeout(() => controller.abort(), ms);
  try {
    return await buildQuery(controller.signal);
  } finally {
    clearTimeout(timeout);
    inFlight.delete(controller);
  }
}

// Cualquier pedido que siga en curso en este momento viene de ANTES de
// minimizar la app, así que ya no tiene sentido esperarlo.
export function cancelStaleRequests() {
  for (const controller of inFlight) controller.abort();
  inFlight.clear();
}

// Se registra una sola vez (módulo = singleton) -- en el entorno de tests
// (vitest corre en "node", sin DOM) este bloque no hace nada.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") cancelStaleRequests();
  });
}
