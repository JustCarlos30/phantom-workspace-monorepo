# Inventario y faltantes del rediseño

- **Fecha:** 2026-12-03
- **Fuentes:** la app (`phantom-workspace`), el harness (`phantom` 0.5.0), este repo y una prueba de la organizadora contra el workspace real.

Qué tiene la app hoy, qué cubre el rediseño y qué falta. Lo que se decida a partir de aquí pasa a `DESIGN.md`; este documento es el mapa.

## 1. La cadena de sesiones

Tres niveles. Cada uno responde una pregunta y solo habla con el de arriba:

| Nivel | Quién | Qué hace | Le habla a |
| --- | --- | --- | --- |
| Producto | Titi, la organizadora | Ordena, agrupa, integra y decide qué te llega | Ti |
| Orquestador | Cada terminal o sesión: una rama, una misión | Planea, delega y entrega | Titi |
| Subtarea | Subagentes, tareas y cards del harness con sus hijos, procesos y servicios | Ejecuta | Su orquestador |

- **Sube solo lo que el nivel no puede resolver.** Cada bloqueo ya dice quién lo resuelve (`BlockerAutonomy` en `src/patterns/session/model.ts`: `auto`, `orchestrator`, `ask_user`, `human`). Lo `auto` se queda en la subtarea, lo `orchestrator` llega a la terminal, y solo `ask_user` y `human` llegan a Titi. Titi decide si te interrumpe (§3).
- **Baja un encargo, no una orden suelta.** De Titi al orquestador: `agent handoff` o un mensaje a la sesión. Del orquestador a la subtarea: `phantom create`/`run`, `Agent`, `agent launch` o `agent env up`.
- **Lo que ya existe en cada tramo:**
  - De la subtarea al orquestador: trazas de subagentes (hook `agent subagent`) y `phantom events ID --follow`, con fases, checks e hijos.
  - Del orquestador a Titi: eventos del workspace (`terminal`, `card`, `integration`, más las alertas `stalled` y `unattended`) y `agent report`.
  - De Titi a ti: la línea de Phantom y «Te esperan».
- **El host ya sube los eventos, aunque no se vea.** Su árbol de suscriptores reenvía cada evento hacia arriba: una sesión → el chat principal del proyecto («Phantom») → si no hay, el orquestador de integración → si no hay, la sesión global.
  - Junta eventos cada 1,5 s (hasta 20) y manda como mucho 12 avisos cada 10 min.
  - Si nadie atiende en 120 s, escala hasta dos niveles (`host/event-delivery.mjs`).
  - Las alertas `stalled` y `unattended` saltan a los 240 s.
- **Hoy hay cuatro organizadores, no uno:**
  - el orquestador de integración: una terminal por proyecto con permiso de merge, que solo existe si Incorporaciones está encendido;
  - el chat principal «Phantom» de cada proyecto;
  - la sesión global `phantom:global`: es la Bandeja, está apagada por defecto y cada acción pide un clic;
  - y Titi, que en la app es solo la mascota: sus burbujas las escribe el cliente.
- **Propuesta.** Titi es la organizadora de producto y absorbe a los otros tres: es el chat principal, lleva la Bandeja de todos los proyectos y tiene el permiso de integrar. «Orquestador» pasa a significar lo que Carlos dice: cada sesión que coordina sus subtareas.
- **Lo que rompe la cadena hoy.** Sale de leer el código; el punto 1 no se ha probado en vivo:
  1. El orquestador abierto como chat (el modo por defecto) no tiene PTY, así que se suscribe como un trabajador más y no ve lo de los demás (`host/server.mjs`).
  2. `ORCH_CARD` está definido, pero nadie lo usa: el orquestador nunca se entera de cards bloqueadas, fallidas o para revisar (`host/event-delivery.mjs`).
  3. Tampoco se entera de lo que entra a la cola (`queued`).
  4. La suscripción a varios proyectos se descarta: la vista entre proyectos está muerta.
  5. El shim de Claude no registra los hooks `Notification`, `StopFailure` ni `UserPromptSubmit`. Una terminal de Claude que espera un permiso nunca se reporta como bloqueada.
  6. «Destrabar sola» no funciona en la app real: `global.autopilot.set` no está en la lista de métodos permitidos (`desktop/security.mjs`).
  7. Los subagentes de una terminal solo se ven en el tablero «Agentes» del dock, no en su propia tarjeta. Los procesos no aparecen en ese árbol.

