# CLAUDE.md — Panel interno MG Group (mi-dashboard)

Este archivo es el "prompt madre" del proyecto: lo lee Claude automáticamente al
empezar. Resume qué es, cómo está montado y qué NO hay que romper. Está escrito
para que cualquier Claude (extensión de VS Code o sesión nueva) pueda continuar
sin contexto previo.

## Qué es
Panel de gestión interno de MG Group (negocio de readaptación física /
entrenamiento / salud). Lo usa el equipo por roles: **admin** (Raúl), **closer**
(ventas), **tecnico** (entrenadores/fisios) y **contenido** (editores).
Secciones: Dashboard, Ventas (pipeline + recontactar + calendario +
resumen semanal), Clientes (contabilidad/cobros), Seguimiento y Valoración, Equipo,
Mi Ficha, Comunicación (muro), Finanzas, Onboarding (generador de enlaces;
las páginas del cliente son públicas), 📅 Calendario de contenido
(`contenido`: calendario, listado de ideas y semana de historias) y 📋 SOPs
(`sops`) — eran las pestañas de «Operaciones», separadas el 2026-12-13 y sin
la de «🎬 Para editar», que se quitó —, Mis tareas, Manuales, Enlaces de interés y 🎓 Formación
(estas dos, solo admin).

Leadmagnets: páginas públicas (/test-recuperacion, /semaforo-dolor,
/autotest-hombro, /plantilla-manguito) con el contenido en
`src/data/leadmagnets.js`; guardan por la función `registrar_leadmagnet`
(migración 80) en `leadmagnet_leads`, que se ve en Ventas → 🧲 Leadmagnets.
NO entran en `ventas` hasta que agendan (el embudo empieza en «Agendada»).
Cada leadmagnet lleva su `palabraClave` del reel, el `mensajeDm` de Instagram
(con el enlace y UTMs, botón 📩) y el primer WhatsApp por resultado
(`seguimiento`, `mensajeSeguimiento()`), todo en el mismo archivo.
Los de tipo «recurso» descargan un **PDF fijo** de `public/leadmagnets/`
(window.print() salía en blanco en Safari y no va en el navegador de
Instagram): **si cambias su texto, regenera los PDF** con
`scripts/pdf-leadmagnets.mjs` (instrucciones arriba del script; usa un
Supabase falso para no crear contactos). Los tests siguen imprimiendo.
Los que nadie ha contactado ni están en el Pipeline salen como aviso 🧲 en
el Dashboard (`leadsSinAtender()` en `utils/leadmagnetLeads.js`, la misma
regla que «Solo pendientes»), que abre Ventas en la pestaña 🧲.
Calendario de contenido: ritmo y reparto automático en
`src/utils/distribuirContenido.js` (migración 78); la 83 lo dejó en blanco
(copia en `contenido_ideas_copia_83`) para repartirlo de nuevo.

## Stack y despliegue
- **React + Vite** (frontend). Sin backend propio: el navegador habla directo
  con Supabase.
- **Supabase** (Postgres + Auth + Storage + RLS) = base de datos.
  Credenciales en `.env.local` (no se commitea): `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_PUBLISHABLE_KEY`. También en Vercel → Environment Variables.
- **Vercel** = hosting. Cada push a `main` en GitHub redespliega solo (1–2 min).
  Repo: github.com/mgreadaptacionfisica/mi-dashboard.
- **Login obligatorio**; el rol vive en `auth.users.raw_app_meta_data.rol`
  (se asigna por SQL, no desde el navegador). Ver `src/lib/auth.js`.

## Arquitectura (cómo fluye)
- `src/App.jsx` (InternalApp): tiene TODO el estado en `useState` y lo carga en
  un único `useEffect` con `Promise.all([...])`. Patrón "remoto con fallback
  estático": cada `xDataPromise()` intenta `fetchX()` y si falla usa
  `import('./data/x')`. `renderView()` es un `switch (vista)` que pinta cada
  sección y le pasa datos + setters.
- **Queries** en `src/lib/queries/*.js`: cada tabla tiene `fromRow`/`toRow`
  (snake_case DB ↔ camelCase JS) y `fetch/insert/update/delete` (o `upsert`),
  todos protegidos con `if (!supabase) return`.
- **Fallbacks** en `src/data/*.js` (normalmente `[]`).
- **Helpers** en `src/utils/*.js` (seguimiento, valoración, comisiones,
  recurrencia, fechas, equipo, modoDemo).
- **Estilos**: un único `src/styles/index.css` con variables CSS. Acento de
  marca verde `#008A41`.

## Convenciones (respétalas)
- **Comentarios en español**, explicando el "por qué" (hay muchos y son útiles).
- **Migraciones SQL** en `supabase-sql/NN_nombre.sql`, numeradas en orden
  (la última es la 84; la siguiente sería la 85). Deben ser **idempotentes**
  (`add column if not exists`, `create table if not exists`,
  `drop policy if exists` + `create policy`) y terminar con
  `notify pgrst, 'reload schema';`. **Nunca se ejecutan solas**: se escriben
  como archivo y Raúl las corre a mano en Supabase → SQL Editor.
