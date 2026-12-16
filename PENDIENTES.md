# Pendientes de Money Manager

## Cambios de diseño vs. la app original

No son pendientes ni tareas por hacer — son decisiones de arquitectura/diseño
ya tomadas a propósito, que quedan anotadas acá como referencia rápida a
"¿por qué esto no es igual a la app original (Realbyte Money Manager)?" para
estos casos puntuales. No llevan checkbox porque no hay nada que "resolver".

- Transferencias modeladas como una sola fila (`account_id` + `to_account_id`) en vez de las 2 filas espejo que usa internamente la app original.
- Esquema relacional (Postgres/UUIDs) en vez del modelo Core Data/SQLite original.
- Colores del toggle Ingreso/Gasto/Transferencia adaptados a la paleta de Evenly, no los colores literales originales.
- Torta de Estadísticas con la paleta categórica validada (máx. 8 colores + gris para "el resto"), no los colores literales de la original.

---

## Pendientes

Lista viva de pendientes del proyecto. Reglas:

- Cuando se agregue algo nuevo (bug encontrado, feature pedida, decisión diferida), se suma acá.
- Cuando se resuelve algo, **no se borra**: se tacha (`~~texto~~`) y se le agrega la fecha de cuándo quedó resuelto.
- No depende de la memoria de Claude — este archivo es la fuente de verdad, vive en el repo.
- Cada tarea tiene un título corto siempre visible; el detalle completo (texto original + resolución) vive en un bloque `<details>` colapsable debajo. Las tareas `[x]` (ya resueltas/descartadas) arrancan colapsadas; las `[ ]` (pendientes) arrancan abiertas.

---

## A. Mejoras pendientes

- [ ] **Logout inesperado en iPhone -- reintentar `getSession()` al arrancar**
<details open><summary>Ver detalle</summary>

Encontrado 2026-12-14: a Nicolas se le cerró la sesión sola en el iPhone, sin haber tocado "Cerrar sesión". Se revisó la tabla de depuración `client_auth_events` (ver `logAuthEvent` en `EvenlyApp.jsx`, DEBUG TEMPORAL, pendiente de borrar cuando esto se resuelva) con esta consulta:

```sql
select created_at, user_id, event, detail
from client_auth_events
order by created_at desc
limit 30;
```

El registro mostró esta secuencia justo antes del problema:

```
17:23:06 → visibility: hidden   (la app se mandó a segundo plano)
                                  ... 38 minutos sin ningún evento ...
18:01:15 → auth:SIGNED_OUT       (user_id: null)
18:01:15 → auth:INITIAL_SESSION  (user_id: null, hasSession: false)
```

Lo clave: entre esos 2 eventos finales **no aparece ningún "visibility: visible"** (sí aparecía en todas las transiciones anteriores ese mismo día, ej. 17:21:02, 17:14:55). Eso significa que la app no "volvió" de segundo plano de la forma normal -- se recargó entera de cero (`INITIAL_SESSION` solo se dispara al arrancar), como cuando iOS descarga de la memoria una pestaña/PWA que estuvo mucho rato en segundo plano. Al levantarse desde cero, Supabase no encontró ninguna sesión guardada para restaurar.