## 2. Prueba de la organizadora (2026-12-03)

Se hicieron los pedidos de Carlos con las herramientas reales de la organizadora, en lectura o simulación (`--dry-run`), sin mover nada del lienzo:

| Pedido | Verbo real | Qué pasó | Qué falta |
| --- | --- | --- | --- |
| «Agrúpame todo esto» | `canvas arrange --by type --zones --dry-run` | Propone mover los 3 paneles y una zona «Terminales» en `mint`. | Agrupar por sesión o misión: `--by` solo admite `type`, `branch`, `status` o `none`. El navegador no sabe de quién es, así que no cae junto a su sesión. |
| «Resuelve los comentarios» | `canvas comments --all` | No hay hilos abiertos. Existen `reply`, `resolve`, `review` (región → encargo) y `retry`. | Ver en un solo sitio qué hilo se encargó, a quién y cómo acabó. |
| «Cierra lo que sobra» | `agent processes`, `canvas list` | Sigue vivo `Storybook revisión visor (6066)`: un `docker run` a mano desde el worktree `5864b937`, cuya rama ya se integró (`8807358`). | Un verbo para cerrar la sesión o el proceso de otro: `hide` no detiene y el proceso no es suyo (`mine: false`). |
| «Intégralas» | `branches status` | Incorporaciones está apagado en este proyecto. Hay 34 worktrees con «HEAD separado · dirty · sin terminal». | Son restos de corridas del harness (`~/.local/state/phantom/artifacts/run_*/workspaces/`), no trabajo perdido, pero el radar los mezcla con ramas reales. La organizadora propondría rescatar basura. El harness crea esos worktrees y nunca los quita (en la máquina hay 209). Para rescatar trabajo se usa el `task.patch` de la corrida, no el worktree. |
| «Avísame sin spam» | `events` (últimos 60) | 60 eventos de 4 sesiones en 4 h. Una sola sesión emitió 31 en 70 min, casi todos idas y vueltas entre `working` y `review`: uno por turno del agente. Tres sesiones llegaron con el UUID como título. | Que se avise un estado asentado y no un evento, y que el título sea legible (§3). |
| «Levanta el preview» | `agent env list` | El proyecto compose es distinto por worktree (`phantom-5e84d085…`) y los servicios están `not created`. Como el puerto 6006 es fijo y choca, el agente lo esquivó con `docker run -p 6066`. | Un servicio compartido en la raíz y una vista por sesión (§4). `card` (sale de `x-phantom`) y `owner` (lo guarda el host al levantar) existen; aquí van vacíos porque nadie usó `env up`. |

**Conclusión.** La organizadora ya ve casi todo y agrupa en simulación. Le faltan tres cosas para ordenar de verdad: saber de quién es cada panel y cada proceso, verbos con autoridad sobre lo ajeno (con tu sí) y un filtro de eventos.

## 3. Avisos sin spam

La app ya tiene la regla buena en un sitio: el aviso del sistema solo sale para permisos y avisos globales, «lo que únicamente el usuario puede resolver» (`src/hooks/desktop-alerts.mjs`, `NOTIFY_KINDS`). El ruido entra por los demás canales, que van cada uno por su lado:

- toasts de sesiones vigiladas;
- la insignia, que cuenta todo lo rastreado, incluso lo que nunca avisa;
- la muesca de actividad;
- las burbujas de Titi;
- «Lista para integrar», que se comprueba cada 20 s.

Faltan las piezas que los ordenan: tiempo de asiento, no molestar, resumen, historial y ajustes de avisos. Estas son las reglas que se proponen:

1. **Se avisa un estado, no un evento.** Los avisos salen de `sessionState`, que ya es la única deducción, y solo cuando `needsYou` es verdadero.
2. **Tiempo de asiento.** Un estado tiene que durar antes de avisar (propuesta: 20 s). Un `working → review → working` dentro de ese margen no existe para ti.
3. **Un aviso por sesión.** El nuevo sustituye al anterior y no se apilan, como ya hace la línea de Phantom.
4. **Tres alturas:**
   - **Interrumpe:** permiso, pregunta, bloqueo que solo tú resuelves y error. Sale en la línea de Phantom con la cara de Titi. Sonido o aviso del sistema solo si la ventana no tiene foco.
   - **Espera sin interrumpir:** para revisar, terminó sin que lo vieras y sin avances. Van a «Te esperan».
   - **Resumen:** lo que terminó, lo que se integró y lo que se arregló solo. Titi lo cuenta al volver tras un rato fuera (propuesta: 10 min) o cuando se lo pides.