- **RLS**: hay dos patrones. La mayoría de tablas son permisivas
  (`using (auth.uid() is not null)`) y el control real es la UI/rol. Las tablas
  sensibles usan rol: `(auth.jwt() -> 'app_metadata' ->> 'rol') = 'admin'`
  (ej. `enlaces_interes`, `manuales` para escritura).
- Antes de commitear, **validar sintaxis** de cada `.jsx/.js` tocado con
  `@babel/parser` (sourceType module, plugin jsx) y el **balance de llaves** del
  CSS. No hay tests.

## Trampas conocidas (IMPORTANTE)
- **El historial de cada cliente se enlaza por NOMBRE** (`cliente_nombre`), no
  por id, en 7 tablas: `seguimientos`, `contactos_semanales`,
  `valoraciones_clientes`, `objetivos_cliente_fase`,
  `revisiones_semanales_cliente`, `problemas_cliente`, `propuestas_progresion` (y `comentarios_leidos`). Al renombrar un cliente hay que arrastrar el
  cambio a todas (ya existe `src/lib/queries/renombrarCliente.js`, llamado desde
  ClientesAdmin). Ojo con `unique (cliente_nombre, semana)` en algunas.
- **Estados de cliente**: `ACTIVO`, `EN PAUSA` y `NO ACTIVO` (migración 53).
  `EN PAUSA` = ya ha comprado pero aún no empieza (o para temporalmente):
  mantiene los profesionales asignados, guarda
  `pausa_hasta` + `pausa_motivo` (claves JS `'Fecha fin de pausa'` /
  `'Motivo de la pausa'`) y **no aparece en Seguimiento y Valoración** hasta
  que vuelve a ACTIVO. Todo el código que filtra `=== 'ACTIVO'` ya lo excluye
  solo; ojo al añadir filtros nuevos de estado.
  **NO ACTIVO también conserva sus profesionales** (2026-12-15; antes los
  vaciaba y la baja desaparecía del pago de meses ya trabajados): cuenta en
  `actividadTecnico()` hasta el mes de su `Fecha fin` incluido, y sin esa
  fecha no cuenta. `clientesAsignados` ya excluye las bajas; al filtrar por
  `Trabajadores` en otro sitio, excluirlas con `esBaja()`. La migración 84
  recupera las asignaciones perdidas.
  Cuarto estado, `RESERVA` (sin migración: `estado` es texto libre): la venta
  con reserva entra así y no cuenta como cliente (sección 🔖 en Clientes,
  `ReservasPendientes.jsx`). Pasa a ACTIVO sola al cobrar en Cobros
  pendientes el primer plazo que no es la «Reserva»; «No pagó» la pasa a NO
  ACTIVO y borra los plazos sin cobrar.
- **Modo demo** (`src/lib/demoGuard.js` + `src/utils/modoDemo.js`): interruptor
  admin que enmascara datos personales y **bloquea TODA escritura a Supabase**
  (interceptado en `src/lib/supabaseClient.js`). Útil para grabar/enseñar.
- **Cobros → Finanzas**: al marcar un plazo cobrado (CobrosPendientes) se crea un
  ingreso en `ingresos_empresa` con id determinista `fin-plazo-{clienteId}-{n}` +
  la comisión de pasarela como gasto (ver `utils/comisionesHelpers.js`). El mismo
  esquema lo usa la venta con reserva y hay que mantenerlo para poder "deshacer".
- **La venta tiene DOS fechas** y se confunden fácil: `Fecha inicio` (cuándo
  empieza el cliente el programa) y `venta.fechaCierre` (cuándo se cierra la
  venta). La que manda para el **mes de la comisión del closer** (los tramos se
  cuentan por mes natural) y para el mes del ingreso de la reserva en Finanzas
  es `fechaCierre`. Es editable en el formulario de venta (por defecto hoy) para
  poder registrar ventas con retraso sin que caigan en el mes equivocado.
- **Tasa de cierre = compraron ÷ tuvieron la llamada**, nunca ganadas ÷
  (ganadas + perdidas): un no show o una cancelación que acaba en "Perdida"
  no ha tenido llamada y solo cuenta en la **asistencia**. La lógica está en
  `utils/embudoVentas.js` (`tuvoLlamada()`), que usan el Pipeline y la
  pestaña 🩺 Embudo; no recalcular el % a mano en otro sitio.
- **Pagos al equipo a MES VENCIDO**: lo trabajado en agosto se abona a
  principios de septiembre. El botón "Marcar como pagado" (Equipo → ficha de
  closer/técnico) liquida siempre el **mes anterior** (`mesAPagarISO()` en
  `utils/equipoHelpers.js`) y coge el importe del **historial de ese mes**, no
  del acumulado del mes en curso (son dos cifras distintas y se enseñan las
  dos). En el gasto de `gastos_empresa`, `mes` = mes trabajado y `fecha` = día
  real del pago; no coinciden a propósito, para que Finanzas impute el gasto al
  mes en que sale el dinero. Mi Ficha enseña lo mismo en solo lectura (técnicos y closers: el closer
  ve su comisión, tramos e historial; el cálculo vive en
  `utils/comisionesCloser.js` y lo comparten Equipo y Mi Ficha).
