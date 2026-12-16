# Bitácora

Registro corto de lo que se fue haciendo/decidiendo, para no depender de que
la conversación con Claude se acuerde sola (si se resume la charla, se puede
perder detalle). No es la lista de pendientes — eso vive en `PENDIENTES.md`.
Acá solo entra lo YA hecho/decidido.

Reglas:
- Una entrada corta por cosa (fecha + qué + por qué, si no es obvio). El
  detalle técnico completo (el cómo) vive en los comentarios del código, no
  se duplica acá.
- Más reciente arriba de todo.
- No se borra nada — si algo se revierte o cambia de opinión, se anota una
  entrada nueva, no se edita la vieja.

---

## 2026-12-16

- Logout inesperado en iPhone (encontrado 2026-12-14, ver `PENDIENTES.md`):
  la tabla de depuración `client_auth_events` mostró que la app se había
  recargado de cero después de 38 minutos en segundo plano (sin ningún
  "volví a estar visible" de por medio, señal de que iOS descargó la
  página de la memoria), y que `supabase.auth.getSession()` vino vacío
  justo en ese primer arranque. Coincide con un bug ya reportado por otros
  usuarios de Supabase en iOS (fuentes en `PENDIENTES.md`): la primera
  consulta a veces viene vacía por un glitch pasajero, aunque la sesión
  real siga guardada. Agregado `getSessionWithRetry()` en `EvenlyApp.jsx`
  -- si el primer intento viene sin sesión, espera 500ms y reintenta una
  vez antes de mostrar el login. Sin test automático (toca timing real de
  Supabase, no hay forma de simularlo) -- queda el ítem abierto en
  `PENDIENTES.md` hasta confirmar con el uso real si bajó la frecuencia.

## 2026-12-14

- Unificado el bloque de Importe+moneda entre `TransactionForm.jsx` y
  `PhotoImportWizardScreen.jsx` (nuevo `AmountHeroField` en `Shared.jsx`) --
  alcance más chico de lo planteado originalmente: al revisar de cerca, los
  otros 6 campos (Tipo/Fecha/Categoría/Descripción/Nota) ya usaban el mismo
  componente de `Shared.jsx` en los 2 archivos, solo con props distintas
  (normal, no duplicado real) -- el único código de verdad copiado y
  pegado era el Importe, que es justo donde habían aparecido 2 de las 3
  divergencias visuales históricas. Cuenta/"A"/tasa de cambio/"Transacción
  futura" siguen exclusivos de `TransactionForm`, nunca se intentó forzar
  ahí. De paso se encontraron y corrigieron más restos de voseo en
  `TransactionForm.jsx` que el pase de abajo se había saltado (mismo punto
  ciego del texto JSX sin comillas). Sin test automático (es UI) -- 62
  tests existentes sin cambios, build limpio.

- Pase completo de voseo a tú en toda la UI de la app (16 archivos; el
  resto de los 22 que se habían estimado originalmente resultaron ser solo
  comentarios de código, fuera de alcance a propósito). Varias rondas de
  búsqueda: un regex por lista de palabras explícitas se quedó corto (no
  detectaba texto JSX suelto entre etiquetas, sin comillas alrededor), así
  que se repitió con un patrón más amplio basado en la tilde final de
  á/é/í (marca gramatical confiable del voseo) hasta confirmar cero
  coincidencias reales restantes. Sin test automático (es texto, no
  lógica) -- 62 tests existentes sin cambios, build limpio.

- Idea de Nicolas: si al crear un gasto en un grupo vinculado dejas la
  Descripción vacía y la completas después, ahora se rellena sola en la
  transacción espejo de EvenCapital -- mismo mecanismo que ya existía para
  Categoría (`reconcileLink`, `evenGroupSync.js`: `titleNeedsFill`, igual
  patrón que `categoryNeedsFill`, "si sigue vacía y ahora hay una, se
  rellena"). No aplica a pagos (su título nunca arranca vacío, siempre cae
  a "Pago" por defecto). Sin test automático nuevo (misma función ya sin
  cobertura por tocar Supabase directo, no hay mock para eso en el repo).