5. **Nunca avisa de lo que miras:** ni de la sesión con foco ni de aquella a la que le hablas.
6. **Lo que el nivel de abajo resuelve no sube** (§1). `auto` y `orchestrator` solo llegan a ti si caducan (propuesta: 15 min sin resolverse); entonces suben como «Sin avances».
7. **Título legible siempre.** Sin título, se usa la rama o la carpeta; nunca un id.

**Por decidir con Carlos:** hoy «Para revisar» es `needsYou` y sale en amarillo. Con la regla 4 seguiría en amarillo en la lista, pero no interrumpiría.

## 4. Previews: un Docker por proyecto y una vista por sesión

**Hoy:** cada worktree es su propio proyecto compose, porque el nombre sale del hash de la ruta (`integrations/sites.mjs`). Por eso cada uno construye imagen y `node_modules`. El puerto fijo de `compose.yaml` (`127.0.0.1:6006:6006`) hace chocar al segundo worktree, y los agentes acaban con `docker run` a mano en puertos inventados que sobreviven a su sesión. Además:

- **Un worktree no puede pedirle a la raíz que levante nada.** El host fija la carpeta del servicio a la del que llama. Solo llegan a la raíz una terminal que viva en ella (en la práctica, el orquestador) y la interfaz, que solo sabe listar, parar y reiniciar.
- **No hay asignación de puertos, ni proxy, ni `*.localhost`.**
- **URLs incompletas.** La URL solo se detecta si el puerto declara `app_protocol: http` o es el 80 o el 443. El Storybook de este repo (6006) no abre panel. Tampoco se detectan los puertos de procesos lanzados desde un worktree.
- **Volúmenes que se quedan.** `down` no pasa `-v`, así que los `node_modules` anónimos se acumulan.

En el navegador:

- La vista previa de un agente se reutiliza por sesión y `--key`, y se llama «Preview · key».
- Nace en (0,0) y, al enfocarse, cierra todo lo que tengas abierto y se queda con la ventana.
- Guarda su `key`, pero nada la enseña. El modelo de la barra lateral agrupa los navegadores bajo su sesión, pero el componente los vuelve a aplanar.
- No hay pestañas y la página viva solo se ve con el panel enfocado.

**Propuesta:**

1. **Una imagen por proyecto.** Se construye una vez desde la raíz y se etiqueta por el hash del lockfile. `node_modules` va en un volumen por ese mismo hash, así que un worktree nuevo no construye nada.
2. **Dos alcances de servicio,** con un campo nuevo en `x-phantom` (p. ej. `scope: project | session`):
   - **`project`, «En vivo».** Una sola instancia en la carpeta del proyecto (la rama base), con el puerto que configuras una vez. Un `env up` desde cualquier worktree no levanta otra: devuelve la URL de la que ya corre. Si no corre, la levanta el host en la raíz o se la pide a Titi, que vive ahí.
   - **`session`, «Vista de la sesión».** La misma imagen montando el worktree, con el puerto que asigna el host y un nombre estable, `<sesión>.<proyecto>.localhost` (Chromium resuelve `*.localhost` sin DNS). Nace al abrir su vista y se apaga al cerrar o integrar la sesión, o tras un rato sin que nadie la mire.
3. **Varias a la vez.** Cada vista es un navegador con el chip de su sesión. «Comparar» abre hasta cuatro en rejilla, con la misma ruta y la navegación sincronizada, y «En vivo» como referencia. Hay un tope de vistas vivas (propuesta: 4); al pasarlo, la más vieja se duerme.
4. **Enlace entre tarea y navegador.** El dato ya existe: el host guarda el `owner` al levantar, `card` sale de `x-phantom` y la vista de un agente lleva su sesión y su `key`. Falta enseñarlo. En el lienzo se ve así:
   - un chip «de <sesión>» en la cabecera del navegador;
   - una línea fina hasta el nodo de su sesión, al pasar el cursor o al seleccionar;
   - una fila «Vista previa» en la sesión (levantando, lista o dormida) que lleva al navegador.

Los puntos 1 y 2, la asignación de puertos y el proxy son de `phantom-workspace` y de su skill de entorno, que todavía enseña puertos fijos. Aquí se diseñan el 3 y el 4.