- **Protocolo de llamada** (`utils/protocoloLlamada.js` + `ProtocoloLlamada.jsx`,
  en la ficha del lead): pasos pre-llamada en `preLlamada[clave]` y los del
  seguimiento de 48 h en `seguimiento.pasos`, sin columna nueva. Las claves
  `whatsapp`, `prellamada` y `recordatorio` son las casillas antiguas y no se
  renombran: el Embudo y la ficha del closer comparan la asistencia con ellas.
  Las plantillas abren WhatsApp como borrador (`wa.me`), no envían nada.
  El enlace de la videollamada (`enlace_llamada`, migración 67) llega de
  GHL con la cita (`calendar.address` o Custom Data `enlace`) o se escribe
  en la ficha.
- **Hotmart/seQura**: una venta financiada se registra como UN cobro (Hotmart
  adelanta el grueso y libera el resto), no como plazos mensuales.
- **Seguimiento y Valoración** (`ClientesEquipo.jsx`, sección `clientes-equipo`)
  tiene TRES pestañas de trabajo (⚡ Registro, 🤖 Propuestas y 🤝 Contacto; más las de solo lectura para admin) y
  cada una es la dueña de su dato — no duplicar la edición en otro sitio, que
  ya pasó y hubo que deshacerlo:
  - **⚡ Registro de sesiones** (por defecto): rejilla cliente × día. Es el
    **único** sitio donde se añaden, marcan y quitan sesiones (`dias -> tareas`).
    Tiene su propio navegador de semanas (`registroOffset`) porque hay que poder
    volver atrás a terminar una semana. La sesión se escribe **a mano**, texto
    libre: hubo un desplegable con `BLOQUES_SESION` y se quitó porque se quedaba
    corto (la constante sigue exportada en `seguimientoHelpers`, sin usar).
  - **🤝 Contacto semanal**: reutiliza `ContactoSemanal.jsx`, el mismo componente
    que Equipo embebe en el detalle de cada técnico. **Ojo**: el rol `tecnico`
    NO tiene acceso a la sección Equipo, así que esta pestaña es su única forma
    de marcar el contacto — no se puede quitar sin dejarlo sin ella.
  - **🚨 Pendientes** (`PendientesSeguimiento.jsx`, solo admin): repaso de todo
    lo que falta por hacer (sesiones sin marcar, cambios sin hacer, semanas sin
    cerrar, contacto incompleto). **No escribe nada**: es un índice: cada
    pendiente es un botón que lleva a la pestaña/semana donde se arregla. La
    lógica está en `pendientesDeCliente()` (`seguimientoHelpers.js`) y se
    calcula en `ClientesEquipo` para reaprovecharla en el badge de la pestaña.
    Nivel `atrasado` (semanas ya terminadas, hasta 6 atrás) vs `semana` (la
    actual, informativo); solo lo atrasado cuenta para el badge rojo.
  - En el modal `SeguimientoCliente.jsx` la rejilla de días es **solo lectura**
    (un resumen). Lo editable ahí es otra cosa: cambios de la semana, el
    comentario semanal y el cierre de semana.
  - **Nota por sesión**: cada sesión puede llevar `nota` (texto libre: cambio de
    ejercicio, molestia, lo que dijo el cliente por WhatsApp). Vive en
    `dias -> tareas[i].nota` (sin columna nueva) y se escribe con el 💬 de la
    rejilla. El **comentario semanal** del trabajador para Raúl usa la columna
    `seguimientos.comentarios`, que ya existía.
  - **El cierre de semana tiene condiciones** (`motivosNoCierre()` en
    `seguimientoHelpers`): todas las sesiones marcadas, cambios hechos,
    contacto semanal 3/3, ningún problema nuevo de esa semana sin un cambio
    apuntado, y comentario semanal escrito (una semana sin sesiones
    solo se cierra explicándolo en el comentario). Si no hay nada que
    contar, el botón **✔️ Nada que comentar** deja `NADA_QUE_COMENTAR`
    (2026-11-15); no vale para la semana sin sesiones.
  - **💬 Comentarios nuevos en el Dashboard** (2026-11-22, migración 82,
    tabla `comentarios_leidos`, solo admin): el Dashboard enseña los
    comentarios semanales de las últimas 4 semanas que Raúl no ha marcado
    como ✔️ Leído (`comentariosSinLeer()` en `seguimientoHelpers`). Se
    guarda el TEXTO leído: si el trabajador lo cambia, vuelve a salir. «Nada
    que comentar» no avisa. Va en tabla aparte y no como columna de
    `seguimientos` para que una pestaña vieja de un técnico no pise la marca.
  - **📣 Para explicar al cliente** (migraciones 76 y 77,
    `seguimientos.para_cliente` jsonb, clave JS `paraClienteLista`): lista
    con check, como 🔧 Cambios, de puntos `{ texto, sesion, explicado,
    explicadoEn }` (sesion '' = general). Se apunta al cerrar la semana
    (desplegable con las sesiones de esa semana) y se enseña en la
    SIGUIENTE, agrupada por sesión, para marcar lo explicado: arriba del
    modal y en 🤝 Contacto semanal (plegado bajo el nombre, con x/y). Los
    checks se guardan en el registro de la semana en que se apuntó. "✨
    Añadir los cambios aceptados" mete cada respuesta aplicada de 🤖
    Propuestas como un punto con su sesión. `normalizarParaCliente` lee
    también el texto libre de la 76. Lo que queda sin explicar
    sale también como badge ámbar **📣 N** junto al nombre en ⚡ Registro
    (lo ve todo el equipo; abre el modal) y como pendiente informativo
    `explicar` en 🚨 Pendientes (lleva a 🤝 Contacto semanal) (2026-11-22). No es obligatorio para cerrar. Si falta algo, el check sale
    deshabilitado y se lista qué falta. Reabrir siempre se puede. Por eso el
    modal necesita `contactosSemanales` en los tres sitios donde se abre
    (ClientesEquipo, ClientesAdmin, Equipo).
  - **🚨 Problemas y soluciones** (`ProblemasCliente.jsx` +
    `utils/problemasCliente.js`, tabla `problemas_cliente`, migración 60):
    qué le pasa al cliente y qué hemos hecho por ello. Es la única cosa del
    seguimiento que **no vive dentro de una semana**, y esa es justo la
    razón de existir: una nota de sesión y un "cambio de la semana"
    desaparecen el lunes, pero una molestia aparece un martes, el cambio se
    hace el jueves y hasta tres semanas después no sabes si funcionó. Un
    problema se abre el día que aparece, va acumulando **acciones**
    (`acciones` jsonb `[{ texto, fecha, por }]` — una lista, porque lo
    normal es probar un cambio y que haga falta otro) y se cierra con
    `resultado` (cómo acabó). Detalles que importan:
    - El alta normal es desde el **💬 de la rejilla** de ⚡ Registro de
      sesiones, marcando "🚨 Esto es un problema": ahí es donde está el
      entrenador cuando lo ve. Se guarda `origenRef` `{ semana, dia,
      indice, sesion }` como **foto** del origen, no como referencia viva
      (si luego se borra esa sesión, el problema sigue entendiéndose). Una
      sesión no puede abrir dos problemas: si ya tiene uno, el formulario
      enlaza al suyo en vez de ofrecer el check.
    - Se ve y se trabaja en la **pestaña 🚨 del modal de Seguimiento**, que
      también deja apuntar a mano lo que no sale entrenando.
    - **Bloquea el cierre de semana** solo si el problema se detectó ESA
      semana y no tiene ninguna acción apuntada. Los de semanas anteriores
      que siguen abiertos NO bloquean (hay cosas que tardan semanas); esos
      se reclaman desde 🚨 Pendientes cuando llevan más de
      `DIAS_SIN_ACCION_AVISO` (7) días parados.
    - Sale también en el resumen semanal, en 📝 Resúmenes, en el 📜
      Historial (cada acción en la semana en que cayó su fecha) y como
      badge 🚨 junto al nombre en la rejilla.
    - En **modo demo no se enseña ninguno** (texto libre sobre salud, sin
      versión ficticia), igual que los cuestionarios previos.
  - **🕒 "Registrar revisión" se quitó** (2026-11-07, ya no se usaba): ni en
    ⚡ Registro ni en Equipo, ni "Última revisión" en Equipo/Mi Ficha/modal.
    Las filas viejas siguen en `seguimientos.revisiones` (solo las lee
    CalendarioTecnico); no volver a añadirlo.
  - **📝 Resúmenes** (`ResumenesSemanales.jsx`, solo admin): el resumen de
    cada cliente por semana (`resumenSemanaCliente()`), para leer el feedback
    del equipo. Solo lectura; por defecto abre la semana pasada.
  - **📜 Historial** (vista del modal de Seguimiento, `HistorialCliente.jsx`
    + `historialCliente()`): todo lo apuntado de un cliente, semana a semana y
    con fecha, con buscador. No guarda nada nuevo: lee las mismas filas de
    `seguimientos` y `contactos_semanales` (nada se borra al cambiar de semana).
  - **📈 Evolución** (vista del modal de Seguimiento, `EvolucionEjercicios.jsx`,
    2026-11-18): una gráfica por ejercicio (carga, reps con el rango pautado,
    series, volumen) con lo de Harbiz. Solo lectura: sale de
    `detalle.registro` de `sesiones_harbiz` (NO de `seguimientos`: el volcado
    a la rejilla tira el registro) pasado por
    `historialEjercicios()` de progresion.js (lo mismo que usan las 🤖
    Propuestas). SVG a mano, sin librería. En modo demo no sale nada.
  - **Sesiones desde Harbiz** (`utils/sesionesHarbiz.js`, tabla
    `sesiones_harbiz`, migraciones 64 y 65): una rutina de Claude en la nube
    (6:00 y 18:00) lee los entrenos completados en Harbiz (calendario de cada
    cliente con actividad, id `ev-{evento}`; el feed de actividad reciente
    NO sirve para esto, su contador por día falla) y los deja en esa tabla
    llamando a `registrar_sesiones_harbiz(clave, sesiones)` (clave en
    `robot_claves`, no es un usuario del panel). El panel, al cargar (admin y
    técnico), los **vuelca** a `dias -> tareas` como sesión sin revisar con
    `harbizId` + 🔗; el check sigue siendo del entrenador. No se escriben
    directo en `seguimientos` a propósito: el panel guarda la semana entera y
    una pestaña abierta de antes las borraría; así, si faltan, se vuelven a
    poner. Quitar con ✕ la marca `descartada` (si no, vuelve). Emparejamiento
    por `harbiz_id` de la ficha o por email, **nunca por nombre**; los que no
    casan salen arriba de Clientes para emparejar a mano.
    **Lo que escribe el cliente** al completar el entreno (comentario
    general, RPE, duración y comentario por ejercicio) llega en `detalle`
    (migración 68), se copia a la sesión como `harbizDetalle` y sale plegado
    bajo el chip (`DetalleHarbiz.jsx`, ámbar; la nota del entrenador es la
    azul), en el modal, en 📝 Resúmenes y en el 📜 Historial. Desde la migración 70 también llegan reps, kilos y objetivo de cada
    ejercicio en `detalle.registro` (para 🤖 Propuestas; no se enseñan en la rejilla). En modo demo no se enseña.
  - **🤖 Propuestas** (`utils/progresion.js` + `PropuestasSesion.jsx` +
    `PropuestasProgresion.jsx`, tabla `propuestas_progresion`, migración
    70): qué cambiar la semana que viene en cada ejercicio. **Se responden
    en ⚡ Registro, debajo de la sesión de la que salen** (botón 🤖 plegado,
    ✅/❌): Raúl quiere hacerlas al revisar cada sesión, no acumularlas al
    final de semana. **Opciones** (2026-11-10, `OPCIONES` y
    `construirOpciones()` en `progresion.js`): cada propuesta de un
    ejercicio trae varias formas de progresar y el fisio elige una y la
    retoca antes del ✅ — subir peso (la primera, recomendada), subir peso y
    bajar el rango (inicio−`RANGO_BAJA` → inicio, 8-12 → 5-8; no si baja de
    `REPS_MIN` = 5), mismo peso y
    subir el rango (tope → tope+`RANGO_SUBE`, 8-12 → 12-15), más cerca del
    fallo (RIR −1 hasta `RIR_MIN`; sin RIR entre paréntesis no sale), añadir
    una serie, indicación propia, cambio de ejercicio u hablarlo (estas dos
    no escriben nada). Se guarda `opcion` + `objetivo_harbiz` /
    `series_harbiz` / `nota_harbiz` (migración 73) aunque no vaya al robot,
    para decir qué pasar a mano. Movilidad y el comentario general de la
    sesión no tienen opciones (✅/❌ de siempre). **🔍 Revisar**
    (2026-11-12): TODO ejercicio lleva propuesta; el que no tiene datos
    para las reglas (sin reps/objetivo de reps) sale como
    `revisar` con "✔️ Seguir igual" (`seguir`, manual, no escribe en
    Harbiz) la primera, y la movilidad restante en una línea. **Dentro del
    rango NO es "seguir igual"** (2026-11-15): sale `reps` (mantener peso y
    sumar reps hasta el tope, nota nueva para el cliente) con subir peso de
    segunda, haya subido esta semana o antes; si no, en Harbiz se queda la
    nota vieja de "Sube a…". No pone al
    cliente en ámbar. **Asistidos** (dominada
    o fondos asistidos, `esAsistido()` por el nombre): el kilo es la AYUDA,
    así que todo se da la vuelta — progresar es bajar la asistencia un
    10–15 % (`rangoAsistenciaNueva()`) y la doble progresión salta cuando
    BAJA, no cuando sube. Cada propuesta lleva `sesionId` = la ÚLTIMA sesión de
    la semana con ese ejercicio (si se repite el jueves, se muda; el id no
    lleva la sesión, así que lo respondido el lunes sigue respondido salvo
    que cambie el tipo). **📲 Lo aceptado se escribe solo en Harbiz**
    (migraciones 71-73, prueba desde el 2026-11-08 (Borja y Pedro desde el 2026-11-30) solo con los clientes de
    `HARBIZ_PRUEBA_TRABAJADORES` en `progresion.js`): al dar ✅ a una opción
    que cambia algo, la fila queda `harbiz_estado = 'pendiente'` y la
    rutina "Panel → Harbiz" (trig_01FAfie6VkUQ5dTwvemqSrKQ, cada hora de 7 a 22, lotes de 10 clientes) lo
    escribe en ese ejercicio de las sesiones sin hacer de la semana
    siguiente: **nota** (texto para el CLIENTE; el peso va aquí porque
    Harbiz no tiene casilla de kilos), **objetivo** (`target`, "12-15 (3)")
    y **series** (`sets`); un campo vacío no se toca. Lo anterior queda en
    `harbiz_detalle` y marca escrita / sin_sesion / error. Es la ÚNICA
    rutina que escribe en Harbiz; la de las 6:00/18:00 sigue siendo de solo
    lectura. Deshacer en el panel no borra lo ya escrito en Harbiz.
    **✏️ Modificar** (2026-11-15) reescribe una respuesta ya dada con lo
    guardado precargado (misma fila, upsert; vuelve a `pendiente` y el robot
    la reescribe). Por eso `toRow` manda SIEMPRE las columnas de opción y de
    Harbiz, vacías si no hay: si no, quedarían las de la respuesta anterior.
    **☐ Check de Harbiz** (2026-11-15, `estadoEnHarbiz()` en `progresion.js`):
    aceptar no cierra la propuesta; lo que cambia algo queda ⏳ hasta que la
    rutina lo escribe (✅ solo) o, si va a mano (superserie, error, cliente
    fuera de la prueba), con "☐ Ya está en Harbiz", que guarda
    `harbiz_estado = 'escrita'` + detalle "✍️ pasado a mano por …" (sin
    migración). El 🤖 no se pone en ✓ hasta entonces; badge ✍️ en la rejilla
    y contador en el índice. Si la rutina **intentó y no pudo** (`error` /
    `sin_sesion`, `falloEnHarbiz()`), el 🤖 de la sesión sale en naranja
    "⚠️ N no pasó a Harbiz" y el badge del nombre es ⚠️.
    **Check automático de la sesión** (2026-11-15, `marcarSesionRevisadaAuto`
    en ClientesEquipo): al responder la ÚLTIMA propuesta de una sesión, esa
    sesión queda revisada sola (`revisadoAuto: true`). Solo marca, nunca
    desmarca; las sesiones sin propuestas se siguen marcando a mano.
    **⚡ Aceptar las recomendadas** (botón de la sesión, ≥2): acepta la
    PRIMERA opción de cada propuesta sin responder, salvo dolor, molestia,
    sin opciones o cuando la recomendada es "indicación mía". Va por
    `responderPropuestas()` (varias de golpe) para que el check automático
    vea todas. **Lo que falta en Harbiz** sale en 🚨 Pendientes y en el
    Dashboard (`pendientesHarbizDeCliente()` en progresion.js, que se pasa
    a `pendientesDeCliente()` como `extra` para no hacer un círculo de
    imports). **📊 Qué elige el equipo** (plegable, solo admin, en 🤖
    Propuestas): por tipo, qué opción se elige; para reordenar `OPCIONES`
    con datos en vez de "subir peso" siempre la primera. **El conector de Harbiz no deja editar
    ejercicios dentro de una superserie**: esos siempre van a mano, y se
    avisa ANTES de aceptar (`enSuperserie()`: marca `superserie` del robot
    en `detalle.registro` o, para lo de antes, un fallo previo "superserie"
    de ese cliente y ejercicio); no se mandan a la rutina.
    La pestaña 🤖 Propuestas es solo un **índice** de lo
    que queda sin responder (no responde, como 🚨 Pendientes). Desde ahí se
    **apagan por cliente** (⏸️ Desactivar / ▶️ Activar, columna
    `clientes.sin_propuestas`, migración 75, clave JS `'Sin propuestas'`)
    para los que cambian de rutina cada semana: no se calculan ni van a
    Harbiz; la lectura de sesiones sigue igual. Existe porque decidir la
    progresión/regresión es lo que más tiempo le cuesta al equipo. Reparto:
    el **robot** de Harbiz solo lee y traduce (manda en `detalle.registro`
    reps, kg, objetivo y, leyendo el comentario entero, una `valoracion`
    `sin`/`molestia`/`dolor`/`nota` y una `clase` `fuerza`/`movilidad`); el
    **panel** decide con las reglas de Raúl, todas en `REGLAS` arriba de
    `progresion.js` (llega al tope del rango o 2 semanas a 1 rep → +10–15 %
    como rango "16–17 kg"; cualquier molestia → misma carga; dolor → al
    fisio; 2 semanas iguales → hablar con la persona; movilidad sin
    propuestas de carga, una línea por cliente a las 3–4 semanas igual; reps
    fijas solo progresan si se superan). El dolor NO se cuantifica y el RPE
    no se usa, a propósito. Las propuestas no se guardan (se recalculan);
    solo la **respuesta** del fisio (✅ aplicada / ❌ con motivo), que es lo
    que sirve para pulir las reglas. Fase 1: solo propone y el fisio pasa
    el cambio a Harbiz a mano (salvo la prueba 📲 de arriba). Ojo con la clave de semana: puede caer en
    domingo (ver `semanaMenos()`). En modo demo no sale nada.
  - **Filtro por trabajador** (`filtroAdmin`, solo admin): chips arriba con
    "Todo el equipo" + uno por trabajador (con su nº de activos) + "Sin asignar".
    Filtra en `misClientesTodos`, así que afecta a TODA la sección (las dos
    pestañas, banners y contadores). Al añadir algo nuevo aquí, derívalo de
    `misClientes`/`misClientesTodos` y respetará el filtro solo.