- Corrida `/code-review max` sobre los 8 commits del 2026-12-13 (a pedido
  de Nicolas, antes de confiar en un día tan grande de cambios de sync) —
  15 bugs reales confirmados, documentados completos en `PENDIENTES.md`
  (ya resuelto ese ítem). Arreglados 13 de los 15 en el momento: guard de
  concurrencia en `generateDueRecurring` (mismo patrón CAS que ya tenía
  `runCreditCardAutoPay`); `withTimeout` con `{cancelable:false}` para que
  las subidas de la cola nunca se corten al volver de segundo plano;
  espejo local post-éxito aislado (`mirrorLocal`) para que su propio fallo
  nunca dispare un reintento duplicado; `isPermanentError` reconoce
  también códigos de PostgREST; "Reintentar" dispara el drenado de
  verdad; "Descartar" corrige la copia local contra el servidor;
  `enqueue()` reincorpora un fallo viejo de la misma fila en vez de
  dejarlo huérfano; `logout()` limpia toda la base local; el insert de la
  cola reemplaza el id temporal en una sola transacción Dexie; la
  suscripción de Realtime chequea que el grupo siga siendo válido antes de
  reaccionar a un aviso tardío; recrear un marcador ya borrado lo revive
  en vez de bloquear para siempre; un cursor corrupto se trata como "sin
  cursor" en vez de reventar. 2 quedaron sin arreglar a propósito (uno por
  ser inherente al diseño de escrituras optimistas, mitigado con que el
  cartel de fallos se abra solo; otro por ser una carrera rarísima y ya
  segura, no amerita más esfuerzo) — detalle completo en `PENDIENTES.md`.
  Con tests nuevos. Falta confirmar a mano lo que no se pudo testear
  automático (ver esa misma entrada de pendientes).

## 2026-12-13

- Escrituras siempre optimistas en Money Manager (plan acordado de antes,
  ver "Escrituras siempre optimistas" en `PENDIENTES.md` para el detalle
  completo): `offlineSupabase.js` ya nunca espera la red, con señal o sin
  ella -- escribe en Dexie + encola y devuelve el control de inmediato, la
  subida real corre en segundo plano vía `write_queue`. De paso: segundo
  chequeo de cola en `pullEvenCapitalIntoLocal` justo antes de tocar Dexie
  (`syncEngine.js`); duplicado de Marcadores detectado localmente contra
  Dexie con la misma fórmula exacta del índice único del servidor
  (`mm_bookmarks_unique`), ya no espera el error 23505 del servidor;
  `writeQueue.js` distingue un fallo permanente (código SQLSTATE real, ej.
  índice único) de uno transitorio (sin señal/timeout) -- el permanente
  pasa a "failed" y se avisa con un cartel nuevo (`FailedWritesBanner.jsx`,
  Reintentar/Descartar), el transitorio se sigue reintentando en silencio.
  Encontrado en el camino (no estaba en el plan original): con escrituras
  siempre encoladas, hacía falta que la cola se empuje sola (antes el
  "online" viajaba solo) -- `enqueue()` ahora dispara su propio drenado
  (debounce 300ms, con guard de concurrencia) en vez de depender de que
  cada pantalla llame a `reload()` después de guardar. Con tests
  (`writeQueue.test.js`, `bookmarksData.test.js`). Falta probar en carne
  propia (timing/red real, no hay forma de testearlo automático) --
  pendiente, ver `PENDIENTES.md`.

  **Mismo día, bug encontrado probando:** el guardado seguía tardando ~3s
  en cerrar la pantalla -- la escritura en sí ya era instantánea, pero casi
  30 pantallas hacen `await reload()`/`await evenCapital.reload()` después
  de guardar, y eso esperaba la reconciliación COMPLETA (`runFullSync`)
  antes de devolver el control. Arreglado en un solo lugar (`reload` en
  `evenCapitalData.js`), no en cada pantalla: ya no espera el sync, lo
  dispara en segundo plano y devuelve el control al instante -- un fallo
  ahí no se le reporta al usuario (es mantenimiento de fondo, el guardado
  real ya sucedió antes), se reintenta solo en el próximo reload.