## 5. Notas, imágenes y grupos (acordado el 2026-12-03)

- **Notas.** Son objetos del lienzo, opacos (plano `surface`) y en Markdown. Hoy en la app son texto plano y su placeholder promete «contexto», pero el host nunca lee la nota y ningún agente la recibe. Además, borrar una nota la pierde.
  - Pueden ir sueltas o colgadas de una sesión. Colgada, se mueve con su sesión, lleva una línea fina hasta su nodo y entra en el contexto de esa sesión.
  - Una nota suelta la puede leer Titi.
  - Pasar una nota a una terminal (soltarla encima o con `@nota` en el campo) queda para una segunda fase.
- **Imágenes pegadas.** Van donde está el cursor:
  - en el lienzo, como nodo de imagen;
  - en el campo de Phantom o de una sesión, como adjunto en miniatura;
  - sobre una sesión, como contexto de esa sesión.

  La app ya pega en el lienzo bajo el puntero: imágenes, videos, enlaces o, si no es nada de eso, una nota. También tiene referencias con nota y fuente (`canvas add-image`, `add-site`, `board`), así que es la misma pieza. Lo que no existe es pegar imágenes en el chat o en la terminal: hoy una captura pegada no llega a ninguna sesión.
- **Grupos.** Son marcos con título, como en Figma o Miro, y se pliegan a un chip.
  - En la app ya existen como zonas (`canvas zone`, `arrange --zones`).
  - Su vocabulario de color (`iris`, `mint`, `amber`, `rose`, `slate`) no es el de los ocho tonos del sistema, así que hay que unificarlo. Además, hoy las cinco se pintan del mismo gris (`src/canvas-ui.css`).
  - Hoy hay tres formas de agrupar que se pisan: zonas (en el espacio), misiones (por lógica, con chip y diálogo) y espacios (páginas). El rediseño debería dejar una: el grupo es la misión dibujada, y los espacios siguen siendo páginas.

## 6. Titi organizadora: cuatro niveles

**Ver · Sugerir · Con tu sí · Sola.** El registro de comandos ya tiene la semilla: `confirm` (ADR 0007). Se propone generalizarlo como `autonomy` en `CommandSpec`. Así cada paso de Titi sabe si lo enseña, lo propone, te lo pide o lo hace.

| Verbo de Titi | Herramienta real | Nivel por defecto |
| --- | --- | --- |
| Agrupar por tipo, rama o estado | `canvas arrange --zones` | Sugerir con vista previa (`--dry-run`); aplicar, con tu sí |
| Marcar una zona sin mover nada | `canvas zone` | Sola |
| Ocultar o mostrar paneles | `canvas hide` / `show` | Sola |
| Responder o cerrar un comentario ya resuelto | `canvas reply` / `resolve` | Sola |
| Encargar el arreglo de un comentario | `canvas review` | Con tu sí |
| Encargar trabajo | `agent handoff`, `phantom create` / `run` | Con tu sí (gasta) |
| Detener un proceso o una sesión | `agent stop`, `session.stop` | Con tu sí |
| Quitar ramas ya integradas | `branches clean` | Sola |
| Integrar | `agent merge` / `branches integrate` | Con tu sí, siempre por el controlador |
| Archivar una sesión | `session.archive` | Con tu sí |

## 7. Inventario por superficie

«App» es lo que hay hoy en `phantom-workspace` y «Rediseño», lo que hay en este repo.

### Ajustes