- **Cuestionario inicial** (antes "previo"; `utils/cuestionarioPrevio.js` +
  `components/CuestionarioPrevio.jsx`, tabla `cuestionarios_previos`): ~49
  preguntas que el cliente contesta al arrancar, como paso del onboarding
  (low y high ticket). **Sustituye a los formularios iniciales de Harbiz**
  (ENTREVISTA y DOLOR, que ya no se asignan); en Harbiz quedan solo los de
  seguimiento semanal/mensual. Es **general, no solo de hombro**: la primera
  pregunta es la zona y los enunciados con `{zona}` se adaptan
  (`textoPregunta()`). Las preguntas con `factor` alimentan la red de
  determinantes y el panel las agrupa por factor junto al editor; las que no
  (zona, seguridad, historia, entreno) salen en "Datos generales"
  (`datosGenerales()`), y las marcadas con `alerta` (los "sí" de seguridad,
  hormigueo/pérdida de fuerza) arriba del todo. Tipo `varias` = array. No
  cambiar ids de preguntas existentes. Además:
  - Se rellena desde **`/cuestionario`, ruta PÚBLICA sin login** (segunda del
    panel, junto a `/onboarding` — ver `PUBLIC_PATHS` en App.jsx). Es la única
    tabla que acepta escritura anónima: `anon` puede insertar y nada más (no
    lee, no modifica). Por eso el envío NO puede encadenar `.select()`.
  - El enlace con el cliente es por **nombre**, y viaja en el enlace
    (`/cuestionario?c=Nombre`) para que coincida exacto. La búsqueda es
    tolerante (sin tildes ni mayúsculas) y los que no casan salen en un aviso
    arriba de Clientes para asignarlos a mano.