**Investigado (sin certeza 100%, pero con reportes de otros usuarios de Supabase con el mismo síntoma exacto en iOS):** cuando iOS suspende la app en segundo plano, el auto-refresh del token de Supabase no puede correr (iOS pausa la ejecución de JS ahí) -- si además iOS descarga la página de la memoria, al reabrir se arranca de cero y el primer intento de leer la sesión guardada a veces falla de forma transitoria, aunque los datos sigan ahí (bug ya reportado, se resuelve solo con un segundo intento, sin necesitar un re-login). Fuentes:
- [getSession devuelve null intermitente en iOS (supabase-js#1560)](https://github-users.yhajoa.workers.dev/supabase/supabase-js/issues/1560)
- [iOS suspende la ejecución en segundo plano, el auto-refresh no puede correr](https://www.answeroverflow.com/m/1335871305416835132)
- [Problema específico del modo standalone de PWA en iOS (Apple Developer Forums)](https://developer.apple.com/forums/thread/649699)

**Arreglo propuesto, acordado con Nicolas, sin implementar todavía (se quedó sin uso disponible esa sesión):** en `useAuth()` (`EvenlyApp.jsx`), si el primer `supabase.auth.getSession()` al montar devuelve vacío, reintentarlo una vez más (con un pequeño delay) antes de dar por hecho que no hay sesión y mostrar el login. Si de verdad no hay sesión (logout real, token de verdad vencido), el reintento también sale vacío y no cambia nada -- solo tarda un poco más en confirmarlo. Es un cambio chico y acotado, solo toca el chequeo inicial de sesión al arrancar, no otro flujo.

**Contras discutidos con Nicolas:**
- Si la causa real NO es el glitch transitorio (ej. iOS de verdad borró los datos guardados, o el token realmente venció), el reintento no arregla nada -- el logout inesperado va a seguir pasando igual, con o sin este cambio. No hay forma de saberlo con certeza de antemano.
- Costo real, acotado: unos cientos de milisegundos más de espera antes de mostrar el login, pero SOLO en el caso en que de verdad no hay sesión (ya hoy esa pantalla tarda un poco por el intento de traer el perfil).

**Siguiente paso después de implementarlo:** dejar la tabla `client_auth_events` corriendo un tiempo más para confirmar si baja la frecuencia del problema o sigue pasando igual -- eso ayuda a distinguir cuál de las 2 causas es la real.

**2026-12-16, implementado:** `getSessionWithRetry()` nueva en `EvenlyApp.jsx` -- si el primer `supabase.auth.getSession()` al montar viene sin sesión, espera 500ms y lo vuelve a intentar una vez antes de darla por perdida. Queda abierto este ítem a propósito (no se puede confirmar al instante, hay que esperar a que vuelva a pasar un backgrounding largo real) -- cerrar cuando se confirme que bajó la frecuencia del logout inesperado, o reabrir con más info si sigue pasando igual (ahí sería la otra causa, no el glitch transitorio).

**2026-12-16, agregado registro de los 2 intentos:** para no depender solo de "¿me volvió a pasar o no?", `getSessionWithRetry` ahora deja 2 eventos nuevos en `client_auth_events` (`getSessionRetry:emptyFirstTry`, y después `getSessionRetry:recovered` o `getSessionRetry:stillEmpty` según cómo salió el segundo intento) -- la próxima vez que esto pase, la misma consulta SQL de más arriba va a mostrar directamente si el reintento atrapó el glitch o no, sin tener que adivinar.

</details>

- [x] ~~15 bugs encontrados por /code-review (nivel max) sobre lo del 2026-12-13~~
<details><summary>Ver detalle</summary>

Agregado 2026-12-13, al final de la sesión de escrituras optimistas/Realtime/sync incremental (ver resto de las entradas de hoy y `BITACORA.md`) — Nicolas pidió revisar línea a línea los 8 commits de hoy (`d34d648^..HEAD`) antes de confiar en ellos. Corrida `/code-review max`, 15 hallazgos confirmados (cada uno verificado independientemente, no son solo sospechas). Sin empezar a arreglar — se quedó sin uso disponible esa sesión. Orden sugerido al retomar: grupo 1 primero (duplican plata/datos reales), después grupo 2 (el cartel de fallos que se armó hoy mismo, especialmente que "Reintentar" no reintenta nada), el resto después.

**Grupo 1 — pueden duplicar o perder datos reales:**
1. `src/lib/offlineSupabase.js:50` — `_execute()` siempre optimista devuelve `{error:null}` para TODO insert/update/delete/upsert, así que un rechazo real del servidor (RLS, FK, NOT NULL, índice único) nunca llega al `try/catch` de la pantalla que llamó — muestra éxito y sigue, el error queda enterrado y anónimo en el cartel de fallos recién creado.
2. `src/lib/evenCapitalData.js:567` — `generateDueRecurring` no tiene guard de concurrencia (a diferencia de `runCreditCardAutoPay`, que sí usa compare-and-swap por el mismo motivo) — 2 `runFullSync` superpuestos (ahora más probables, `reload()` ya no bloquea) pueden generar la misma recurrente 2 veces, transacción duplicada sin ningún error visible.
3. `src/lib/fetchTimeout.js:32` — `cancelStaleRequests()` aborta CUALQUIER pedido en curso al volver a primer plano, pero `withTimeout` ahora también envuelve subidas de la cola (no idempotentes, no solo lecturas) — puede abortar del lado del cliente una subida que el servidor ya confirmó, y el reintento automático la duplica.
4. `src/lib/writeQueue.js:172` — el espejo local en Dexie de la rama "update" está en un `.catch(() => {})` que traga cualquier fallo mientras igual se da la entrada por sincronizada (Dexie queda desactualizado sin rastro); insert/upsert/hard_delete no tienen ningún catch alrededor de su propio espejo, con el mismo riesgo de duplicado que el punto 3 si falla después de un insert exitoso.
5. `src/lib/writeQueue.js:91` — `isPermanentError` solo matchea SQLSTATE de 5 caracteres; códigos propios de PostgREST (ej. `PGRST116`, 8 caracteres) se clasifican transitorios y quedan reintentándose en silencio para siempre, con riesgo de duplicado (el insert no es idempotente al reenviar).

**Grupo 2 — el cartel de fallos (`FailedWritesBanner`) armado hoy mismo no funciona como se pensaba:**
6. `src/lib/writeQueue.js:111` — **"Reintentar" no reintenta nada de verdad**: pone la entrada en "pending" pero nunca llama a `scheduleDrain()`/`drainQueue()` — el cartel la hace desaparecer dando la impresión de que se arregló, pero el cambio se puede quedar sin subir indefinidamente.
7. `src/lib/writeQueue.js:115` — "Descartar" solo borra la entrada de la cola, nunca revierte la mutación optimista que ya quedó en Dexie — puede dejar datos fantasma hasta por 24h (el próximo resync completo de respaldo).
8. `src/lib/writeQueue.js:44` — `compactQueue` agrupa solo dentro del mismo status ("pending"/"failed" por separado) — editar una fila cuyo insert original quedó "failed" y después tocar "Reintentar" en ese insert viejo puede pisar la edición más nueva con el payload viejo.
9. `src/EvenlyApp.jsx:255` — `logout()` no limpia Dexie ni `write_queue` (que no tiene columna `user_id`) — si 2 personas comparten dispositivo/pestaña sin recargar la página entera entre sesiones, la segunda puede heredar los pendientes/fallos de la primera, cartel incluido.

**Grupo 3 — navegación/UI:**
10. `src/screens/evencapital/CuentasTab.jsx:512` — crear un grupo de cuentas nuevo pasa un id temporal (`tmp_`) a `onCreated`; cuando la cola drena y lo reemplaza por el id real, la pantalla puede no encontrar el grupo y rebotar sola a la lista, perdiendo cualquier formulario anidado en curso.
11. `src/EvenlyApp.jsx:761` — desuscribirse de un canal de Realtime es asíncrono — un broadcast ya en tránsito para un grupo del que acabás de salir/perder acceso puede igual llegar después y `reloadGroup` (sin filtro de borrado/membresía) lo resucita en la lista.

**Grupo 4 — Marcadores:**
12. `src/lib/bookmarksData.js:70` — el chequeo de duplicado mira también los marcadores borrados (a propósito, para calzar con el índice único del servidor que no tiene WHERE) — recrear un marcador idéntico a uno ya borrado queda IMPOSIBLE para siempre, no existe ninguna forma de purgar/recuperar un marcador borrado.
13. `src/lib/bookmarksData.js:72` — la detección de duplicado pasó de un chequeo autoritativo del servidor a un snapshot local — una carrera real entre 2 dispositivos creando el mismo marcador ya no se resuelve con el toast amigable de antes, ahora choca contra el índice único y aparece como fallo permanente en el cartel (mensaje crudo, Reintentar/Descartar a mano).

**Grupo 5 — menores:**
14. `src/lib/syncEngine.js:41` — `resolvePullCursor` no se protege de un valor de cursor corrupto en `sync_meta` — `new Date(cursorValue)` inválido revienta sin capturarse, abortando toda la cascada de sync en silencio hasta corregir el cursor a mano.
15. `src/lib/syncEngine.js:107` — el segundo chequeo de cola agregado hoy angosta pero no cierra del todo la carrera entre confirmar cola vacía y el `delete`+`bulkPut` del resync completo — autocorregible solo, la fila reaparece en el siguiente ciclo.

**Resuelto 2026-12-14** — 13 de los 15 arreglados, 2 dejados a propósito:

- **2** (`generateDueRecurring`): reclamo atómico (compare-and-swap sobre `next_date`) antes de insertar, mismo patrón que ya usaba `runCreditCardAutoPay`.
- **3** y **9** (resolvieron juntos): `withTimeout` ahora acepta `{ cancelable: false }` — las 5 subidas de `writeQueue.js` (incluida la de `discardQueueItem`) lo usan para no quedar expuestas a `cancelStaleRequests` al volver de segundo plano.
- **4**: el espejo local post-éxito quedó en un helper (`mirrorLocal`) que nunca deja que su propio fallo dispare un reintento de la escritura ya confirmada en el servidor.
- **5**: `isPermanentError` ahora también reconoce códigos de PostgREST (`PGRST*`), no solo SQLSTATE de Postgres.
- **6**: `retryQueueItem` ahora dispara el drenado de verdad (antes solo cambiaba el status y listo).
- **7**: `discardQueueItem` ahora corrige la copia local contra el estado real del servidor para esa fila (no solo borra la entrada de la cola).
- **8**: `enqueue()` reincorpora como "pending" cualquier fallo viejo de la misma fila, para que se compacte junto con la edición nueva en vez de quedar huérfano con un payload viejo.
- **9** (logout): `logout()` ahora limpia toda la base local (Dexie) antes de cerrar sesión.
- **10**: el insert de `writeQueue.js` ahora hace el `delete`+`put` que reemplaza el id temporal dentro de una sola transacción Dexie, sin instante intermedio sin la fila.
- **11**: la suscripción de Realtime chequea (con un ref, no solo la dependencia del efecto) que el grupo siga siendo válido antes de reaccionar a un aviso que llegó tarde.
- **12**: crear un marcador idéntico a uno ya borrado ahora lo "revive" (le saca el borrado) en vez de bloquear para siempre.
- **14**: `resolvePullCursor` trata un cursor corrupto como "sin cursor" (pull completo) en vez de reventar.

**Dejados sin arreglar, a propósito:**
- **1** (que las escrituras optimistas nunca devuelvan un error sincrónico): no se revierte — hacerlo significaría volver a bloquear la pantalla, exactamente lo que se quiso evitar con todo este cambio. En cambio, se mitigó: `FailedWritesBanner` ahora se abre solo la primera vez que aparece un fallo nuevo (antes arrancaba siempre colapsado, podía pasar desapercibido).
- **13** (la carrera de marcadores entre 2 dispositivos ahora muestra un error crudo en vez del aviso amigable de antes): es rarísima, el resultado sigue siendo seguro (nada se pierde ni se corrompe, solo hay que tocar Descartar una vez), no amerita más esfuerzo.
- **15** (ventana de carrera minúscula en el segundo chequeo de cola): autocorregible sola, cerrarla del todo requeriría una transacción mucho más invasiva — desproporcionado para un caso que se arregla solo en el siguiente ciclo.

Con tests nuevos (`writeQueue.test.js`, `syncEngine.test.js`, `fetchTimeout.test.js`): clasificación de `PGRST*` como permanente, cursor corrupto tratado como nulo, y que `{cancelable:false}` sobrevive a `cancelStaleRequests`. Lo que no se pudo testear automático (requeriría mockear Supabase/Dexie): el reclamo atómico de `generateDueRecurring`, el revivir un marcador borrado, y el Reintentar/Descartar de verdad del cartel -- verificados por revisión de código, pendientes de confirmar a mano.

**2026-12-14, corrección encontrada probando a mano el punto 7:** `discardQueueItem` buscaba la fila real del servidor por el id LOCAL del insert que falló -- pero ese id nunca existió del lado del servidor (el insert entero fue rechazado), así que nunca iba a encontrar nada. El caso real (2 dispositivos creando el mismo marcador casi a la vez, uno gana bajo OTRO id) necesita un resync de la tabla entera para que la fila que sí existe aparezca, no un lookup puntual -- ahora, al descartar un insert fallido, se dispara ese resync en segundo plano (usa `user_id` del propio payload encolado).

</details>

- [x] ~~Brecha de seguridad en login por usuario~~
<details><summary>Ver detalle</summary>

~~Encontrado por Nicolas 2026-11-23: `get_email_for_username` (agregada el
2026-11-06 para el login por usuario) era invocable con la clave anon
(pública, va en el bundle) desde cualquiera, sin haber iniciado sesión —
cualquiera que supiera un nombre de usuario podía sacar el correo real
asociado.~~ Resuelto 2026-11-23: reemplazado por la Edge Function `login`
(`supabase/functions/login/index.ts`), que resuelve usuario→correo con la
service role (nunca sale del servidor) y devuelve solo la sesión (tokens).
Se usa también para login por correo, no solo por usuario, para que el
límite de intentos aplique parejo a los dos casos (5 fallos en 15 minutos,
por identificador y por IP, tabla nueva `login_attempts` sin políticas
RLS — solo la Edge Function, con service role, puede tocarla).

Desplegada, probada en los 2 iPhones (el de Nicolas y el de Paulina), y
`EXECUTE` de `get_email_for_username` revocado para `anon`/`authenticated`.
Gotcha encontrado al revocar: `revoke ... from anon, authenticated` no
alcanzaba (`has_function_privilege('anon', ...)` seguía dando `true`)
porque Postgres le da `EXECUTE` a `PUBLIC` por defecto al crear cualquier
función, y `anon` hereda de `PUBLIC` — hubo que revocar de `PUBLIC`
explícitamente también. Si se crea otra función sensible a futuro, conviene
revocar de `PUBLIC` desde el principio en vez de solo otorgar a los roles
que sí deben usarla.

</details>

- [x] ~~Notificaciones push de EvenGroup (gasto nuevo) — falta el setup manual en Supabase~~
<details><summary>Ver detalle</summary>

Pedido de Nicolas 2026-11-05: avisar por notificación push cuando alguien agrega un gasto nuevo a un grupo de EvenGroup, a los demás miembros que participan en ese gasto puntual (no a todo el grupo a ciegas), excepto a quien lo creó. Todo el código ya está escrito (ver plan `expressive-wiggling-aurora.md` para el detalle completo de la arquitectura):

- `src/sw.js` (nuevo) + `vite.config.js` (modo `injectManifest`): listeners `push`/`notificationclick`.
- `src/lib/pushNotifications.js` (nuevo): pedir permiso, suscribir/desuscribir, guardar en `push_subscriptions`.
- Toggle "Notificaciones de EvenGroup" en Config (`ConfigScreen.jsx`, junto al toggle de "EvenGroup").
- `EvenGroupTab.jsx`: el insert de un gasto nuevo ahora manda `created_by: session.userId`.
- `supabase/functions/notify-new-expense/index.ts` (nuevo, primera Edge Function del repo): recibe el Database Webhook, resuelve a quién le toca, manda el push con `npm:web-push`.

Hecho 2026-11-05: SQL corrido, claves VAPID generadas, función desplegada
"Via Editor" (sin CLI, terminó siendo más simple), secrets de la función
cargados, webhook creado (Integrations → Database Webhooks, tabla
`expenses`, evento Insert, destino `notify-new-expense`).

Falta, todavía a mano por Nicolas:
1. Agregar `VITE_VAPID_PUBLIC_KEY` como secret de GitHub Actions +
   `.env.local` (esto es DISTINTO de los secrets de la Edge Function que ya
   cargó — este lo necesita el código del navegador para poder
   suscribirse) y volver a desplegar (push a `main`, o "Run workflow" a
   mano) para que el build lo tome.
2. Activar el toggle "Notificaciones de EvenGroup" en Config, en su
   teléfono y en el de Paulina.
3. Probar en vivo con los dos: un gasto que la incluya a ella (le debe
   llegar), uno que no (no debe llegar nada) — recién ahí se da por
   resuelto.

**Resuelto 2026-12-14:** confirmado funcionando con los 2 casos probados en vivo (Nicolas y Paulina).

</details>

- [x] ~~Bug: "Compensar lo prestado" transfiere a la cuenta equivocada~~
<details><summary>Ver detalle</summary>

~~`computeLendOffsetDesired` (`src/lib/evenGroupSync.js:272-306`) transfiere, al cerrar cada ciclo de la tarjeta, desde `lend_offset_account_id` hacia `link.default_other_account_id` ("Gastos ajenos"). El comentario del propio código dice que el objetivo es que "Saldo no se vea rebajado por lo que en realidad le toca devolver al grupo" — pero el destino real (Gastos ajenos) solo logra eso si esa cuenta coincide con la cuenta de pago de la tarjeta (`payment_account_id`), algo que hoy ni siquiera se trae en la consulta de este archivo. Encontrado por Nicolas, 2026-10-29, al cuestionar el tooltip de este campo: la compensación nace porque la tarjeta pagó algo prestado, así que el destino lógico es la cuenta que pagó la tarjeta, no "Gastos ajenos".~~ Resuelto 2026-10-29: `buildSyncContext` ahora trae `payment_account_id` de la cuenta de "Lo que prestás" (select agregado), y `computeLendOffsetDesired` usa `ctx.lendAccountRow.payment_account_id` como `to_account_id` en vez de `link.default_other_account_id` — con guard nuevo (no genera nada si esa tarjeta no tiene cuenta de pago configurada, caso posible si "Pago automático" está apagado). Se autocorrige solo: `reconcileLink` ya compara `to_account_id` de lo existente contra lo recién calculado, así que cualquier transferencia de compensación creada en meses anteriores con el destino viejo se actualiza sola la próxima vez que sincronice, sin migración a mano.

</details>
- [x] ~~Bug: "Compensación de lo prestado" se autoborraba en cada sincronización~~
<details><summary>Ver detalle</summary>

~~`computeLendOffsetDesired` (`src/lib/evenGroupSync.js`) armaba su `key` de deduplicación como `lend_offset:${cycleStartKey}:${currency}:lend_offset` (fecha+moneda sueltos), pero `reconcileLink` empareja existente-vs-deseado por `${sl_source_kind}:${sl_source_id}:${sl_role}`, donde `sl_source_id` es el uuid que devuelve `cycleStartUuid(cycleStartKey, currency)` — un string completamente distinto. Como nunca coincidían, cada corrida de `reconcileLink` veía la fila recién insertada como "ya no deseada" y la borraba (`deleted:true`) en la misma pasada en la que la había creado, dejándola borrada para siempre (la reinserción topaba con el índice único y no hacía nada). Introducido junto con la función misma (commit `8048e08`), encontrado en auditoría de todo lo tocado por el rediseño de formularios, 2026-10-30 — nunca se había notado porque a Nicolas todavía no le había cerrado un ciclo real con esto configurado.~~ Resuelto 2026-10-30: `key` ahora se arma con el mismo `source_id` (el uuid) que se guarda, igual que ya hacían gastos/pagos.

De paso, en la misma auditoría:
- El ícono de EvenGroup (`EvenGroupIcon`) embebido a mano dentro de 6 `rowLabel` en `EvenGroupCapitalLink`/`ExpenseForm` reproducía la misma orfandad de ícono-en-texto-clampeado que ya se había resuelto una vez para el ⓘ de ayuda (ver más abajo, sección de rediseño) — resuelto agregando un prop `badge` nuevo a `PickerField` (hermano flex del label, igual que `info`) y moviendo los 6 usos ahí.
- "Compensar lo prestado" podía configurarse sobre una tarjeta sin "Cuenta de pago" asociada sin ningún aviso — la transferencia simplemente nunca se generaba, en silencio. Se agregó un aviso en rojo bajo el campo cuando pasa eso.
- Import muerto de `Lock` en `TransactionForm.jsx` (quedó de un commit anterior, nunca se usó).

Re-revisando a fondo a pedido de Nicolas ("es algo delicado que no puede quedar mal"), apareció un problema de diseño más amplio en la misma función: `computeLendOffsetDesired` recalculaba ENTERA la compensación en cada sincronización a partir de la configuración ACTUAL del vínculo (qué tarjeta es "Lo que prestás" hoy, cuál es su "Cuenta de pago" hoy) — si esa config cambiaba más adelante (otra tarjeta, se borraba la cuenta de pago), las compensaciones YA GENERADAS en el pasado dejaban de verse como necesarias y se borraban (soft-delete), aunque representaran plata ya movida de verdad. Inconsistente con cómo se tratan los gastos/pagos individuales, que quedan fijados para siempre (`sl_mm_expense_choices`) desde la primera sincronización.

Resuelto 2026-10-30 con la solución robusta (elegida por Nicolas sobre una alternativa más chica): tabla nueva `sl_mm_lend_offset_periods` que fija, la primera vez que un ciclo de tarjeta necesita compensarse, qué cuenta de origen/destino se usó — de ahí en más, cambiar la config del vínculo nunca mueve ni borra un período ya fijado, solo deja de generar compensaciones nuevas hasta que se vuelva a configurar bien. De paso, `computeLendOffsetDesired` pasó a agrupar los legs de préstamo por su PROPIA cuenta (ya fijada por gasto), no por "la cuenta actual del vínculo" — así, si algún día cambiás de tarjeta en "Lo que prestás", los ciclos de la tarjeta vieja siguen compensándose bien, en vez de perderse de vista. `reconcileEvenGroup` ahora trae todas las cuentas del usuario de una sola vez (antes era una consulta angosta por vínculo), y `cycleStartUuid` (el uuid derivado, ya no hace falta) se borró del todo. Nuevos tests puros en `src/lib/__tests__/evenGroupSync.test.js` (`groupLendOffsetPeriods`) cubren: ciclo cerrado simple, ciclo todavía abierto, 2 tarjetas distintas con historial simultáneo, 2 monedas en el mismo ciclo, cuenta sin tarjeta/sin día de corte, y un período cuyo total neto da 0.

**Requiere correr el SQL de `sl_mm_lend_offset_periods` a mano en el SQL Editor de Supabase antes de que este código funcione** (ver `SPLIT_MONEY_LINK_PLAN.md`, sección "Esquema nuevo"). No hace falta ninguna migración de datos: lo que ya exista en `mm_transactions` con el `sl_source_id` viejo (derivado) se autocorrige solo en la próxima sincronización (se borra por "ya no deseado" con la clave vieja, y se recrea fijado con la clave nueva) — Nicolas confirmó que hoy no tiene ninguna transacción real de este tipo todavía, así que esto no tiene ningún efecto práctico ahora mismo.

</details>
- [x] ~~Calculadora en los campos de importe~~
<details><summary>Ver detalle</summary>

~~Input custom de calculadora en los campos de importe, como los de la app Money Manager original (permite escribir operaciones tipo "12+8" y resuelve el cálculo en el campo, en vez de un input numérico plano).~~ Resuelto 2026-10-09: nuevo componente compartido `CalculatorAmountInput` (`src/components/Shared.jsx`), un teclado propio fijo abajo (no el teclado nativo del celular) que muestra la expresión completa mientras se teclea y la resuelve con "=" o "Ok" (este último además salta directo al siguiente campo, igual que la app original). Aplicado en 3 campos: Importe de Transacciones (Money Manager), Importe de "Nuevo/Editar gasto" y de "Registrar pago" (Split Ledger). Revertido a input plano en los campos de lista por persona (pagadores múltiples y modo "Montos" del reparto) por ser muy angostos para el teclado: la lógica de auto-scroll para no tapar el campo queda en el componente, lista para reusar ahí si hace falta más adelante.

</details>

- [x] ~~Cargar el monto convertido en vez de la tasa de cambio~~
<details><summary>Ver detalle</summary>

~~En el campo de tasa de cambio, permitir que el usuario cargue directamente el monto final convertido en vez de la tasa (ej. en una transacción de 100 USD, poder escribir "90" para decir "esto equivale a 90 EUR" en vez de escribir la tasa "0.9").~~ Resuelto 2026-10-09: nuevo componente `CurrencyConversionField` (`src/components/Shared.jsx`), reemplaza tanto "Importe" como "Tasa de cambio" por una sola hoja (mismo teclado fijo que `CalculatorAmountInput`) que se abre sola al elegir una moneda distinta a la de la cuenta. Pide siempre el "Valor" (importe en la moneda de la transacción, con calculadora completa) y, según el modo, la "Tasa de conversión" (numérico simple) o el "Valor convertido" (el monto ya en la moneda de la cuenta, también con calculadora). Solo en Transacciones (Money Manager): Split Ledger no tiene hoy ningún concepto de tasa de cambio, no aplica ahí.

</details>

- [x] ~~Barra de tabs visible en pantallas de solo lectura~~
<details><summary>Ver detalle</summary>

~~Que el footer (los botones de abajo, ej. Guardar/Cancelar) se vea siempre con menos opacidad/presencia mientras estás en un formulario de edición/creación, para no competir visualmente con el contenido del formulario.~~ Resuelto 2026-10-09, pero no como se planteó originalmente: Nicolas decidió que esto no debería pasar nunca (el footer de Guardar/Cancelar es de formularios, y ahí no hace falta atenuarlo). En cambio, la idea real era mostrar la barra de navegación de 5 tabs (hoy solo visible en la raíz de cada tab) en pantallas de lectura/navegación que no son formularios y hoy la pierden. Se agregó en 4 lugares puntuales: Split Ledger (abrir un grupo, detalle de un gasto, detalle de un pago) y Config → Transacciones repetidas, todo controlado desde un único booleano (`showTabBar` en `src/SplitLedger.jsx`). De paso se corrigió el botón "+" de Split Ledger (grupo), que quedaba tapado por la barra ahora visible ahí.

</details>

- [x] ~~Importar gastos desde foto (OCR + reconocimiento de comercio)~~
<details><summary>Ver detalle</summary>

~~Poder subir una foto de las transacciones del banco y que me reconozca de donde es y el monto. Si la foto tiene 10 transacciones, pues me crea un "modal" con 10 pasos en donde me pregunta 1 a uno esos gastos para yo ponerlos. Me autocompleta el monto. La idea es que sea cómo un machine learning que se aprenda la descripción que aparece. Entonces si luego subo una captura con un lugar que ya había subido, el reconoce que X descripción es Y categoría y Z nota, entonces me autocompleta esas 2 cosas y el monto para que solo sea que yo confirme y sea más rápido.~~ Resuelto 2026-10-10, probado con capturas reales de banco (incluye 2 layouts distintos: fecha+descripción+monto en 2 y en 3 líneas separadas). "Importar gastos" (ícono "Camera" en el menú de Transacciones): pide una foto + una cuenta + una fecha de respaldo, corre OCR 100% local con Tesseract.js (assets auto-alojados en `public/tesseract/`, nunca se descargan de un CDN ni la foto sale del dispositivo, verificado por Network tab), y abre un asistente paso a paso (`PhotoImportWizardScreen`) que muestra cada transacción candidata (fecha, monto con calculadora, categoría, descripción con autocompletado, nota, tipo Ingreso/Gasto) para confirmar u omitir — nada se guarda en la base hasta terminar el lote completo, así "Atrás" y el botón de salir (arriba a la derecha, con confirmación) no dejan nada a medio guardar. Nueva tabla `mm_description_rules` (clave de reconocimiento = descripción cruda del OCR, separada del título final editable) que recuerda, por comercio, la última categoría/nota/tipo usados: no es ML real, es una tabla de búsqueda que se autocorrige con lo que el usuario confirma cada vez, y que además se consulta dentro del mismo lote (si la foto trae el mismo comercio repetido, confirmar el primero ya sugiere en el segundo y el tercero sin esperar a que se guarde nada).

</details>

- [x] ~~Autocompletado de notas también en Split Ledger~~
<details><summary>Ver detalle</summary>

~~Extender el autocompletado de notas (E) a Split Ledger — hoy solo vive en Money Manager.~~ Resuelto 2026-10-14: el campo "Descripción" de `ExpenseForm` sugiere los mismos títulos recientes que ya usa Money Manager (reusa `useRecentNoteTitles` tal cual), solo cuando el grupo está vinculado a Money Manager y el usuario tiene activo "Autocompletar notas" en Ajustes. A propósito NO sugiere desde las descripciones propias de Split Ledger, solo desde las de Money Manager.

</details>

- [x] ~~Modo offline completo en Money Manager~~
<details><summary>Ver detalle</summary>

~~Modo offline: poder ver transacciones ya cargadas y seguir usando la app sin señal (ej. viajando). Nicolas entiende que sincronizar con la base igual requiere conexión, pero plantea que la data se guarde localmente y las transacciones nuevas/ediciones queden en una cola que se sube sola apenas vuelve la señal.~~ Resuelto 2026-10-17: Money Manager queda offline completo (lectura y escritura) — copia local en IndexedDB vía Dexie (`src/lib/localDb.js`), toda escritura pasa por un shim (`src/lib/offlineSupabase.js`) que escribe directo si hay señal o encola en `write_queue` si no (`src/lib/writeQueue.js`), y al reconectar se drena la cola y se trae todo fresco (`src/lib/syncEngine.js`). Los agregados que antes eran vistas de Postgres (saldos, totales por categoría/mes) se recalculan en el cliente (`src/lib/localAggregates.js`). Un Service Worker (`vite-plugin-pwa`) cachea la app para que incluso un recargo de página sin señal funcione. Split Ledger queda online-only a propósito (sí hay resolución de conflictos real ahí: varios miembros pueden escribir el mismo grupo) — ver idea relacionada en B sobre permitirlo para grupos sin otros miembros.

</details>

- [x] ~~Diferenciar visualmente toggles/selectores de botones de acción~~
<details><summary>Ver detalle</summary>

~~Diferenciar visualmente los botones de "toggle"/selector de estado (ej. pestañas Ingreso/Gasto, el selector "Promedio de N meses" / "Mes específico" del modal de comparar en Estadísticas) de los botones de acción (Guardar, Aplicar, Quitar, etc.) — hoy comparten el mismo estilo (relleno sólido naranja cuando están "activos"/son primarios, borde blanco cuando no), lo que puede confundir "esto es un estado que queda elegido" con "esto es una acción que se ejecuta y termina ahí", sobre todo cuando aparecen juntos en la misma pantalla. Agregado 2026-10-19.~~ Resuelto 2026-10-19: nuevo componente compartido `SegmentedControl` (`src/components/Shared.jsx`) — riel gris con una píldora blanca que "flota" en la opción activa (texto en color, nunca relleno sólido), reemplazando `styles.tab`/`styles.tabActive` en los 11 lugares que los usaban (`ConfigScreen`, `EstadisticasTab` ×2, `AccountActivityScreen`, `FiltersPanel`, `PhotoImportWizardScreen`, `TransactionForm`, `SplitLedgerTab` ×3, y el propio `Shared.jsx`). El naranja sólido queda reservado solo para botones de acción reales. Diseño elegido por Nicolas entre 4 mockups comparados en vivo en la tab de Transacciones.

</details>

- [x] ~~Loading en todos los botones de acción~~
<details><summary>Ver detalle</summary>

~~Revisar el loading de todos los botones de acción (guardar, eliminar, crear, etc.): muchos no muestran que el programa está haciendo algo mientras el usuario sigue viendo la pantalla, lo cual da la sensación de que hay un bug. Ejemplo encontrado: al confirmar "Eliminar" en una transacción recurrente, el botón no queda en `disabled` ni cambia su texto (a diferencia de "Guardar"/"Guardando") mientras se borra — se queda ahí sin ningún indicio visual hasta que, un par de segundos después, recién te saca del registro. Probablemente pase en todas las confirmaciones de eliminar (`ConfirmInline`) de otras pantallas también. Hacer una batida completa para confirmar que cada botón de acción queda deshabilitado y cambia su texto a la forma "-ando/-iendo" (ej. "Eliminando…") mientras la acción está en curso, igual que ya pasa con Guardar/Guardando. Agregado 2026-10-17.~~ Resuelto 2026-10-19: batida completa de los 13 usos de `ConfirmInline` (conectado el texto/disabled en los que ya tenían el estado armado, agregado donde faltaba del todo: marcador favorito, categoría, gasto/pago de Split Ledger, cerrar sesión) más 2 botones fuera de `ConfirmInline` (Aceptar/Rechazar invitación, "Confirmar" de borrar grupo completo). De paso se encontró y corrigió un bug real en el propio `ConfirmInline` (`src/components/Shared.jsx`): el atenuado (`opacity`) de `confirmDisabled` solo se aplicaba cuando `danger={false}`, así que ningún botón de "Eliminar/Borrar" (todos `danger=true` por default) se veía atenuado aunque ya estuviera bien deshabilitado — detectado probando en vivo con throttling de red.

</details>

- [x] ~~PickerField como hoja que sube desde abajo~~
<details><summary>Ver detalle</summary>

~~Customizar todos los inputs para que sean con el mismo diseño propio de la app. Hacer que los campos desplegables de cuentas y categorías (`PickerField`) salgan también abajo del todo (como un teclado fijo), en vez de desplegarse pegados al input como hoy, igual que ya quedó resuelto para la calculadora de Importe. Agregado 2026-10-09.~~ Resuelto 2026-10-24: `PickerField` (componente compartido, `src/components/Shared.jsx`) pasó a ser una hoja que sube desde abajo (mismo mecanismo que `CalculatorAmountInput`) — al ser un cambio en el componente compartido, aplica de una a TODAS las pantallas que ya usaban `PickerField` (`AccountDetailScreen`, `PhotoImportWizardScreen`, `EvenGroupTab`, etc.), no solo a `TransactionForm.jsx`. Lo que SÍ queda pendiente ahí (no en este cambio) son las variantes visuales nuevas (`rowLabel`/`compact`/`listStyle`, fila sin caja) — esas sí son solo de `TransactionForm.jsx` por ahora, ver lista de formularios de la sesión 2026-10-24 para ir llevándolas al resto.

</details>

- [x] ~~Gastos futuros, todavía no cobrados en la cuenta~~
<details><summary>Ver detalle</summary>

~~Migrado desde `TAREAS_ACTUALES.md` (borrado 2026-10-29). Poder cargar un gasto que ya se sabe que va a pasar en una fecha futura (ej. un viaje que se va a cobrar tal día) pero que todavía no impactó el saldo real de la cuenta — para tenerlo anotado/planeado sin que ya reste del balance como si hubiera pasado. Pensar cómo se distingue esto de un gasto normal (¿un estado "pendiente de cobro" aparte, una fecha futura que no cuenta para el saldo corriente hasta que llega, algo manual que se marca como "ya se cobró"?) y cómo interactúa con lo demás (recurrentes, estadísticas, Saldo Real).~~ Resuelto 2026-10-31: columna `is_future` en `mm_transactions` + `isFuturePending(t, now)` (`src/lib/helpers.jsx`) como criterio central — `is_future && date > ahora`, se "activa" sola en el momento en que la fecha pasa, sin ninguna acción manual ni job de fondo. Excluida de saldos/Estadísticas en los 4 agregadores compartidos (`localAggregates.js`, `computeCreditCardBalance`/`aggregateByCategory` en `evenCapitalData.js`) y en las sumas sueltas de cada pantalla (`TransactionDayGroups`, `DiarioTab`, `SearchScreen`, `CategoryDrillDownScreen`, `AccountActivityScreen`), sin dejar de mostrarse en los listados (ícono de reloj de arena). Toggle "Transacción futura" en `TransactionForm.jsx`, filtro "Solo transacciones futuras" en Filtros, y página nueva "Valores por defecto" en Config para activar esto por defecto según la fecha.

</details>

- [x] ~~Saldo Real: terminar de migrar y probar con un ciclo real~~
<details><summary>Ver detalle</summary>

Migrado desde `TAREAS_ACTUALES.md` (borrado 2026-10-29, ya resuelto el resto de ese archivo) — quedan 3 pasos abiertos del rediseño de "Saldo Real"/Pendiente TC:
1. Congelar "Pendiente TC": el saldo acumulado de préstamos viejos (de antes del mecanismo directo TC↔pseudo-cuenta del grupo) se deja quieto tal cual, no se intenta reconciliar con el sistema nuevo. De acá en adelante esa cuenta solo se sigue usando a mano para lo que no es de ningún grupo (ej. "pizza entre amigos").
2. Vaciar `pendienteTcAutoSum` del bloque de Nico en `src/lib/customUserConfig.js`: esa automatización sumaba cada préstamo nuevo a mano a "Pendiente TC", comportamiento viejo que el mecanismo nuevo (TC→pseudo-cuenta directo) ya no necesita. Se borra una vez confirmado que el sistema nuevo funciona bien un ciclo completo (ver punto 3).
3. Probar con un ciclo real completo: prestar algo nuevo vía la tarjeta, esperar a que cierre el ciclo de facturación, y confirmar que "Compensación de lo prestado" se genera sola, con el monto correcto, al destino correcto (la cuenta de pago de la tarjeta, recién corregido 2026-10-29 — ver el bug ya resuelto arriba en esta misma sección). Plan de Nicolas: probarlo con su cuenta real el mes que viene.

**Encontrado y resuelto 2026-10-31** (antes de llegar a probar un ciclo real): Nicolas notó que "Saldo Real" (`CuentasTab.jsx`) estaba desfasado exactamente por lo prestado en 2 gastos nuevos. Causa: desde que "Lo que prestás" pasó a ser la tarjeta misma, `pendienteTcAutoSum` busca una transferencia tarjeta→tarjeta (que no existe) para sumarle el préstamo — nunca la encuentra, y el aporte se pierde en silencio, sin ningún error. O sea, el paso 2 de arriba (vaciar `pendienteTcAutoSum`) en la práctica ya pasó solo, sin querer: quedó inerte para cualquier gasto nuevo, aunque el código todavía esté ahí (no se borró, ver abajo).

Reemplazada la fórmula entera, propuesta por Nicolas: en vez de sumar una transferencia puntual por título (`"Pendiente TC"`), ahora suma directo los saldos de "Saldo" + "Pendiente" (completo, ya no solo esa transferencia) + la tarjeta + la cuenta pseudo del grupo de EvenGroup vinculado (ej. "Nottinghill", vía `groupName` nuevo en `realBalance`, `customUserConfig.js`) — esa cuenta pseudo ya refleja en tiempo real, por cada gasto/pago sincronizado, cuánto le debés al grupo o el grupo te debe a vos, sin depender de que cierre ningún ciclo de tarjeta ni de ninguna transacción manual. Con esto ya no hace falta la consulta local a `mm_transactions` que traía `pendienteTcSum` (se borró del todo).

**2026-10-31, a pedido de Nicolas (ya confirmado inerte, no tenía sentido esperar):** se borró del todo `pendienteTcAutoSum` y todo lo que dependía de él -- `applyPendienteTcAutoSum`/`updatePendienteTcNote`/`getPendienteTcReviewItems`/`acknowledgePendienteTcReviewItem` (`evenGroupSync.js`), `PendienteTcReviewBanner` (`Shared.jsx`, `DiarioTab.jsx`), el `userEmail` que se pasaba en cascada por `reconcileEvenGroup`/`reconcileLink`/`runFullSync`/`useEvenCapital` solo para esto (ya no hacía falta en ningún lado), y el bloque `pendienteTcAutoSum` de `customUserConfig.js`. La tabla `sl_mm_pendiente_tc_contributions` quedó huérfana en la base -- Nicolas la borra a mano cuando quiera (SQL pasado aparte). El paso 3 (probar un ciclo real completo de "Compensación de lo prestado") sigue pendiente, sin relación con esto.

**Resuelto 2026-12-14:** Nicolas confirmó que ya probó un ciclo real completo y salió bien -- "Compensación de lo prestado" se generó sola, con el monto y destino correctos.

</details>

- [x] ~~Escrituras siempre optimistas + blindar la sincronización contra carreras~~
<details><summary>Ver detalle</summary>

Encontrado el 2026-11-01, charlando sobre el bug (ya resuelto, ver "Marcadores" en el historial de commits) de que `mm_bookmarks` no estaba en la sincronización completa. Dos quejas de Nicolas quedaron sin resolver, relacionadas entre sí:

1. **Los guardados se sienten lentos pese a ser "local-first"**: revisado `offlineSupabase.js` — con señal, CADA escritura (`insert`/`update`/`delete`) espera la ida y vuelta real a Supabase (hasta 1800ms de margen) antes de devolverle el control a la pantalla. El camino instantáneo (escribir en Dexie y seguir de una, sin esperar nada) hoy solo existe para cuando NO hay señal. O sea, local-first solo se *siente* así estando offline.
2. **Riesgo de que una sincronización pise un guardado en curso**: si en algún momento se agrega un sync silencioso al volver a la pestaña/app (ver pendiente aparte, no decidido todavía), se vuelve más probable que un guardado reciente y una sincronización en segundo plano se crucen en el tiempo. `pullEvenCapitalIntoLocal` reemplaza TODA la tabla local (`delete` + `bulkPut`), no hace merge fila por fila — si ese reemplazo corre justo después de que algo se guardó pero antes de que el fetch de "traer todo fresco" lo haya podido ver, ese guardado desaparece de la pantalla un instante (no se pierde de verdad, el próximo sync lo vuelve a traer, pero es un parpadeo confuso y real).

Plan acordado con Nicolas (sin empezar, pendiente de dar el visto bueno final para implementar):

1. **Escritura siempre optimista** (`offlineSupabase.js`): que `_execute()` ya no espere nunca la red — con señal o sin ella, escribe en Dexie + encola, y le devuelve el control a la pantalla de inmediato. La subida real a Supabase pasa a ser 100% en segundo plano, vía la misma cola (`writeQueue.js`) que hoy solo se usa offline.
2. **Doble chequeo de cola en `runFullSync`** (`syncEngine.js`): hoy ya chequea que la cola esté vacía ANTES de ir a buscar datos frescos del servidor, pero queda abierta la ventana mientras ese fetch está en curso. Agregar un segundo chequeo justo antes de ejecutar el `delete`+`bulkPut` que reemplaza lo local — si algo se encoló mientras tanto, abortar el reemplazo y reintentarlo en el próximo ciclo, en vez de pisar un guardado reciente.
3. **Chequeo de "ya existe" de Marcadores, local en vez de contra el servidor**: ahora que `mm_bookmarks` sí sincroniza bien entre dispositivos, hacer esa validación de duplicado contra la copia local (Dexie) antes de guardar, no contra la respuesta de Supabase — mismo aviso instantáneo que hoy, pero sin depender de la red. El índice único del servidor (`mm_bookmarks_unique`) queda como red de seguridad silenciosa para el caso raro de que 2 dispositivos creen el mismo marcador casi al mismo tiempo.
4. **Cartel de reintentar/descartar para fallos permanentes de la cola**: hoy `writeQueue.js` (`drainQueue`) traga cualquier error con solo un `console.error` — queda "pendiente" reintentándose en silencio para siempre, sin avisar nunca al usuario. Si se generaliza la cola a TODA escritura (punto 1), un rechazo real y permanente (no de red) del servidor se perdería de la misma forma — justo el tipo de error que hoy SÍ se nota al toque porque la pantalla espera la respuesta. Agregar un aviso visible ("N cambios no se pudieron guardar") con dos acciones por ítem: **Reintentar** (por si la causa ya se resolvió) o **Descartar** (abandonar ese cambio puntual). Mostrar también el mensaje de error real como texto chico, para cubrir cualquier caso no previsto. Ejemplo concreto de un fallo permanente real (donde reintentar nunca serviría): 2 dispositivos crean el mismo marcador casi a la vez, el primero en sincronizar gana, el segundo choca contra el índice único para siempre — ahí la resolución correcta es Descartar (el marcador que se quería ya existe, no hay nada que "arreglar").

**Decidido NO construir**: resolución de conflictos estilo "git merge" (elegir cuál de 2 ediciones simultáneas del MISMO registro, desde 2 dispositivos, se queda) — es data personal de un solo usuario, no edición colaborativa, así que no hay un "combinar los dos cambios" sensato (ej. ¿$50 o $45?). Si un registro se edita en 2 dispositivos antes de que ninguno sincronice con el otro, gana el que sincroniza último (comportamiento ya implícito hoy, no empeora con este plan). Caso hermano, también aceptado sin resolver: si un registro se BORRA en un dispositivo mientras en otro (offline) se está editando, esa edición desaparece en silencio al sincronizar (un `update` sobre 0 filas no es un error para Supabase) — rarísimo, no amerita UI de conflicto.

**Ya descartado como riesgo real** (confirmado revisando el código, no hace falta ningún flujo de "esto cambió, corregilo"): el caso de "un gasto no se puede guardar porque se borró su categoría/cuenta" no puede pasar en Evenly — absolutamente todo acá se borra con soft-delete (`deleted:true`), nunca con un `DELETE` real, así que la fila referenciada nunca desaparece de verdad. Los únicos 2 lugares con borrado real (`mm_bookmarks`, `invites`) son tablas hoja que nada más referencia, así que tampoco pueden romper una escritura ajena.

Aparte, sin decidir todavía: la idea de disparar un sync silencioso (sin el cartel de "Sincronizando") cada vez que se vuelve a la pestaña/app — hoy esto solo refresca invitaciones de EvenGroup (`EvenlyApp.jsx`, `visibilitychange`/`focus`), nunca el resto de EvenCapital. Resolvería que lo creado en otro dispositivo tarde en verse sin tener que refrescar la página entera, pero es una mejora aparte de este plan, no un requisito para él.

**2026-12-13:** diagnóstico completo de sincronización/performance (comparando con la otra app de Nicolas, Journest) confirmó que esto sigue pendiente, a propósito separado de los 3 arreglos "gratis" (sin contras) que sí se hicieron esa sesión: caché de sesión instantáneo al arrancar, wrapper único de timeout+cancelación, y pull incremental de EvenCapital por `updated_at` (ver historial de commits). Este ítem y "Realtime de Supabase" (ver entrada nueva abajo) quedaron explícitamente como las 2 decisiones con contras reales, todavía sin aprobar. De paso, el pull incremental nuevo angosta un poco la ventana del punto 2 de este plan: el `delete`+`bulkPut` que reemplaza la tabla entera ya NO corre en cada sync, solo en el pull completo (primera vez en el dispositivo, o el resync de respaldo cada 24h) — un pull incremental normal solo hace `bulkPut` de lo que cambió, sin borrar nada antes, así que no tiene ese problema de carrera para empezar.

**2026-12-13, implementado (código completo, falta probar en carne propia):** los 4 puntos del plan, tal cual -- `offlineSupabase.js` ya no tiene camino "online" (se borró `_executeOnline`, `getIsOnline`/`withTimeout` dejaron de hacer falta ahí); `pullEvenCapitalIntoLocal` (`syncEngine.js`) repite el chequeo de cola justo antes de tocar Dexie; `mm_bookmarks_unique` (consultada a Nicolas: `user_id, type, account_id, to_account_id, category_id, currency, amount, exchange_rate, title, memo`, con COALESCE a un centinela en las opcionales) se replicó exacto en `bookmarkDuplicateKey` (`bookmarksData.js`), chequeada contra Dexie (TODOS los marcadores, incluidos los borrados blandos -- el índice real no tiene WHERE); `writeQueue.js` clasifica un fallo como permanente (tiene `.code`, forma de SQLSTATE) o transitorio, y un cartel nuevo (`FailedWritesBanner.jsx`) muestra los permanentes con Reintentar/Descartar.

Encontrado en el camino, no estaba en los 4 puntos originales pero era necesario para que el plan cumpliera lo que promete: con escrituras SIEMPRE encoladas (antes, online, viajaban solas), algo tiene que empujar la cola sola para que no dependa de que cada pantalla llame a `reload()` después de guardar (la mayoría ya lo hacía, pero confiar en eso a ciegas era frágil) -- `enqueue()` ahora dispara un drenado propio (debounce de 300ms, con guard para que nunca corran 2 drenados a la vez) cada vez que algo se encola, además del que ya disparaba `runFullSync`.

Con tests (`writeQueue.test.js`, `bookmarksData.test.js`): clasificación de error permanente/transitorio, agrupado de fallos por `compactQueue`, y la clave de duplicado de marcadores (incluidos los casos de borde con NULL/centinela). Lo que NO tiene test automático, por ser timing/red real: que el drenado se dispare solo y suba de verdad, y el comportamiento de "gana el que sincroniza último" en una carrera real entre 2 dispositivos -- eso se verifica a mano.

**Resuelto 2026-12-14:** probado en carne propia (guardado instantáneo, cartel de Reintentar/Descartar, marcador duplicado) y pasado por el `/code-review max` de la sesión (ver ese ítem en esta misma lista) -- los bugs reales que encontró ahí ya están arreglados y confirmados.

</details>

- [ ] **Sincronización en tiempo real con Supabase Realtime**
<details open><summary>Ver detalle</summary>

Agregado 2026-12-13, durante el mismo diagnóstico de sincronización/performance de arriba (comparando con Journest, que sí lo usa). Hoy Evenly solo sincroniza "por pull": al abrir/reconectar la app (`runFullSync`, ver `syncEngine.js`) o al volver de segundo plano para las invitaciones de EvenGroup — nunca hay un canal abierto que avise de un cambio hecho en OTRO dispositivo mientras este ya está abierto en primer plano. Con Supabase Realtime (triggers de `broadcast` en Postgres + una conexión activa del lado del cliente), un cambio en un dispositivo podría reflejarse en el otro casi al instante, sin esperar a que se abra/reconecte la app.

El costo real, por lo que se evaluó ese día: hay que manejar la conexión a propósito (abrirla solo con la app en primer plano, reconectar con backoff si se corta, cerrarla al pasar a segundo plano) para no dejar un socket abierto sin necesidad ni gastar batería/datos de más, y sigue haciendo falta igual una red de seguridad por pull cada tanto (el pull incremental de arriba ya cumple ese rol) por si el canal de Realtime se pierde en silencio. Es la pieza que falta para que EvenGroup/Money Manager se sientan "en vivo" entre los 2 dispositivos de Nicolas y Paulina, pero es trabajo nuevo de verdad (no un ajuste), así que queda como decisión aparte — sin plan todavía, a la espera de que Nicolas la priorice.

**2026-12-13, antes de implementar — diagnóstico más fino:** revisando `EvenGroupTab.jsx` apareció que el hueco real es más angosto de lo que parecía al agregar esta entrada — `GroupView` ya tenía (de antes) un refresco atado a `visibilitychange`/`focus`, así que cambiar de app y volver, o apagar/prender pantalla, ya refresca el grupo abierto solo. El único caso que de verdad no se entera es estar mirando la pantalla SIN ninguna interrupción justo cuando el otro guarda algo desde el suyo.

**2026-12-13, implementado (código completo, falta correr el SQL + probar con 2 dispositivos):** se eligió broadcast desde trigger de Postgres (no `postgres_changes`, que Supabase viene recomendando dejar de usar para casos nuevos) — mismo patrón que usa Journest. Trigger nuevo en `expenses`/`payments` (`broadcast_group_changes`, pendiente de correr a mano en el SQL Editor) que avisa por un canal `group:<id>`, con una política de autorización en `realtime.messages` que solo deja escuchar ese canal a quien sea miembro de ese grupo. Del lado del cliente, `GroupView` (`EvenGroupTab.jsx`) se suscribe a ese canal solo mientras el grupo está abierto Y la app en primer plano (se desuscribe al pasar a segundo plano o salir del grupo, se vuelve a suscribir solo al volver) — cualquier evento recibido se trata como señal para volver a pedir el grupo entero (`onRefresh`/`reloadGroup`, ya existente), no se parchea fila por fila. Si el canal se cae o se pierde un evento, el refresco de `visibilitychange`/`focus` de siempre sigue cubriendo, así que en el peor caso nunca se rompe nada, como mucho se ve el cambio un poco más tarde.

**2026-12-13, confirmado funcionando (probado con 2 dispositivos) — pero solo la mitad de EvenGroup.** La mitad de Money Manager sigue pendiente: sus propias tablas (`mm_transactions`, `mm_accounts`, etc.) todavía no tienen ningún canal — un dato cargado en Money Manager en un dispositivo no se ve en el otro hasta refrescar la página entera o que algo más dispare un sync. Confirmado en vivo probando "Escrituras siempre optimistas" (ver esa entrada) el mismo día. Decidido con Nicolas dejarlo para después, con el mismo patrón (broadcast por trigger) que ya se usó acá.

</details>

- [x] ~~Unificar `TransactionForm.jsx` y `PhotoImportWizardScreen.jsx`~~
<details><summary>Ver detalle</summary>

Unificar `TransactionForm.jsx` y el paso del asistente de fotos (`PhotoImportWizardScreen.jsx`) en un solo componente visual de "campos de transacción" (Tipo/Fecha/Importe/Cuenta/Categoría/Descripción/Nota), que cada uno envuelva con su propia lógica de guardado — en vez de 2 implementaciones separadas que pueden divergir sin que nadie se dé cuenta. Encontrado al redistribuir `PhotoImportWizardScreen.jsx` (2026-10-28): aparecieron 3 divergencias que nadie notó hasta probarlo (título del picker de Categoría, diseño del importe, orden de los campos) — señal de que mantenerlas a mano sincronizadas no escala. Alcance acotado: de las 18 pantallas de la lista de arriba, estas 2 son las ÚNICAS que comparten este set de campos (EvenGroup es, a propósito, un formulario distinto). Queda afuera del componente compartido el caso de tasa de cambio (`needsRate`, exclusivo de transacciones sincronizadas con EvenGroup en otra moneda) — el asistente nunca lo necesita (cuenta/moneda fijas para todo el lote). Decidido con Nicolas: primero terminar el rediseño pantalla por pantalla (arreglando divergencias puntuales a mano mientras tanto), esto se aborda aparte.

**Resuelto 2026-12-14, con un alcance más chico que el planteado originalmente:** al revisar el código de cerca, 6 de los 7 campos (Tipo, Fecha, Categoría, Descripción, Nota) ya usaban exactamente el mismo componente de `Shared.jsx` en los 2 archivos (`SegmentedControl`/`DateRow`/`PickerField`/`TextRow`), solo con valores de props distintos (lo normal y correcto) -- ahí no había código duplicado real que unificar. El único lugar con una copia pegada de verdad era el bloque de **Importe + chip de moneda** (el diseño "hero", número grande + moneda al lado) -- exactamente donde habían aparecido 2 de las 3 divergencias históricas. Se extrajo ESE bloque solo a `AmountHeroField` (`Shared.jsx`), con la moneda como selector tocable (`onChangeCurrency`, usado por `TransactionForm`) o como símbolo fijo informativo (sin esa prop, usado por el asistente). Cuenta, "A" (transferencia), `CurrencyConversionField`/tasa de cambio y "Transacción futura" quedan igual que antes, exclusivos de `TransactionForm` -- nunca se intentó forzarlos a compartir. De paso se encontraron y corrigieron varios restos de voseo en `TransactionForm.jsx` que el pase de "voseo a tú" de la misma sesión se había saltado (texto JSX suelto entre etiquetas, sin comillas alrededor -- mismo punto ciego que ya había aparecido antes en esa misma tarea). Sin test automático (es UI, no lógica) -- 62 tests existentes sin cambios, build limpio.

</details>

- [x] ~~Cambiar el registro de toda la app de voseo a tú~~
<details><summary>Ver detalle</summary>

Hoy toda la UI/chat usa voseo ("Elegí", "Guardá", "Creá", "podés", "vos"). Nicolas pidió pasar a un registro más neutro/formal (tú) — no somos argentinos. Encontrado al revisar los tooltips de `EvenGroupCapitalLink`, 2026-10-29. No es un find-and-replace mecánico: el voseo no se convierte con un simple reemplazo de texto (verbos irregulares: "tenés"→"tienes", "podés"→"puedes", "sos"→"eres", cada uno hay que tocarlo a mano sin romper la gramática). Un conteo rápido con un regex parcial ya dio 22 archivos / 67 coincidencias, sin contar formas irregulares no cubiertas por ese regex — el número real es más alto. Se trata como su propio pase dedicado, no se mezcla con el rediseño de formularios en curso. Sin empezar todavía, a la espera de que Nicolas decida cuándo priorizarlo.

**Resuelto 2026-12-14:** barrido completo sobre 16 archivos (bastante más que la estimación original de 22, pero varios de esos 22 resultaron ser solo comentarios de código, que quedan afuera de este pase a propósito -- no son texto de cara al usuario). Varias rondas de búsqueda: un regex por lista de palabras se quedó corto (se encontró texto JSX suelto entre etiquetas, ej. `<EmptyState title="...">Tocá...</EmptyState>`, que no está envuelto en comillas y ese regex no detectaba), así que se repitió con un patrón más amplio (cualquier palabra que termine en á/é/í con tilde, marca gramatical confiable del voseo) hasta confirmar cero coincidencias reales restantes en todo `src/`. Build y los 62 tests existentes sin cambios (es texto, no lógica, no había nada que testear automático acá).

</details>

- [ ] **Feedback visual de "presionado" en botones/elementos clickeables**
<details open><summary>Ver detalle</summary>

Agregar feedback visual de "presionado" a todos los botones/elementos clickeables de la app — hoy casi ninguno lo tiene. Causa: `-webkit-tap-highlight-color: transparent` (`src/lib/styles.js`) apaga el flash nativo en TODO (`*`), y nunca se construyó un reemplazo propio salvo un caso puntual. Encontrado y resuelto puntualmente 2026-10-24 para las teclas de `CalculatorAmountInput`/`CurrencyConversionField` (`CalculatorKeyButton` en `src/components/Shared.jsx`), como parte del rediseño de `TransactionForm.jsx` — ahí también se confirmó que un intento anterior con CSS `:active` (`.calc-key:active`) no servía: no es confiable en Safari/iOS con un toque real, solo con mouse, hay que manejar el estado por JS (`onPointerDown`/`Up`/`Leave`/`Cancel`). Falta hacer lo mismo para el resto de botones de la app (Guardar/Cancelar, filas de `PickerField`, tiles de las hojas, tabs, etc.) — tarea aparte, no mezclar con el rediseño de cada formulario puntual.

</details>

- [ ] **Paleta de color distinta para Split Ledger y Money Manager**
<details open><summary>Ver detalle</summary>

Paleta de color diferente para Split Ledger y para Money Manager — hoy comparten la misma paleta cálida en toda la app. Agregado 2026-10-06, sin diseñar todavía (qué tan distinta, si es solo acento o toda la paleta).

</details>

- [ ] **Revisión completa de paddings/margins (múltiplos de 4)**
<details open><summary>Ver detalle</summary>

Revisión completa del diseño, los valores usados en los paddings y la UI en general. Los paddings y margins deberían ser múltiplos de 4. Agregado 2026-10-09.

</details>

_(Orden de esta lista de pendientes activos acordado con Nicolas 2026-10-30 — es el orden en que los vamos a ir haciendo.)_

- [x] ~~Footer 1/3-2/3 en todos los formularios~~
<details><summary>Ver detalle</summary>

~~Footer de Cancelar/Guardar (y similares): cambiar de 50/50 (los dos con `flex:1`) a una proporción 1/3 (Cancelar) - 2/3 (acción principal) — le da más peso visual al botón que de verdad importa, sin perder el de cancelar. Encontrado explorando direcciones de rediseño visual con claude.ai (ver sesión 2026-10-22), le gustó a Nicolas de una de las propuestas. Aplica a TODOS los footers de la app, no solo a uno.~~ Resuelto 2026-10-30, como efecto colateral de terminar "Rediseño de formularios" (todos esos pasaron a `FormFooter`, ya 1/3-2/3 de por sí) — quedaba un solo lugar suelto, el modal "Comparar con" de `EstadisticasTab.jsx` (no usa `FormFooter`/`Footer` porque vive dentro de un `Modal` centrado, no de una pantalla con `styles.screen` — ahí el ratio se aplicó a mano, mismo `flex:1`/`flex:2`). Los otros 2 lugares con `flex:1, marginTop:0` que parecían sospechosos (`PhotoImportWizardScreen.jsx` "Listo", `Shared.jsx` "Usar este" del picker de ícono personalizado) son botones únicos, no pares Cancelar/Confirmar — no les aplica este ratio.

También se revisaron (a pedido de Nicolas, que notó que la búsqueda inicial podía estar incompleta) los pares `btnGhostSmall`/`btnDangerSmall` de `ConfirmInline` (componente compartido, usado en 7 archivos para confirmar borrados) y los 2 modales de confirmación hechos a mano con el mismo estilo (`PhotoImportWizardScreen.jsx` "¿Salir del asistente?", `EvenGroupTab.jsx` "¿Borrar grupo?") — decidido con Nicolas 2026-10-30: esos quedan 50/50 a propósito, no se les aplica el ratio. Es una confirmación chica de una acción DESTRUCTIVA, no un formulario — no se le quiere dar más peso visual a "Eliminar"/"Salir" sobre "Cancelar".

</details>

- [x] ~~Rediseño de formularios~~
<details><summary>Ver detalle</summary>

~~Fila label-izquierda/valor-derecha sin caja, hojas que suben desde abajo, `FormFooter` 1/3-2/3, etc. — ver mockup de claude.ai, sesión 2026-10-22 en adelante.~~ Arrancado 2026-10-24, resuelto 2026-10-30 (se fue haciendo de a uno, cada uno como su propio commit `REDESIGN -- ...`):

  - Gasto: [x] `TransactionForm.jsx` — [x] `PhotoImportEntryScreen.jsx` — [x] `PhotoImportWizardScreen.jsx` — [x] `ExpenseForm`/`NewExpense` (EvenGroup) — [x] `SettleUp` (EvenGroup)
  - Cuentas/Categorías: [x] `AccountDetailScreen.jsx` — [x] `ManageCategories` — [x] `CuentasTab.jsx` — [x] `CurrencySettingsScreen.jsx`
    - ~~`ManageCategories` (`TransactionForm.jsx`) quedó parcial 2026-10-29: el sub-formulario "Nueva categoría" ya pasa a la fila sin caja (ícono a la izquierda + nombre, mismo estilo que "Nombre" en `AccountDetailScreen.jsx`) + `FormFooter`. Queda pendiente, a propósito, la lista principal (`SortableCategoryManageRow`, filas arrastrables boxeadas `shareRow`) — mismo patrón de lista que usan las cuentas en `CuentasTab.jsx`, así que se resuelve una sola vez cuando le toque el turno a esa pantalla: dentro de cada card, el ícono+nombre debería pasar al mismo diseño que "Nueva categoría" (input sin borde, solo línea inferior, ícono a la izquierda).~~ Resuelto 2026-10-29, junto con `CuentasTab.jsx`: `SortableCategoryManageRow` pasó al mismo diseño (ícono `small` + input sin caja), con un ajuste encontrado probando en vivo — sin ningún borde se confundía con las filas de solo-lectura de otras listas (cuentas/grupos), así que el ícono quedó con borde y sin relleno, y el nombre con línea inferior, para que se note que son editables. `ManageAccounts` (Editar/Nuevo grupo de cuentas, mismo archivo) también pasó a la fila sin caja + `FormFooter`.
  - Grupos (EvenGroup): [x] `GroupForm` — [x] `InviteScreen` — [x] `EvenGroupCapitalLink`
  - Modales/secciones sueltas (agregado 2026-10-29, a raíz de revisar `EvenGroupCapitalLink`): [x] `Comparar con` (modal, Estadísticas) — [x] `Elegir ícono` (modal, categorías de EvenGroup dentro de `GroupForm`) — [x] `Categorías de gasto` (EvenGroup — lista embebida en `GroupForm`, mismo patrón boxeado que `ManageCategories`/Money Manager)
  - Filtros/Ajustes: [x] `FiltersPanel.jsx` — [x] `PeriodSettingsScreen.jsx`
  - Cuenta de usuario: [x] `ProfileScreen` — [x] `ChangePasswordScreen` — [ ] ~~`AuthScreen`~~ — [ ] ~~`RecoverPasswordScreen`~~ (decidido con Nicolas 2026-10-30: quedan afuera a propósito — son una tarjeta de login centrada, sin `TopBar`/`styles.screen`, contexto distinto al resto de los formularios navegados; no se les aplica el lenguaje de filas sin caja)

  De paso ya quedaron armados varios componentes/helpers compartidos reusables para el resto de la lista: `PickerField` (modos `rowLabel`/`compact`/`listStyle`), `DateRow`, `TextRow`, `FormFooter`, `PhotoLightbox`, `Hint`, `useTouched()`.

  **`EvenGroupSettings` (`ConfigScreen.jsx`, sección EvenGroup de Config) se había quedado afuera de esta lista por completo** — ni hecha ni excluida a propósito, se pasó por alto al armarla. Encontrado por Nicolas 2026-10-31 al notar que "Nombre visible" y "Grupo por defecto" seguían con el diseño viejo (`<Field><input style={styles.input}>` y un `<select>` nativo) mientras el toggle "EvenGroup" de la misma pantalla ya se veía nuevo (por ser un componente compartido, se actualizó solo). Resuelto el mismo día: "Nombre visible" pasó a fila sin caja (mismo patrón que "Nombre del grupo" en `GroupForm`), "Grupo por defecto" pasó de `<select>` a `PickerField`. De paso se revisó el resto de la app por si quedaba algún otro `styles.input` boxeado sin convertir — los demás que aparecen son casos ya decididos aparte, no gaps: `AuthScreen`/`RecoverPasswordScreen` (excluidos arriba), la barra de búsqueda de `SearchScreen.jsx` (no es un campo de formulario con label), los inputs de agregar/editar integrante en `GroupForm` (fila de lista editable, mismo criterio que las categorías) y el campo de "escribí Confirmar" del modal de borrar grupo (confirmación destructiva, mismo criterio que los `ConfirmInline`/modales que se decidió dejar sin tocar).

</details>

- [x] ~~Scroll automático al contenido recién revelado~~
<details><summary>Ver detalle</summary>

~~Scroll al contenido recién revelado: tocar algo que agrega campos nuevos más abajo (Nota, "Dividido en", "Hacer recurrente", "Opciones avanzadas", "Categorías de gasto", cambiar "¿Quién pagó?"/modo de reparto) con la vista ya baja los dejaba fuera de pantalla sin ningún indicio de que pasó algo. Encontrado probando `ExpenseForm` (EvenGroup) en vivo, 2026-10-28.~~ Resuelto: nuevo hook `useScrollIntoViewOnChange(ref, value)` (`helpers.jsx`) — hace scroll hasta el elemento recién revelado cuando `value` cambia a algo "abierto" (truthy y distinto de antes); no dispara al cerrar ni al montar ya abierto. Usa `scroll-margin-bottom` (no solo `scrollIntoView` liso) porque el navegador no sabe que el Footer fijo de abajo tapa una franja — sin eso, "nearest" podía dar por visible algo que en realidad quedaba atrás del footer. Aplicado en `ExpenseForm` (Nota, Dividido en, cambio de modo de pago/reparto), `TransactionForm.jsx` (Hacer recurrente), `EvenGroupCapitalLink` (Opciones avanzadas) y `GroupForm` (Categorías de gasto). El caso de `PhotoImportEntryScreen.jsx` ("Leyendo la foto X%") se resolvió distinto, a propósito: en vez de scrollear hasta un mensaje metido en el formulario, ese progreso ahora se muestra en el banner fijo de arriba (`showInfo`) — siempre visible sin importar el scroll, no hace falta ningún cálculo. De paso, el banner de error pasó de oscuro a rojo (`#B0473A`, el mismo rojo que ya usa el resto de la app) para distinguirse de "info", que se queda en el oscuro de siempre (se probó azul para "info" primero, pero no quedaba bien con otros banners informativos ya existentes, ej. el de sincronización).

</details>

- [x] ~~Scroll innecesario en pantallas que ya caben completas~~
<details><summary>Ver detalle</summary>

~~Revisar scroll innecesario en pantallas que caben completamente. Agregado 2026-10-10.~~ Resuelto 2026-10-20. Causa raíz: `styles.screen` (`src/lib/styles.js`) ya reservaba espacio fijo abajo para que el `Footer`/la barra de tabs no taparan el contenido, pero la mayoría de pantallas con un `.form` lo volvían a agregar a mano encima, duplicándolo. Reauditadas las 40 pantallas que usan `styles.screen` (no solo grep literal, con un script que agrupa por función y detecta si cada una tiene `Footer`, barra de tabs (`showTabBar` en `SplitLedger.jsx`) o el botón flotante "+" (`fab`) real, para saber cuánto espacio necesita de verdad cada una):
  - 25 pantallas tenían el padding duplicado — arreglo mecánico, se las dejó con un solo padding.
  - 8 pantallas (de navegación, sin Footer/barra de tabs/FAB) no necesitaban nada reservado — quedaron en `paddingBottom: 0`.
  - El número fijo ("100") se reemplazó por un cálculo real a partir de las medidas de la barra de tabs: `calc(63px + env(safe-area-inset-bottom))` (ver comentario en `styles.js`).
  - 4 pantallas con el botón flotante "+" (Transacciones, extracto de cuenta, Split Ledger "Tus grupos" y dentro de un grupo) necesitan más espacio que la barra de tabs sola (el FAB flota por encima de ella) — nuevo `styles.screenWithFab` (`calc(146px + env(safe-area-inset-bottom))`), reusando los mismos números de posición que ya usa el propio FAB.
  - De paso, Cuentas (raíz) pasó a tener el header de Capital/A deber/Balance sticky (mismo patrón que Transacciones), y se encontró y corrigió un bug real en `ConfirmInline` (`src/components/Shared.jsx`): el atenuado de `confirmDisabled` solo se aplicaba con `danger={false}`, así que los botones de "Eliminar" nunca se veían atenuados aunque ya estuvieran bien deshabilitados.
  - Aparte (no es scroll, encontrado en el camino): "Importar gastos" (`PhotoImportEntryScreen.jsx`) dejaba elegir una cuenta del grupo de Split Ledger como destino — corregido con el mismo filtro (`system_key !== "split_ledger"`) que ya usan todos los demás selectores de cuenta de la app.

</details>

- [x] ~~Bug: "Vincular un usuario" en GroupForm no veía miembros recién agregados~~
<details><summary>Ver detalle</summary>

~~Bug en `GroupForm` (EvenGroup, "Editar grupo"): "Vincular un usuario a un miembro ya creado" arma su lista a partir de `group.members` (la prop ya persistida), no del estado local del formulario — si agregabas una persona nueva y tocabas "Vincular..." sin guardar antes, esa persona no existía todavía del lado de la base y no aparecía para elegir. Encontrado por Nicolas probando en vivo, 2026-10-29.~~ Resuelto 2026-10-29: `onSave` (pasado a `GroupForm` desde `EvenGroupTab.jsx`) dejó de decidir la navegación él mismo — ahora solo persiste y devuelve `true`/`false` (mismo patrón ya usado en `TransactionForm`/`CuentasTab.jsx`), y `GroupForm` decide qué hacer después: `handleSave` (botón "Guardar" de siempre) vuelve a la pantalla del grupo; nuevo `handleSaveAndInvite` guarda lo pendiente (si hay) y sigue derecho a Invitar, sin pantallas intermedias. El botón cambia de texto a "Guardar cambios y vincular un usuario" (con una nota aclaratoria) cuando hay cambios sin guardar, y queda deshabilitado si esos cambios son inválidos (mismas reglas que "Guardar") — si no hay nada pendiente, va directo a Invitar sin guardar nada.

</details>

## B. Mejoras a futuro (sin compromiso de construirlas: ideas, no backlog)

- [ ] **Permitir transacciones con importe 0 (notas/recordatorios)**
<details open><summary>Ver detalle</summary>

Permitir transacciones con importe 0, para usarlas como nota/recordatorio de algo que falta cargar (ej. "falta anotar el gasto de X") sin que sea un movimiento de dinero real. Nicolas lo usaba así en la app anterior, a principio de mes, para marcar pendientes. Duda sin resolver: ensucia los listados/conteo de transacciones si se modela como una transacción de verdad — capaz lo correcto es una funcionalidad de notas/recordatorios separada, no relajar la validación de monto. Sin urgencia, revisar si se repite el caso de uso.

</details>

- [ ] **Modelar intereses de tarjetas de crédito**
<details open><summary>Ver detalle</summary>

Intereses en tarjetas de crédito: modelar de alguna forma el interés que cobra una tarjeta sobre el saldo no pagado (hoy el sistema de pago automático/catch-up no contempla intereses, solo el monto adeudado).

</details>

- [ ] **Fotos adjuntas a transacciones**
<details open><summary>Ver detalle</summary>

Fotos adjuntas a transacciones. Sacado del backlog activo 2026-09-30 — sin señal de uso real, pero barato de agregar después.

</details>

- [ ] **Hacer que `reconcileEvenGroup` sea incremental (por `updated_at`), no diff completo**
<details open><summary>Ver detalle</summary>

Agregado 2026-12-13, charlando sobre el costo real de Realtime en EvenGroup (ver `BITACORA.md`). `reconcileEvenGroup` (`evenGroupSync.js`) recalcula TODO el historial de gastos/pagos del grupo cada vez que corre — por diseño, documentado en el propio código: EvenGroup no tiene `updated_at` en `expenses`/`payments` y algunos borrados son físicos, así que hoy la única forma confiable de detectar qué cambió es recalcular todo y comparar. Esto no es un problema de escala de USUARIOS (cada reconciliación es acotada al tamaño de UN grupo, nunca a toda la plataforma) — es un problema de escala de HISTORIAL: si algún grupo puntual acumula años de gastos, cada reconciliación (la dispare Realtime, una mutación propia, o el sync normal) se vuelve más pesada con el tiempo. Hoy ningún grupo de Nicolas/Paulina está cerca de ese tamaño, así que no es urgente. El arreglo, si hace falta en algún momento, sería el mismo patrón que ya se usó para EvenCapital (ver pull incremental de `syncEngine.js`, misma fecha): agregar `updated_at` a `expenses`/`payments` + un cursor, y resolver el mismo problema de borrados físicos que esa vez se resolvió pasando esas 2 tablas a borrado blando.

</details>

- [ ] **Subcategorías (jerarquía padre/hijo)**
<details open><summary>Ver detalle</summary>

Subcategorías (jerarquía padre/hijo en Categorías). Sacado del backlog activo 2026-09-30 por no ser útil hoy.

</details>

- [ ] **Campo "Comisión" (fee) en transferencias**
<details open><summary>Ver detalle</summary>

Campo "Comisión" (fee) en transferencias: existe en la base (`mm_transactions.fee_amount`) pero no está expuesto en el formulario. Sacado del backlog activo 2026-10-01 — dudas sin resolver sobre si afecta el saldo origen o destino, y si siempre es en la misma moneda que el monto transferido. Alternativa más simple que ya cubre el caso real: cargar la comisión como un gasto aparte (categorizado) en vez de un campo dentro de la transferencia — así sí aparece en Estadísticas por categoría. Queda como idea, estudiar primero qué tan útil sería de verdad antes de retomarla.

</details>

- [ ] **Perfiles de moneda (más allá de multi-moneda por cuenta)**
<details open><summary>Ver detalle</summary>

Perfiles de moneda: ir más allá de multi-moneda por cuenta (ver D y `MULTI_CURRENCY_PLAN.md`) y poder cambiar de "perfil" (ej. perfil EUR / perfil COP) como si fueran 2 vistas separadas de la misma cuenta, relacionadas entre sí, sin que la UI se complique demasiado. Sin diseñar todavía, es la idea más grande detrás de multi-moneda. Separado 2026-10-05 de la versión acotada (D) para no bloquear el destrabe de Split Ledger con una decisión de este tamaño.

</details>

- [ ] **Split Ledger offline en grupos sin otros miembros vinculados**
<details open><summary>Ver detalle</summary>

Permitir usar Split Ledger offline en un grupo que no tenga otros miembros vinculados a un usuario real ni invitaciones pendientes (ej. un grupo para gastos propios) — en ese caso no hay riesgo de que otra persona esté escribiendo al mismo tiempo, el mismo argumento que ya justifica que Money Manager sea offline completo (ver A). Implicaría construir para Split Ledger (gastos, pagos, probablemente crear el grupo en sí) la misma arquitectura de cola de escritura + caché local editable que ya existe para Money Manager (`write_queue`/`offlineSupabase`/Dexie), aplicada a sus propias tablas (`expenses`, `payments`, `groups`). Agregado 2026-10-17: Nicolas decidió dejarlo para después — no es un caso de uso común (la mayoría de los grupos sí tienen otro miembro vinculado).

</details>

- [ ] **Revertir el patrón de Footer fijo si se migra a nativo**
<details open><summary>Ver detalle</summary>

Si alguna vez se construye una versión nativa (Swift/UIKit/SwiftUI, o React Native) en vez de esta web app: revertir el patrón de `Footer` fijo (`position:"fixed"`) + `paddingBottom:100` reservado a mano en cada pantalla, por un layout nativo normal (header y footer "hug", body con su propio scroll nativo llenando el resto, sin reservar nada a mano). El padding manual de hoy es un compromiso necesario SOLO porque esto corre en un navegador/WebKit (evita el scroll anidado `overflow:auto`, que en iOS Safari se siente con tirones, calcula mal dónde llevar un input tapado por el teclado, y tiene rebote confuso entre scrolls anidados) — en nativo el sistema operativo resuelve todo eso solo, así que el workaround ya no haría falta. Agregado 2026-10-20, a raíz de la revisión de scroll innecesario.

</details>

- [ ] **Notificaciones: instructivo para Android, y sincronizar con el permiso real cuando sea app nativa**
<details open><summary>Ver detalle</summary>

El texto que explica cómo reactivar notificaciones si quedaron bloqueadas (`ConfigScreen.jsx`, toggle "Notificaciones de EvenGroup") hoy solo da el paso a paso de iPhone, a propósito: Nicolas y Paulina son los únicos miembros vinculados a EvenCapital hoy, los dos en iPhone. Si algún día alguien con Android se suma, se puede detectar fácil (`navigator.userAgent`, misma técnica que ya usa `isPushSupported()` para distinguir iOS) y mostrar el instructivo que corresponda.

Relacionado, encontrado el 2026-11-05: si el usuario apaga las notificaciones desde Ajustes del sistema (no desde el toggle de la app), el toggle de Config se queda pegado en "encendido" sin forma de detectarlo. Es una limitación real de las PWA en iOS (no exponen una API como `UNUserNotificationCenter.getNotificationSettings` de las apps nativas, que sí permite consultar en cualquier momento si el permiso sigue activo). Si algún día Evenly pasa a ser una app nativa de verdad (Capacitor o similar), sincronizar el toggle con ese permiso real del sistema en vez de solo con `Notification.permission`/la suscripción guardada.

</details>

- [ ] **Reconciliación con EvenCapital de los DEMÁS miembros, del lado del servidor (pensando en escalar)**
<details open><summary>Ver detalle</summary>

Hoy la reconciliación (`reconcileEvenGroup`/`reconcileLink` en `src/lib/evenGroupSync.js`) corre del lado del cliente, autenticada como el usuario de turno — por diseño de RLS, solo puede leer/escribir las tablas privadas (`mm_transactions`, `sl_mm_links`, etc.) de ESE usuario, nunca las de otro miembro del grupo. Por eso, aunque agregamos `reconcileNow` (2026-11-05, ver `BITACORA.md`) para que reconciliar tu propio EvenCapital corra al toque después de crear/editar/borrar un gasto o pago en EvenGroup, eso solo acelera la reconciliación de QUIEN hizo la acción — el resto de los miembros vinculados (ej. Paulina) siguen esperando a su propia próxima sincronización completa (abrir su app, reconectarse) para ver el cambio reflejado en su Transacciones. Charlado con Nicolas 2026-11-05/06, de acuerdo en no construir esto todavía (ver razones abajo) pero dejarlo documentado para cuando la app crezca.

**Qué haría falta para que todos los miembros vinculados se reconcilien al toque, sin importar quién hizo el cambio:**

Un Database Webhook sobre `expenses`/`payments` (INSERT y UPDATE, incluyendo el soft-delete que es un UPDATE de `deleted`), igual mecanismo que ya usamos para `notify-new-expense`, apuntando a una Edge Function nueva que corra con la service role key (la única forma de escribir en las tablas privadas de CUALQUIER miembro sin pasar por RLS) y reconcilie el vínculo de cada miembro activo del grupo, no solo el de quien disparó el cambio.

**Por qué no es un ajuste chico:**

1. **De dónde sale la lógica.** Toda la reconciliación real vive en `evenGroupSync.js` (`loadLinkContext`, `ensureExpenseChoices`, `computeDesiredTransactions`, `computeLendOffsetDesired`, el diff insert/update/delete contra `mm_transactions`) — unas 300+ líneas con bastantes reglas particulares ya ajustadas a mano varias veces (compensación de lo prestado, elecciones de cuenta por transacción puntual, moneda pendiente de tasa, etc.), pensada para correr en el navegador. Hay que elegir entre:
   - **Duplicarla** en la Edge Function (Deno): rápido de armar, pero cualquier ajuste futuro a una regla de reconciliación (que ha pasado seguido) hay que acordarse de replicarlo en los 2 lugares, si no el comportamiento se desalinea entre lo que ve cada quien.
   - **Compartir la lógica de verdad**: separar el cálculo puro (qué transacciones deberían existir) de las llamadas a Supabase, para que el navegador y la Edge Function importen el mismo código, parametrizando qué cliente de Supabase usar (anon vs. service role). Más refactor ahora, pero sin riesgo de desalineación después. El camino recomendado si algún día se construye esto.

2. **Costo real pensando en crecer.** No es la facturación de la Edge Function en sí (invocaciones baratas con pocos usuarios) — es que la reconciliación de HOY recalcula todo el historial de un vínculo desde que se activó en cada corrida, no procesa incremental solo lo que cambió. Eso es razonable corriendo una vez al abrir la app, pero si se dispara en cada gasto/pago para CADA miembro vinculado de un grupo con mucho historial y muchos usuarios, empieza a pesar de verdad en lecturas/escrituras de la base. Para escalar bien de verdad, además de mover esto al servidor habría que volverlo incremental (procesar solo la fila que cambió, no recalcular todo el set deseado desde cero) — un cambio más profundo al algoritmo, no solo de dónde corre.

**Por qué no construirlo ahora:** con 2 personas, el costo real de este gap es "Paulina ve el cambio cuando reabre su app", no un problema de uso diario. Vale la pena priorizar esto recién si la sincronización casi instantánea entre varias personas se vuelve un pedido recurrente con más usuarios reales, y ahí construirlo bien (lógica compartida + incremental) desde el principio en vez de parchar con duplicación.

</details>

<details><summary><strong>C. Descartados (se evaluaron y se decidió no construirlos)</strong></summary>

- [x] ~~Sub-vistas Calendario/Mensual/Resumen/Descripción en Transacciones~~
<details><summary>Ver detalle</summary>

~~Sub-vistas Calendario/Mensual/Resumen/Descripción en el tab Transacciones (solo queda "Diario").~~ Descartado 2026-09-30.

</details>

- [x] ~~Presupuestos (Budgets) y Tags~~
<details><summary>Ver detalle</summary>

~~Presupuestos (Budgets) y Tags.~~ Descartado 2026-09-30: la data real de Nicolas casi no los usaba.

</details>

- [x] ~~Sub-tabs "Presupuesto" y "Nota" en Estadísticas~~
<details><summary>Ver detalle</summary>

~~Sub-tabs "Presupuesto" y "Nota" en Estadísticas.~~ Descartado 2026-09-30: el caso de uso real lo cubre el Buscador de gastos (E).

</details>

</details>

<details><summary><strong>D. Decisiones diferidas a propósito</strong></summary>

No tocar salvo que Nicolas las traiga de vuelta explícitamente.

- [x] ~~Fase 1 (Cuentas): cambiar moneda principal rompía el historial viejo~~
<details><summary>Ver detalle</summary>

~~Fase 1 (Cuentas): cambiar la moneda principal en Ajustes rompe el historial viejo (`amount_main` no se recalcula).~~ Resuelto 2026-10-06 de raíz para Cuentas: `mm_accounts.currency` pasó de etiqueta a restricción dura — toda transacción queda en la moneda de SU cuenta (pide tasa si se carga en otra), la moneda se bloquea en cuanto la cuenta ya tiene movimientos (si no, reaparecía el mismo bug a nivel de cuenta), transferencias solo entre cuentas de la misma moneda, tarjeta y cuenta de pago tienen que coincidir. Cuentas/extracto de cuenta ya muestran saldos por moneda en vez de blendeados. "Moneda principal" en Ajustes ya es solo la sugerencia por defecto al crear una cuenta nueva. Ver `MULTI_CURRENCY_PLAN.md` para el diseño detallado.

</details>

- [x] ~~Fase 2: pantallas mezclaban cuentas de monedas distintas en un número~~
<details><summary>Ver detalle</summary>

~~Fase 2: Transacciones (resumen día/mes), Estadísticas (torta) y Buscador (renglón de totales) mezclaban cuentas de monedas distintas en un solo número.~~ Resuelto 2026-10-08: selector de moneda (toggle de botones, con desplegable si hay más de 5 en uso) en las 4 pantallas afectadas (suma el drill-down de categoría), con un nuevo componente compartido `CurrencyToggle` y el helper `currenciesInUse`. De paso se resolvió el gap de `aggregateByCategory` (no filtraba por moneda con filtros activos) y un bug no relacionado encontrado al armar esta fase: `isRatePending` comparaba contra la moneda principal global en vez de la de cada cuenta. Ver `MULTI_CURRENCY_PLAN.md` para el detalle.

</details>

- [x] ~~Unificar categorías de Money Manager con las de Split Ledger~~
<details><summary>Ver detalle</summary>

~~Unificar categorías de Money Manager con las de Split Ledger (hoy son sistemas totalmente separados).~~ Resuelto de hecho 2026-10-03, no como "unificación" literal: al construir el vínculo Split↔Money (ver `SPLIT_MONEY_LINK_PLAN.md`), cada gasto compartido terminó con sus DOS categorías visibles por separado cuando corresponde — "Categoría personal" (Money, privada) y "Categoría de {grupo}" (Split, la ve todo el grupo) — en vez de fusionar ambos sistemas en uno. Se deja marcado como resuelto porque responde la pregunta original (si debían unificarse) con un "no, pero conviven mostrándose juntas".

</details>

</details>

<details><summary><strong>E. Funcionales: features que faltan construir</strong></summary>

- [x] ~~Buscador de gastos (texto, fecha, categoría, cuenta)~~
<details><summary>Ver detalle</summary>

~~Buscador de gastos: pantalla de búsqueda por texto/nota, con filtros de fecha, categoría y cuenta. Cubre también el caso de "¿cuántas veces fui a Mercadona?" buscando por nota, sin necesidad de una sub-vista nueva en Estadísticas (ver decisión G-6 más abajo).~~ Resuelto 2026-10-01: ícono de lupa en el header de Transacciones abre `SearchScreen` — busca en título+memo sobre todo el historial (filtros server-side, `searchTransactions` en `moneyManagerData.js`), con autocompletado de notas reutilizado, filtros de importe/fecha/cuenta/categoría (`MultiPickerField`, nuevo componente de selección múltiple), totales + contador de resultados, y una fila propia por transacción (fecha dd/mm/yyyy + categoría a la izquierda, nota/cuenta al centro, monto a la derecha) en vez de reusar el agrupado-por-día de Diario, que no tiene sentido cuando los resultados cruzan meses distintos.

</details>

- [x] ~~Autocompletado de notas al escribir una transacción~~
<details><summary>Ver detalle</summary>

~~Autocompletado de notas al escribir una transacción (ej. escribir "Mer" sugiere "Mercadona", basado en notas anteriores).~~ Resuelto 2026-10-01: `useRecentNoteTitles` trae las últimas 300 notas (deduplicadas, más reciente primero), se filtran por coincidencia y se muestran hasta 5 sugerencias bajo el campo "Nota" de `TransactionForm` — respeta el toggle "Autocompletar notas" que ya existía en Configuración. Solo en Money Manager, no en Split Ledger (ver B).

</details>

- [x] ~~Persistencia de tab/sección al cerrar y reabrir la app~~
<details><summary>Ver detalle</summary>

~~Persistencia de tab al cerrar la app: revisar si al cerrar y reabrir en el celular se conserva la pestaña donde estabas (y, dentro de Configuración, la sub-sección Money Manager / Split Ledger).~~ Resuelto 2026-10-01: `activeTab` (shell raíz) y `section` (`ConfigScreen`) se guardan en `localStorage` — sobreviven a un cierre real de la app, no solo a pasar a segundo plano. Convive con "Pantalla de inicio" (`startup_tab`): si está en "Sin preferencia", gana la última pestaña recordada; si tiene una fija, esa gana siempre. Confirmado funcionando por Nicolas.

</details>

- [x] ~~Nota larga (Descripción) editable en el formulario de transacción~~
<details><summary>Ver detalle</summary>

~~Nota larga (`memo`) editable desde el formulario de transacción, a modo de "Descripción" — hoy `memo` solo se llena vía import masivo.~~ Resuelto 2026-09-30: campo "Descripción" (textarea) agregado bajo "Nota" en `TransactionForm`.

</details>

- [x] ~~Drill-down en Estadísticas: categoría → listado de transacciones~~
<details><summary>Ver detalle</summary>

~~Drill-down en Estadísticas: click en una categoría (torta o lista) debería llevar al listado de sus transacciones. Hoy solo resalta (pie ↔ lista), no navega a nada.~~ Resuelto 2026-09-30: la porción de la torta sigue resaltando, la fila de la lista navega a `CategoryDrillDownScreen` (línea de tiempo por mes + listado filtrado). De paso se agregó también el extracto por cuenta (Diario/Mensual/Anual) en el tab Cuentas, no estaba pedido acá pero es la misma idea aplicada a cuentas.

</details>

</details>

## F. Bugs / cosméticos menores

- [x] ~~Los grupos de Split Ledger no se estaban borrando~~
<details><summary>Ver detalle</summary>

~~Los grupos de Split Ledger no se están borrando.~~ Resuelto
      2026-10-03: reportado 2026-10-02. Causa real: `deleteGroup` sí marca
      `deleted = true`, pero `useGroups().load()` traía TODOS los grupos sin
      filtrar esa columna — confiaba en un supuesto (nunca verificado) de
      que la RLS de `groups` ocultaba los borrados sola. No es así: el grupo
      desaparecía un instante (filtro optimista local) y volvía a aparecer
      en la próxima recarga de la lista (ej. al aceptar una invitación).
      Arreglado agregando `.eq("deleted", false)` a esa consulta en
      `SplitLedger.jsx`.

</details>

- [x] ~~Ícono de arrastrar no debería verse con un solo ítem en la lista~~
<details><summary>Ver detalle</summary>

~~Drag-and-drop de reordenar con un solo ítem no debería mostrar el ícono de arrastrar (categorías, cuentas, grupos, "otras monedas") — no hay con qué reordenar si hay uno solo.~~ Resuelto 2026-10-02: eran 6 listas arrastrables en total (categorías de Money Manager, categorías de grupo en Split Ledger, "tus grupos", grupos de cuentas, cuentas dentro de un grupo, "otras monedas") — todas reciben ahora un `draggable={lista.length > 1}` que, cuando es `false`, oculta el ícono (deja un espacio vacío del mismo ancho para no desalinear la fila) y además pasa `disabled` a `useSortable` para que tampoco funcione el arrastre por teclado.

</details>

- [x] ~~Contorno de foco de ConfirmInline no respeta esquinas achatadas~~
<details><summary>Ver detalle</summary>

~~El contorno de foco naranja del `ConfirmInline` no respeta las esquinas achatadas cuando está pegado a un input arriba (visto en Configuración → Split Ledger → "Nombre visible"). Puramente visual.~~ Resuelto 2026-09-30: los botones ya no llevan anillo de foco, y los inputs pasaron de `outline` a `box-shadow` (ver `DESIGN_NOTES.md`), que sí respeta bordes asimétricos.

</details>

- [ ] **Footer tapado por el teclado en formularios largos (iOS Safari)**
<details open><summary>Ver detalle</summary>

En formularios largos (ej. "Editar grupo" con muchos integrantes), si tocás un campo bien al fondo de la página y aparece el teclado, el `Footer` fijo (Guardar/Cancelar) a veces no sube arriba del teclado — se queda atrás, tapado, hasta que cerrás el teclado o scrolleás. Revisado 2026-10-20: no es un bug de nuestro CSS (comparado línea por línea `GroupForm` contra `ExpenseForm`, mismo `Footer` compartido, sin transform/overflow/wrapper distinto entre los dos) — es un comportamiento conocido de Safari/iOS con `position:fixed` + teclado, que no siempre re-ancla bien cuando la página tuvo que hacer scroll grande para traer el campo a la vista. El arreglo real (escuchar `visualViewport` con JS y reposicionar a mano) agrega complejidad real para un caso límite cosmético — se decidió no construirlo.

</details>

- [x] ~~"Pendiente TC" no se sumaba solo en dos gastos nuevos~~
<details><summary>Ver detalle</summary>

~~"Pendiente TC" (automatización custom de Nicolas, `customUserConfig.js`/`splitLedgerSync.js`): dos gastos nuevos en Split Ledger no se sumaron solos a la transacción manual "Pendiente TC", sin ningún error visible.~~ Resuelto 2026-10-20. Dos bugs reales encontrados en el camino: (1) `applyPendienteTcAutoSum` buscaba la cuenta "Pendiente" por NOMBRE en todas las cuentas del usuario — con una cuenta "Pendiente" distinta por cada grupo de cuentas (4 en total), el `.find()` podía agarrar cualquiera, no la del vínculo real, y la búsqueda de la transacción "Pendiente TC" fallaba en silencio (a propósito, no es un error). Arreglado resolviendo la cuenta de "lo prestado" por gasto (`choice.loan_account_id`), igual que ya hace `computeDesiredTransactions`, nunca por nombre. (2) El cálculo de `paidAmt - shareAmt` (en ese mismo archivo, usado también para el gasto/transferencia normal que se sincroniza a Money Manager) podía ensuciarse con ruido de punto flotante (ej. `15.520000000000001`) aunque las dos entradas ya fueran centavos limpios — se agregó `roundCents()`, una sola vez justo al calcularlo. De paso: el centavo extra de `fairSplit` en un empate (ej. partir algo impar a la mitad) siempre lo ganaba quien apareciera primero en la lista de integrantes — ahora varía según el día del gasto (`seed` en `fairSplit`/`computeShares`, `helpers.jsx`), no es siempre la misma persona.

</details>

<details><summary><strong>G. Simplificaciones MVP vs. la app original (Realbyte Money Manager): ya revisadas con Nicolas</strong></summary>

- [x] ~~Cuentas: tratamiento especial de tarjetas de crédito~~
<details><summary>Ver detalle</summary>

~~Cuentas: sin tratamiento especial de tarjetas de crédito (la original separa "Saldo a pagar" / "Saldo restante"); acá todas las cuentas se muestran igual.~~ Resuelto 2026-09-30: split pasado/actual, cuenta de pago, ciclo de facturación y pago automático con catch-up.

</details>

- [x] ~~Categorías: sin jerarquía padre/subcategoría~~
<details><summary>Ver detalle</summary>

~~Categorías: lista plana, sin jerarquía padre/subcategoría (la original sí soporta subcategorías).~~ Decidido 2026-09-30: no es útil por ahora — pasa a "mejoras a futuro" (sección B).

</details>

- [x] ~~Transacciones: nota larga y foto adjunta~~
<details><summary>Ver detalle</summary>

~~Transacciones: un solo campo "Nota" corto. No se replicó "Descripción" con foto adjunta, ni la nota larga (`memo`) editable desde el formulario.~~ Decidido 2026-09-30: el `memo` como "Descripción" sí es útil — pasa a construir (sección E). La foto adjunta queda aparte, ver G-5.

</details>

- [x] ~~Tab Transacciones: solo sub-vista "Diario"~~
<details><summary>Ver detalle</summary>

~~Tab Transacciones: solo existe la sub-vista "Diario". No se construyeron Calendario/Mensual/Resumen/Descripción.~~ Decidido 2026-09-30: descartado, no es útil — sección C.

</details>

- [x] ~~Sin presupuestos (Budgets) ni Tags~~
<details><summary>Ver detalle</summary>

~~Sin presupuestos (Budgets) ni Tags.~~ Decidido 2026-09-30: descartado — sección C.

</details>

- [x] ~~Sin fotos adjuntas a transacciones~~
<details><summary>Ver detalle</summary>

~~Sin fotos adjuntas a transacciones (la data real solo tenía 1 foto en total).~~ Decidido 2026-09-30: pasa a "mejoras a futuro" (sección B) — la infraestructura ya existe (mismo `PhotoPicker`/`useImageUpload` de Split Ledger), barata de agregar si cambia el uso real, pero sin señal de que haga falta hoy.

</details>

- [x] ~~Estadísticas: solo 2 sub-tabs (sin Presupuesto/Nota)~~
<details><summary>Ver detalle</summary>

~~Estadísticas: solo 2 sub-tabs (Ingreso/Gastos) — la original también tiene "Presupuesto" y "Nota" ahí.~~ Decidido 2026-09-30: descartado — sección C. El caso de uso real ("¿cuántas veces fui a X?") lo cubre el Buscador de gastos (E), no hace falta una sub-vista de Estadísticas para eso.

</details>

</details>