- Realtime en EvenGroup: `GroupView` (`EvenGroupTab.jsx`) ya refrescaba el
  grupo abierto al volver de segundo plano (`visibilitychange`/`focus`),
  pero no mientras estaba en primer plano sin interrupción y otro miembro
  guardaba algo desde el suyo. Agregado un canal de Supabase Realtime
  (`group:<id>`), con broadcast disparado por un trigger nuevo en
  `expenses`/`payments` del lado de Postgres (no `postgres_changes` --
  Supabase viene recomendando dejar de usarlo para casos nuevos; se usó el
  mismo patrón que Journest, broadcast desde trigger). Suscripción solo
  mientras el grupo está abierto Y la app en primer plano (se desuscribe al
  pasar a segundo plano o salir, se resuscribe solo al volver); cualquier
  evento recibido solo dispara un refresco del grupo entero (`onRefresh`),
  no se parchea fila por fila. Sin test automático (es casi enteramente
  conexión/suscripción en vivo, no hay lógica pura que testear) -- SQL
  corrido y deployado, probado con 2 dispositivos: el refresco DENTRO del
  grupo (EvenGroup) salió bien de una. Faltaba un paso: `onRefresh` no
  dispara la reconciliación hacia Money Manager (`evenCapital.reload`), así
  que un gasto ajeno aparecía al toque en EvenGroup pero NO en Money
  Manager sin refrescar la página entera -- agregado ese llamado también en
  el mismo handler del canal.

  **Mismo día, corrección de alcance:** probado de nuevo, encontrado que la
  suscripción solo servía parado DENTRO del grupo puntual -- en otra
  pantalla (ej. Transacciones de Money Manager) no había nada escuchando.
  Subida la suscripción a nivel de toda la app (`EvenlyApp.jsx`, dentro de
  `AppShell`): ahora escucha el canal de TODOS los grupos del usuario (un
  solo WebSocket subyacente, no uno por grupo) mientras la app esté en
  primer plano, sin importar en qué pantalla esté parado. De paso se
  encontró y corrigió un bug relacionado: simplemente ENTRAR a un grupo
  (`onOpen` en `EvenGroupTab.jsx`) nunca reconciliaba hacia Money Manager
  por sí solo (solo refrescaba la vista del grupo) -- ahora también llama
  `evenCapital.reload()`. Se agregó además un debounce de 1.5s a la
  reconciliación disparada por Realtime (no al refresco del grupo en sí,
  que es liviano) para que varios avisos seguidos (alguien cargando varios
  gastos de corrido) no disparen una reconciliación completa por cada uno.

- Pull incremental de EvenCapital (el 3ro de los 3 arreglos de
  performance, en realidad -- la entrada de abajo que dice "3ro" está mal
  rotulada, era el 2do). Requirió migración de base: `updated_at` +
  trigger + índice `(user_id, updated_at)` en las 8 tablas de `MM_TABLES`,
  y `deleted` (borrado blando) en `mm_recurring`/`mm_bookmarks` -- eran las
  2 únicas de las 8 que borraban de verdad (`DELETE`), lo que hacía
  imposible detectar un borrado con un pull incremental. `pullEvenCapitalIntoLocal`
  en `syncEngine.js` ahora guarda un cursor (el `updated_at` más reciente
  visto, en tiempo del SERVIDOR -- nunca `Date.now()` del dispositivo, para
  que un reloj desincronizado no afecte nada) y, salvo primera vez en el
  dispositivo o cada 24h (resync completo de respaldo, por las dudas),
  solo trae lo que cambió desde ese cursor, con 5s de margen de
  solapamiento para no perder una fila en un empate exacto de timestamp.
  Con tests (`syncEngine.test.js`): la lógica del cursor se extrajo a 2
  funciones puras (`resolvePullCursor`, `computeNextCursor`) para poder
  testearla sin mockear Supabase/Dexie.

- Wrapper único de timeout+abort para consultas a Supabase (3er de los 3
  arreglos gratis de performance, ver entradas de arriba) -- nuevo
  `src/lib/fetchTimeout.js` (`withTimeout`), reemplaza las 3 copias
  idénticas de `AbortController`+`setTimeout(1.8s)` que había sueltas en
  `fetchProfile` (EvenlyApp.jsx), `offlineSupabase.js` y `probeOnline`
  (connectivity.js). Suma `cancelStaleRequests()`: cuando la pestaña vuelve
  de segundo plano (`visibilitychange` → visible), aborta cualquier pedido
  que haya quedado colgado desde antes de minimizar, para que no pise con
  una respuesta vieja a la consulta fresca que se dispara al volver. Con
  tests (`fetchTimeout.test.js`): timeout real con fake timers, y
  cancelStaleRequests abortando un pedido en curso.