- **🎯 Objetivos automáticos por fase** (`utils/objetivosAutomaticos.js`,
  2026-11-10): en Fases y objetivos cada fase trae objetivos que salen de la
  valoración y se marcan solos con la ÚLTIMA medición de cada ítem (no se
  guardan, se recalculan). Fase 1: cada test de movilidad que alguna vez no
  estuvo en verde → llegar a verde, + SPADI < 10. Fase 2: fuerza con la
  referencia %BW pasada a kg (peso × reps a ~10RM, comparado con Epley),
  tests en s/reps por sexo, simetría > 90 % por par y SPADI 0. Fase 3: press
  militar al 50 % BW (RM) + las exigencias de su deporte (`DEPORTES`,
  primera versión con referencias publicadas — Wilk 2020, Högberg 2026,
  Kelley 2022, Pontillo 2014 — y consenso; se construyen con los moldes
  `minimo()`, `simetria()` y `unaDe()`). Dominadas y dead hang se miden en
  la valoración pero aún no tienen umbral (lo pone Raúl). Fase 4: a mano (+ press militar 80 % en
  hombres). Sin SPADI no hay objetivo de SPADI (no a todos se les pasa). El
  peso corporal, sexo y deporte van en la valoración (migración 74) y se
  arrastran de la anterior. Los objetivos escritos a mano siguen como
  "objetivos personales" y cuentan igual: `faseAutomatica()` recibe
  `objetivosDelClienteCompletos()` en los tres sitios que la calculan.