| Qué | App | Rediseño | Falta |
| --- | --- | --- | --- |
| Ventana de ajustes | Ocho categorías: Agentes, Git e integración, Apariencia, Voz, Teléfono, Conexiones, Datos y respaldo, Avanzado. Borrador con «Descartar / Guardar». Se abre de tres maneras. | Nada | La ventana entera, con una sola entrada. |
| Agentes | Proveedores (detección, plan y % de uso, habilitar), motor por área (Chats, Encargos, Tareas, Juez), relevo por cuota, shell y conexión con Phantom. | Uso de proveedores al pie de Phantom | Todo lo demás. |
| Apariencia | Tamaño, fondo (marea, brasa, liso, ascii o imagen), seis acentos propios, Titi y su presencia, pulso, concentración y retícula. No tiene claro y oscuro. | Decidido: claro y oscuro como par, color del proyecto en lugar de acentos, densidad holgada o compacta | Llevar a ajustes lo decidido y retirar los acentos y fondos de V3. |
| Voz | Idioma, vocabulario, correcciones, motor y proveedor, pausas y VAD, `npm run setup:voice`. | `VoiceAura`, `useVoice` | La sección. |
| Teléfono | Pasarela Android (QR, dispositivos, permisos por capacidad) y, anidado dentro de ella, el emparejamiento por navegador. | Nada | Un solo emparejamiento. |
| Conexiones | Bitácora de videos y Convenciones (solo si ya está lista). No hay sección de plugins: el centro de plugins redirige aquí. | Nada | Plugins como sección propia. |
| Datos y respaldo | Exportar (con o sin historial), importar (reemplaza todo) y carpeta de datos. | Nada | La sección. |
| Avanzado | Cerrar la ventana, detener todo y salir, versión y JSON crudo. | Nada | La sección. |
| Atajos | Modal aparte, editable y con detección de conflictos. | Registro de comandos con atajos sin conflicto (ADR 0007) | Atajos como sección de ajustes, leyendo el registro. |
| Avisos | No existe. | Nada | Sección nueva (§3). |
| Claves sin interfaz | Rutas de los proveedores, modelos de voz, audio nativo, GPU, tiempo límite del harness, contexto de Docker y ruteo. | Nada | Llevarlas a «Avanzado» o a su sección. |

### Lienzo

| Qué | App | Rediseño | Falta |
| --- | --- | --- | --- |
| Sesión (terminal y chat) | Tarjeta de mapa, terminal enfocada y chat; bandas de zoom; ×1,5 de presupuesto. | `SessionNode`: chat y terminal, tres bandas, un solo estado | Xterm real, Markdown e imágenes en el hilo, adjuntos en el campo. |
| Navegador | Atrás, adelante, recargar, URL, abrir fuera, lector y comentarios. Sin pestañas. Las vistas de agentes salen por `--key` (§4). | Solo el comando `canvas.browser` (B) | El nodo entero (§4). |
| Nota | Texto plano que no llega a ningún agente. | Solo el comando `canvas.note` (N) | El nodo entero (§5). |
| Imagen y referencia | Imagen, video y enlace con «por qué». Revisión de video con marcas, versiones y comentarios con tiempo. | Nada | El nodo de imagen; la revisión de video puede esperar. |
| Comentarios | Herramienta C: pin sobre un panel o sobre el lienzo, hilo con «Resolver», entrega a un agente o a @phantom. | Comentarios por línea en `ReviewSheet` | El pin y el hilo del lienzo, con la misma pieza que los de la hoja de revisión. |
| Cambios | Panel de diff de 720 px a la derecha de la sesión. | `ReviewSheet` | Hecho: la hoja lo sustituye. |
| Grupos | Zonas, misiones y espacios (§5). | Nada | Marco con título, plegable, de los ocho tonos. |
| Procesos | «Proceso: …» se ve como una terminal más y nada dice quién lo lanzó. | Nada | Fila en la sesión que lo lanzó y nodo con puerto y estado. |
| Hubs | Trabajo, Git, Entorno, Contexto y Automatizar: paneles con pestañas. | `Canvas` + `TaskNode` (grafo de tareas) | Decidir si vuelven como paneles o se reparten entre Phantom, la barra superior y el lienzo. |
| Paneles de plugins | «Conectar X» hasta que se conecta. | `EmptyState` | Aplicar el estado vacío común. |
| Espacios | Selector con búsqueda y Alt+1-9. | Nada (la barra superior lleva proyecto y zoom) | El selector, en la barra superior. |
| Barra del lienzo | Seleccionar V, Mano H, Comentario C, zoom, minimapa y ayuda. | `TopBar` con zoom y menú de vista | Herramientas V, H y C y el minimapa. |

### Avisos

| Qué | App | Rediseño | Falta |
| --- | --- | --- | --- |
| En la ventana | Toasts (3 como máximo, 1 por sesión, 6,5 s); campana por sesión con sonido propio; muesca de actividad; bandeja con «Pendientes», «En curso» y «Hoy»; burbujas de Titi; marcadores de borde. | La línea de Phantom, «Te esperan», `Toast` y `AttentionIndicators` | Un solo canal (§3): Phantom interrumpe, «Te esperan» guarda y Titi resume. |
| Fuera de la ventana | Aviso del sistema solo para permisos y globales; más de 3 se agrupan; insignia y bandeja. | Nada | Que la insignia cuente solo lo que avisa. |
| Preferencias | No existen. | Nada | No molestar, resumen, historial y la sección de ajustes. |

