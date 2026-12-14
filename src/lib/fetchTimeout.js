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
//
// `cancelable` (default true): una LECTURA cancelada a mitad de camino no
// tiene consecuencia (se vuelve a pedir fresca al instante) -- pero una
// ESCRITURA (ver writeQueue.js) puede haber llegado a confirmarse en el
// servidor un instante antes de que `cancelStaleRequests` la aborte acá del
// lado del cliente; si eso pasa, el error queda sin `.code` (clasificado
// transitorio) y el próximo drenado reenvía la misma escritura, duplicada.
// Las escrituras pasan `cancelable: false` para no registrarse acá y nunca
// quedar expuestas a esa cancelación -- siguen teniendo SU PROPIO timeout.
export async function withTimeout(buildQuery, ms = DEFAULT_TIMEOUT_MS, { cancelable = true } = {}) {
  const controller = new AbortController();
  if (cancelable) inFlight.add(controller);
  const timeout = setTimeout(() => controller.abort(), ms);
  try {
    return await buildQuery(controller.signal);
  } finally {
    clearTimeout(timeout);
    if (cancelable) inFlight.delete(controller);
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