- **Red de determinantes** (`utils/redDeterminantes.js` +
  `components/RedDeterminantes.jsx`, columna `red_determinantes` de
  `valoraciones_clientes`): mapa bio-psico-social del cliente como grafo
  dirigido — cada factor es un nodo y cada flecha un "esto causa esto otro, en
  esta proporción". Lo rellena el fisio dentro de la valoración. Tres cosas
  que confunden al leer el JSON:
  - `causas` va indexado por el nodo **EFECTO**, no por la causa, porque es
    como se pregunta al rellenar ("¿qué está causando esto?"). Para recorrer
    el grafo hacia delante hay que darle la vuelta con `mapaEfectos()`.
  - `_desconocido` ("otras causas / no lo sé") **no es un nodo**: existe para
    cuadrar el reparto a 100 sin inventarse una causa, y no forma aristas. Se
    calcula solo como el resto; nunca se pide a mano.
  - El **problema diana** es una marca del nodo (`diana: true`), no un eje. Un
    nodo diana conserva su eje bio/psico/social, que es lo que le da columna
    en el grafo.
  **Desde el cuestionario** (`utils/redDesdeCuestionario.js`): el botón
  "✨ Rellenar desde el cuestionario" del editor añade los factores que
  salen de respuestas PUNTUABLES (escalas/opciones) con gravedad propuesta
  si pasan el umbral (30), sin pisar lo que ya haya ni tocar las flechas
  (eso es juicio clínico). SPADI/TAMPA mandan sobre el cuestionario. Al
  usarlo marca el cuestionario como `revisado`. En la valoración, si el
  cliente tiene cuestionario, ya no se piden "Notas del dolor" ni
  "Preferencias de entrenamiento" (salen solo si traían texto).
  Los factores del catálogo llevan id plano y los de texto libre el prefijo
  `otro:`. Añadir factores nuevos a `FACTORES` es seguro y no necesita
  migración; renombrar o quitar ids ya guardados no lo es (hay fallback en
  `etiquetaNodo()`, pero se degrada).