- Arranque "local-first" de verdad (2do de los 3 arreglos gratis de
  performance, ver entrada de ayer): si ya hay una sesión cacheada de este
  mismo usuario en este dispositivo (`loadCachedSession`), se muestra YA
  (se salta la pantalla de "Cargando…") en vez de esperar el round-trip a
  `fetchProfile` -- el perfil fresco se resuelve atrás, en silencio, y
  corrige `session` sola si cambió algo. Primera vez en un dispositivo (sin
  caché todavía) sigue igual que antes, sin cambios. Sin test automático
  (toca un hook con llamadas a Supabase/localStorage y timing async, no hay
  infraestructura de test de componentes en el repo todavía) -- verificado
  a mano, ver chat.

## 2026-12-12

- Primera tanda de arreglos de performance/latencia en EvenGroup↔EvenCapital
  (diagnóstico completo a pedido de Nicolas, sin tocar Realtime todavía —
  eso queda para una decisión aparte):
  - Bug real (no solo lentitud): al crear un gasto con una cuenta DISTINTA
    a la default del vínculo, el saldo de la cuenta default bajaba un
    instante y se "corregía" solo. Causa: `EvenGroupTab.jsx` reconciliaba
    ANTES de guardar la elección de cuenta en `sl_mm_expense_choices`, así
    que la primera reconciliación no tenía de dónde leer la elección real y
    usaba el default. Arreglado reordenando el guardado del gasto/pago
    (guardar la elección de cuenta -> recién ahí reconciliar, nunca al
    revés) -- se quitó el reconcile "temprano" que corría dentro de
    `onSave` antes de que la elección existiera. Test nuevo en
    `evenGroupSync.test.js` fija el contrato (la elección guardada siempre
    le gana al default) para que esto no se rompa de nuevo sin que un test
    lo note.
  - `reconcileEvenGroup` (el paso más caro, recalcula toda la historia del
    vínculo) se llamaba 4 veces por un solo gasto/pago nuevo: 2 veces por
    el `reconcileNow` explícito + `evenCapital.reload()` de cada uno de los
    2 call sites (guardar y, aparte, guardar la elección), y cada
    `reload()` YA corre `reconcileEvenGroup` internamente (`runFullSync` en
    `syncEngine.js`), duplicando el trabajo. `reconcileNow` se eliminó del
    todo, reemplazado por un solo `refreshEvenCapital(evenCapital)` (mismo
    fire-and-forget silencioso de antes) que solo llama `reload()`. Con el
    reordenamiento de arriba, queda en 1 sola llamada por guardado (0 si el
    gasto no involucra tu propio EvenCapital, antes reconciliaba igual sin
    necesidad).

## 2026-11-26

- Quitado el salto automático a "Cuenta" al dar "Ok" en la calculadora del
  Importe en Transacciones (Money Manager, `TransactionForm.jsx`) — a
  pedido de Nicolas. Solo existía ahí (no en EvenGroup, donde nunca se
  había agregado).

## 2026-11-23

- Brecha de seguridad encontrada en el login por usuario (agregado el
  2026-11-06): `get_email_for_username` era invocable con la clave anon
  (pública, va en el bundle), así que cualquiera podía sacar el correo de
  cualquier usuario sabiendo su nombre de usuario. Se reemplaza el login
  entero (correo o usuario) por la Edge Function `login`
  (`supabase/functions/login/index.ts`): resuelve el usuario a su correo
  con la service role (nunca sale del servidor), loguea y devuelve solo la
  sesión (tokens). Incluye límite de 5 intentos fallidos en 15 minutos por
  identificador y por IP (tabla nueva `login_attempts`, solo accesible por
  la función). Falta: correr el SQL de la tabla, desplegar la función,
  probar desde el iPhone, y recién después revocar el acceso anon a
  `get_email_for_username` -- ver PENDIENTES.md. Encontrado por Nicolas.