### Orquestación

| Qué | App | Rediseño | Falta |
| --- | --- | --- | --- |
| Organizadora | Cuatro piezas (§1): orquestador de integración, chat «Phantom», Bandeja global y la mascota. | Phantom, la isla: avisos, conversación, pasos del registro, «Te esperan», uso de proveedores | Que sea una sola, con niveles (§6) y resumen (§3). |
| Incorporaciones | Cola con plan de solo lectura; reintentar, retirar y configurar. `plan`, `order`, `note`, `reject` y `merge` existen, pero solo para el orquestador. | `integration` en el estado de la sesión (en cola, conflicto, integrada) | La cola como superficie de Titi: orden, nota, integrar y rechazar, con tu sí. |
| Fases | Tira de «Plan» y «Cola» de solo lectura; editarlas solo desde la CLI. `PlanPhases.jsx` solo se usa en stories. | `plan` de la sesión | Ver y mover fases desde la sesión. |
| Subagentes | Lista viva de 12 por terminal y árbol de trazas; en el chat, como partes del mensaje. | `AgentPart` en el hilo | Mostrarlos en la propia sesión, no en un tablero aparte. |
| Tareas y cards con hijos | Hasta 16 hijos; el tablero «Agentes» con el árbol de encargos. | `SessionRun` (fase, ronda, checks, hijos, presupuesto, bloqueo), `DelegationPart` y el grafo de tareas | El árbol completo de una sesión: subagentes, tareas, hijos, procesos y servicios. |
| Procesos | «Proceso: …»; «Procesos vivos» en Entorno. «Corriendo» significa que la shell vive, no el comando. | Nada | El proceso con el estado de su comando, puerto y dueño. |
| Servicios (Docker) | Entorno → Docker, «De una terminal»; la interfaz no puede levantar nada. | Nada | §4. |
| Encargos entre proyectos | `agent handoff`, solo para agentes. | Nada | Ver de dónde vino un encargo y adónde fue. |
| Ramas y worktrees | Radar de ramas con conflictos previstos; las filas en «HEAD separado» no admiten ninguna acción. | Nada | El radar, separando ramas de restos de corridas. |
| Eventos y trazas | Solo la salud de la entrega y el historial de trazas. | Nada | Un historial legible para «¿qué pasó mientras no estaba?». |

### Inconsistencias que el rediseño tiene que cerrar

1. **Cabeceras:** cada superficie lleva la suya: panel, zona, inspector, ajustes, popovers, sitios, hilos, lector, pestañas de hub, barra del navegador y barra de la terminal. Se propone una sola anatomía, la de `SessionNode`.
2. **Cerrar o borrar:** solo la terminal tiene X. La terminal se oculta y todo lo demás se borra, notas incluidas.
3. **Botones:** al menos siete clases distintas. En el rediseño, `Button` e `IconButton`.
4. **Nombres de color:** zonas, acentos, el grafo del repositorio y la terminal usan cuatro vocabularios. En el rediseño, los ocho tonos del sistema y el color del proyecto.
5. **Palabras de estado:** paneles, agentes, cards, avisos, CSS, procesos y ajustes usan juegos distintos. En el rediseño, `sessionState` y `Status`.
6. **Ajustes partidos:** la apariencia se guarda por visor y lo demás en el host; hay dos emparejamientos del teléfono.
7. **Vista lejana:** solo sesiones y chats cambian de contenido; lo demás se encoge. En el rediseño, toda pieza del lienzo responde a las tres bandas.
8. **Tamaños y sitio:** la interfaz, el host y la CLI usan medidas por defecto distintas, y las vistas de agentes nacen en (0,0).

## 8. Orden propuesto en este repo