- **Onboarding: dos variantes y contrato** (`Onboarding.jsx`,
  `VARIANTES_ONBOARDING`). Lo manda la **closer** al cerrar la venta, con
  enlaces que genera en la sección ✨ Onboarding (`OnboardingEnlaces.jsx`; por
  eso el rol `closer` tiene esa sección):
  - `/onboarding` = **low ticket**: Harbiz + tutoriales + verificación. Ya no
    tiene "Entra al WhatsApp" (Raúl escribe él al cliente).
  - `/onboarding-premium` = **high ticket**: contrato + cuestionario previo
    (con su `?c=`; se marca solo al enviarlo, avisado por localStorage
    `mg-cuestionario-enviado`, y en el panel cuenta el cuestionario
    recibido) + Harbiz + tutoriales
    SIN el de grabar movilidad (esa valoración la hace el fisio por
    videollamada) y cierra explicando que se crea el grupo de WhatsApp.
  - Los pasos viven una vez en `PASOS` y cada variante lista los suyos; el
    número se calcula por posición.
  - **Contrato** (`ContratoCliente.jsx` + `utils/contrato.js`, tabla
    `contratos_clientes`, migración 62; suelto también en `/contrato`). Mismo
    patrón que el cuestionario: `anon` solo inserta, nunca `.select()`. Las
    condiciones cerradas por la closer viajan en el enlace (`PARAMS_ENLACE`:
    `c`, `d`, `i`, `p`…) y salen bloqueadas. Al firmar se guarda una **foto
    de las cláusulas** en `texto`: el PDF sale de esa foto, así que cambiar
    la redacción en `clausulasContrato()` no altera los ya firmados (sube
    `VERSION_CONTRATO`). El "PDF" es la ventana de impresión del navegador
    (`imprimirContrato()`), sin librería. Se ve en Clientes (📄 en la fila,
    enlazado por nombre, y la lista plegable "Contratos firmados"); en modo
    demo no se enseña ninguno. EL PROFESIONAL es Raúl "en nombre y
    representación de" la LLC (`PROFESIONAL.empresa`), sin domicilio: si
    cambia la empresa (Andorra), se toca ahí y se sube la versión.
  - **Enlace desde la venta**: en la venta ganada del pipeline sale
    "📋 Copiar enlace" (`onboardingDesdeVenta()` en `utils/contrato.js`), que
    traduce la venta a parámetros del contrato. Por eso la venta guarda
    también `servicioId`, `tipoCliente` e `importeReserva`. Las ventas
    viejas sin esos campos se deducen del nombre del servicio o se dejan en
    blanco (nunca se inventa un dato del contrato).
  - **Progreso** (tabla `onboarding_progreso`, migración 63): cada "Marcar
    como hecho" del cliente inserta un evento (anon solo inserta) si el
    enlace trae `?c=Nombre`; el estado de un paso es su último evento y el
    del contrato sale de `contratos_clientes`. `estadoOnboarding()`
    (`utils/onboardingEstado.js`, donde viven también las
    `VARIANTES_ONBOARDING`) lo junta. Quien termina sale en 🚀 arriba de
    Clientes y en el Dashboard hasta que Raúl marca `contactado` (grupo de
    WhatsApp creado / ya le ha escrito).