- Cerrado lo de arriba: tabla `login_attempts` creada, función `login`
  desplegada y probada en los 2 iPhones (Nicolas y Paulina), acceso anon a
  `get_email_for_username` revocado. Al revocar, `revoke ... from anon,
  authenticated` solo no alcanzó -- `anon` seguía pudiendo ejecutarla
  porque Postgres le da `EXECUTE` a `PUBLIC` por defecto al crear una
  función, y `anon` hereda de ahí. Hubo que revocar de `PUBLIC` también.
  Confirmado con `has_function_privilege('anon', ...)` devolviendo `false`.
- Auditoría completa, a pedido de Nicolas, de qué más en la base se puede
  llamar sin haber iniciado sesión: todas las políticas RLS confirmadas
  bien (dependen de `auth.uid()` o de `is_group_member`, que da `false` sin
  sesión -- la única abierta de verdad, `client_auth_events` "anyone can
  insert", ya era sabida y está para borrarse). De 4 funciones
  `security definer` que también heredaban `EXECUTE` de más (2 de `PUBLIC`
  por defecto, 2 de un grant directo a `anon` -- señal de que se crearon
  desde el Editor de Supabase, que por defecto se lo da a `anon` aparte):
  ninguna era explotable en la práctica (`handle_new_user`/`rls_auto_enable`
  solo corren como trigger, Postgres no las deja invocar a mano;
  `is_group_member`/`sync_split_category_to_other_members` ya traían su
  propio chequeo de `auth.uid()` adentro) pero se les cerró igual el acceso
  a `anon` por prolijidad, con cuidado de mantenerle el acceso a
  `authenticated` a las 2 que sí lo necesitan (de lo contrario se rompían
  las políticas RLS de medio EvenGroup). Probado en vivo (crear un gasto)
  sin problemas.

## 2026-11-09

- Bug en el campo de notas (`TextRow` en `Shared.jsx`, usado tanto por
  EvenCapital como por EvenGroup): al escribir muchas líneas, el texto que
  pasaba del tope de 160px desaparecía sin scroll -- ahora scrollea
  (`overflowY: auto` al enfocar). En la vista de detalle del gasto
  (`ExpenseDetail`, EvenGroupTab.jsx), las notas ahora respetan los saltos de
  línea (`white-space: pre-line`, antes se colapsaban en un párrafo) y se
  recortan a 4 líneas con un chevron junto al título "Notas" para
  expandir/colapsar si hay más contenido. Encontrado por Nicolas. De paso, el
  mismo `TextRow` colapsado (cuando no está enfocado, p.ej. llenando otro
  campo del form) pasó de mostrar solo la 1ra línea a mostrar hasta 3.
- Revertido el scroll interno del textarea de notas de hace un rato (tope de
  160px + `overflow: auto`): al estar enfocado creaba dos scrolls anidados
  (el del campo y el de la página), que se sentían trabados entre sí y no
  dejaban ver el final del texto sin hacer scroll aparte. Ahora el campo
  crece libre con el contenido mientras lo editás (sin tope, un solo scroll,
  el de la página), y vuelve a colapsar a 3 líneas al salir. Encontrado por
  Nicolas. Además, como crecer el campo no hace que el navegador vuelva a
  chequear solo si sigue visible, se agregó un `scrollIntoView` manual en
  cada letra nueva mientras está enfocado, para que la página siga al
  cursor mientras escribís una nota larga.

## 2026-11-06

- Login ahora acepta usuario además de email (`EvenlyApp.jsx`, campo "Email o
  usuario"): si lo que se escribe no tiene `@`, se resuelve primero a su email
  vía la función nueva `get_email_for_username` (SQL, corre Nicolas a mano en
  Supabase) y después se loguea normal. El registro no cambia, sigue pidiendo
  email y usuario por separado.

## 2026-11-05

- Reconciliación con EvenCapital ahora corre al toque después de crear,
  editar o borrar un gasto/pago en EvenGroup (`reconcileNow` en
  `EvenGroupTab.jsx`, 7 puntos), en vez de esperar a la próxima
  sincronización completa (que solo corre al abrir la app o reconectarse).
  Encontrado por Nicolas: un gasto borrado en EvenGroup se seguía viendo un
  rato en EvenCapital hasta recargar todo.
- Workflow de deploy (`.github/workflows/deploy.yml`): faltaba pasar
  `VITE_VAPID_PUBLIC_KEY` al build (secret ya creado en GitHub, pero el
  workflow nunca lo leía) -- agregado al `env:` del paso `npm run build`.
- Versión de build en Config (pie de página chico): hash corto del commit +
  fecha/hora en GMT+1 fijo (`a89b88c 5/11/26, 14:32`), calculado solo al
  compilar (`vite.config.js`, `execSync("git rev-parse --short HEAD")` +
  `define`) -- para confirmar a simple vista que un deploy se aplicó de
  verdad, sin depender de bumpear un número de versión a mano.
- Armado el código para notificaciones push de EvenGroup (gasto nuevo):
  `src/sw.js` (Service Worker propio, `vite.config.js` pasa a
  `injectManifest`), `src/lib/pushNotifications.js`, toggle en
  `ConfigScreen.jsx`, `created_by` en el insert de `EvenGroupTab.jsx`, y la
  primera Edge Function del repo
  (`supabase/functions/notify-new-expense/index.ts`). Falta todo el setup
  manual (SQL, claves VAPID, deploy, Database Webhook) antes de que
  funcione de verdad -- ver pendiente nuevo en `PENDIENTES.md` con los
  pasos exactos.

## 2026-11-04

- Bug: en un gasto/pago de EvenGroup donde pagó otra persona (no vos),
  "Cuenta de lo prestado" se quedaba pegada en el default de "¿Quién pagó?"
  con el que se abrió el formulario, sin actualizarse al cambiar de
  pagador -- a diferencia de "Cuenta" (arriba), que sí reaccionaba. Faltaba
  el efecto que la siguiera (`ExpenseForm`/`SettleUp` en
  `EvenGroupTab.jsx`), y ahora respeta si la tocaste a mano (igual que
  "Cuenta"). Encontrado por Nicolas.

## 2026-11-03

- Toggle nuevo "Mostrar categoría de grupo en gastos" en Editar grupo
  (EvenGroupTab.jsx, dentro del vínculo con EvenCapital), por defecto true.
  Si se apaga, se esconde el campo "Categoría de {grupo}" en crear/editar
  gasto y se reemplaza por el logo de EvenCapital (`EvenGroupIcon`, en
  negro) en el listado de actividad y en el detalle del gasto. Solo existe
  si el grupo está vinculado a EvenCapital -- columna nueva
  `sl_mm_links.show_group_category` (default true, corre Nicolas a mano en
  Supabase).
- Toggle "Transacción futura" oculto para transacciones sincronizadas de
  EvenGroup (`isSynced` en `TransactionForm.jsx`) — esa función era solo
  para Money Manager; antes aparecía editable ahí igual, inconsistente con
  el resto del form (que sí se bloquea cuando `isSynced`). `reconcileLink`
  nunca seteaba `is_future`, así que no afecta datos existentes.
- Redondeo a centavos en `computeCreditCardBalance` (`evenCapitalData.js`),
  `computeAmountMain` (`evenCapitalData.js`), `amountMainFor`
  (`evenGroupSync.js`) y los 3 agregados de `localAggregates.js` — evita
  ruido de punto flotante (ej. `741.960000000001`) en el pago automático de
  tarjeta y en los saldos agregados. Confirmado por SQL que no quedó ninguna
  otra transacción con el mismo problema (aparte de la de este mes, que
  Nicolas corrigió a mano reabriéndola y guardándola de nuevo).
- Logging temporal de eventos de auth (tabla `client_auth_events` +
  `EvenlyApp.jsx`, marcado `DEBUG TEMPORAL`) para investigar logouts
  inesperados en el celular de Nicolas — en espera de que vuelva a pasar
  para revisar la secuencia completa. Candidatas descartadas hasta ahora:
  "Enforce single session per user" (off), doble pestaña Safari+PWA del
  mismo origen (descartado, localhost ≠ origen de la app real), Private
  Relay marcando la IP como sospechosa (sin forma de confirmarlo). La
  sesión de las 08:06-09:06 del 2026-11-03 mostró una sola cadena de
  refresh token viva toda la hora, revocada recién al momento del único
  refresh exitoso — los 3 fallos previos usaron un token que no pertenecía
  a esa cadena (probablemente una copia vieja en memoria de la app
  congelada en segundo plano por iOS).