1. **Titi organizadora y avisos.** Un ADR con la cadena (§1), los niveles (§6) y las reglas de avisos (§3). Añadir `autonomy` al registro de comandos. Una story, «Titi organiza», con los datos de esta prueba: agrupar, resolver comentarios, cerrar lo que sobra y el resumen al volver. Va primero porque decide cómo se comporta todo lo demás.
2. **Los objetos del lienzo con una sola anatomía:** navegador (chip de sesión, estado de la vista, «Comparar»), nota (Markdown, suelta o colgada), imagen y grupo (marco plegable). Comparten cabecera, bandas y menú con `SessionNode`.
3. **Procesos y subdelegación:** el árbol dentro de la sesión, con subagentes, tareas y cards con sus hijos, procesos y servicios, y su línea en Phantom.
4. **Ajustes:** las ocho secciones de hoy más Avisos y Atajos, y Plugins como sección propia.
5. **Radar e integración:** la cola de incorporaciones como superficie de Titi y las ramas separadas de los restos de corridas.

## 9. Fuera de este repo

**`phantom-workspace`:**

- **Previews (§4):**
  - servicios con alcance `project` que corren en la raíz;
  - asignación de puertos y proxy `*.localhost`;
  - enseñar el `owner` que ya se guarda;
  - detectar la URL aunque el puerto no sea el 80 o el 443;
  - detectar los puertos de procesos lanzados desde worktrees;
  - `down -v`.
- **La cadena (§1):** los siete huecos, empezando por la suscripción del orquestador en modo chat, `ORCH_CARD` y el hook `Notification`.
- **Arreglos sueltos:**
  - las vistas de agentes nacen en (0,0) y roban el foco;
  - las cinco zonas se pintan del mismo gris;
  - la insignia cuenta lo que nunca avisa;
  - la revisión de video la rechaza el host (`review` no está en `NODE_TYPES`);
  - `arrange --by` no admite sesión ni misión.

**`harness_engineer`:** una retención de artefactos que quite los worktrees de cada corrida (`git worktree remove` y `prune`).

**Ahora mismo:** el `docker run` del puerto 6066 (`Storybook revisión visor`) sigue vivo, aunque su rama ya se integró.

## 10. Experimentos (2026-12-04)

Con el visto bueno de Carlos. Los datos salen del diario real del host; las pruebas en vivo se hicieron en el lienzo de este proyecto.

- **Avisos** (1000 eventos, 48 h, 127 sesiones y cards en 5 proyectos):
  - Si cada cambio avisara, serían 530 avisos, 11 por hora. 195 son idas y vueltas `review → working` de menos de 5 min, es decir, fines de turno.
  - Con las reglas del §3 (20 s de asiento, uno por sesión, sube solo lo que no se resuelve abajo) quedan 19 interrupciones, 0,4 por hora. Con 60 s de asiento, 14.
  - **Regla nueva.** «Te esperan» llegaría a 84 entradas, porque `review` nunca se limpia cuando una sesión se cierra. Hace falta que caduque: lo cerrado o integrado sale de la lista y pasa al resumen.
  - **Regla nueva.** La misma sesión volvió a interrumpir 3 veces en menos de 10 min. Hace falta una pausa por sesión.
  - El 39 % de los eventos trae un id por título.
  - El host entregó 377 eventos a agentes, juntó 243, escaló 20 y dejó 44 sin destino. En este proyecto, el chat principal recibió 2 y escaló 14: nadie los atendió.
- **Docker:**
  - Hay 7 contenedores vivos. Los 5 de este proyecto vienen de worktrees cuyas ramas ya se integraron, y 4 de ellos sirven 0 historias: son vistas zombis que gastan unos 715 MB de RAM.
  - Las imágenes comparten capas (cada una añade unos 2 MB), así que el disco no es el problema: lo son los contenedores que se quedan y los puertos inventados.
- **Subdominios:**
  - `*.localhost` resuelve sin configurar nada. Un proxy de prueba en un solo puerto (6100) enruta por subdominio, y el websocket de Vite conecta a través de él.
  - El navegador de la app abre `8a588e2d.refactor.localhost:6100` con las 294 historias en la barra, pero la vista previa de Storybook rechaza un nombre distinto de `localhost` hasta configurar `allowedHosts` o `--host`. Falta probar ese ajuste.
- **Navegador:** las dos vistas de agente nacieron en (0,0), una encima de la otra, y con el título «Preview · key», sin sesión.
- **Verbos de Titi:**
  - Funcionan `zone`, `move`, `rename`, `hide`, `comment`, `reply` y `resolve`.
  - El host no comprueba el dueño al detener un proceso: cualquier terminal del proyecto puede detener cualquiera. Para Titi es poder; para un trabajador, un riesgo.
  - Los servicios de compose de otro worktree no los puede bajar nadie más que su dueño.