- **Citas de GHL → Pipeline** (migración 66, `registrar_cita_ghl(jsonb)`):
  la landing y el calendario de llamadas están en GoHighLevel. Un Workflow
  de GHL ("cita reservada" y "estado de cita") llama a esa función con la
  acción Webhook normal: `?apikey=` en la URL y la clave del robot
  (`robot_claves`, nombre `ghl`) en Custom Data. El parámetro jsonb va SIN
  nombre para que PostgREST le pase el JSON de GHL tal cual. Crea el lead en
  "Agendada" (con `atribucion` = UTMs/anuncio), reagenda por `ghl_cita_id`
  o por contacto/teléfono/email (**nunca por nombre**) y una cancelación hace
  lo mismo que "Cancelada → Pasar a seguimiento". Lo demás (realizada, no
  show, compra) lo sigue marcando la closer en el panel: no se usan las
  Oportunidades de GHL a propósito. Todo lo recibido queda en `ghl_eventos`.
  El WhatsApp NO está conectado a GHL: quien escribe por WhatsApp sin
  reservar no llega por aquí.
- **🎓 Formación** (`Formacion.jsx` + `lib/queries/formacion.js`, migración 69,
  solo admin por rol y RLS): el programa de formación para otros
  profesionales (fisios, entrenadores…). Dos pestañas: 👥 Interesados
  (`formacion_interesados`: nombre + Instagram/WhatsApp/email, profesión,
  origen, estado interesado → contactado → inscrito/descartado) y 📘 Programa
  (`formacion_programa`, una sola fila id `principal` con texto libre). **No
  son leads del Pipeline** a propósito: otro público y otro producto. En modo
  demo se enmascaran nombres y contactos.
- **Supabase (plan free) se pausa** tras días sin uso: si todo aparece a 0, hay
  que reactivar el proyecto en supabase.com. No es un bug del código.

## Flujo de trabajo con git
Cambios → commit → `git push origin main` → Vercel despliega. **Nota**: cuando
Claude corre en el entorno sandbox de Cowork, el push falla con 403 de proxy y
Raúl lo sube a mano (git pull + push, o desde VS Code). La extensión Claude Code
corriendo en local sí puede pushear directamente.

## Dónde mirar para más detalle
- `DOCUMENTACION_TECNICA.md` — documentación técnica completa.
- `MIGRACION_SUPABASE.md` — estado de la migración a Supabase.
- `src/lib/auth.js` — `SECCIONES_POR_ROL` (qué ve cada rol).
- `docs/manual-closer.html` — fuente del Manual del Closer
  (`public/manual-closer-mg.pdf`) y `docs/manual-panel-tecnico.html` — fuente
  del manual del panel para técnicos (`public/manual-panel-tecnico.pdf`). Se
  edita el HTML y se regenera el PDF con Chrome headless (el comando está en
  el comentario de arriba de cada archivo). Los manuales de admin, closer y
  contenido (`public/manual-panel-*.pdf`) siguen SIN fuente en el repo y están
  desactualizados (hablan de Proyectos, Setting IG y KPI Ads, ya quitados).
