# Inventario y faltantes del rediseño

> **Histórico (marcado el 2026-12-07):** foto del 2026-12-03; varias rutas y nombres ya no existen. No se mantiene: consulta el código y los ADR vigentes.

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

- **Sube solo lo que el nivel no puede resolver.** Cada bloqueo ya dice quién lo resuelve (`BlockerAutonomy` en `packages/ui/src/patterns/session/model.ts`: `auto`, `orchestrator`, `ask_user`, `human`). Lo `auto` se queda en la subtarea, lo `orchestrator` llega a la terminal, y solo `ask_user` y `human` llegan a Titi. Titi decide si te interrumpe (§3).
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

1. **Se avisa un estado, no un evento.** Los avisos salen de `sessionState`, que ya es la única deducción, y leen su `notice` y nada más (ADR 0008). `needsYou` solo pinta el tono.
2. **Tiempo de asiento.** Un estado tiene que durar antes de avisar (propuesta: 20 s). Un `working → review → working` dentro de ese margen no existe para ti.
3. **Un aviso por sesión.** El nuevo sustituye al anterior y no se apilan, como ya hace la línea de Phantom.
4. **Tres alturas:**
   - **Interrumpe** (`interrupt`): permiso, pregunta o credencial, y el bloqueo que solo tú resuelves (`human`). Sale en la línea de Phantom con la cara de Titi. Sonido o aviso del sistema solo si la ventana no tiene foco.
   - **Espera sin interrumpir** (`waits`): para revisar, sin avances, en bucle, un fallo con reintento y terminó sin que lo vieras. Van a «Te esperan».
   - **Resumen:** lo que terminó, lo que se integró y lo que se arregló solo. Titi lo cuenta al volver tras un rato fuera (propuesta: 10 min) o cuando se lo pides.
5. **Nunca avisa de lo que miras:** ni de la sesión con foco ni de aquella a la que le hablas.
6. **Lo que el nivel de abajo resuelve no sube** (§1). `auto` y `orchestrator` solo llegan a ti si caducan (propuesta: 15 min sin resolverse); entonces suben como «Sin avances».
7. **Título legible siempre.** Sin título, se usa la rama o la carpeta; nunca un id.

**Decidido con Carlos (2026-12-03):**

- Solo interrumpe lo que bloquea a una sesión y únicamente tú destrabas: un permiso, una credencial o una pregunta.
- «Para revisar» sigue en amarillo en la lista, pero no interrumpe.
- Los eventos de subagentes, tareas y procesos cuelgan de la sesión que los lanzó. Nunca llegan sueltos: con 50 terminales abiertas, solo se ve la sesión.

**Estados que faltan.** La barra lateral llama «En reposo» a todo lo que no esté en `BUSY` (`phantom-workspace`, `src/hooks/sidebarModel.mjs:158`). Por eso se ven igual una sesión que espera a su tarea, una atorada y una que ya terminó. El harness emite `run.idle` y `run.loop_suspected` desde el 2026-12-03, pero la app solo los enseña dentro de la vista de la corrida (`src/hooks/run-progress-view.mjs`). Faltan cuatro estados en `sessionState`:

| Estado | Cuándo | ¿Sube a ti? |
| --- | --- | --- |
| Esperando a «tarea» | Su turno terminó, pero una tarea, card o proceso suyo sigue corriendo | No |
| Sin actividad | Debería estar trabajando y lleva N min sin eventos (`run.idle`, o la terminal sin salida) | No. Pasado el tope de la regla 6, «Sin avances», sin interrumpir |
| En bucle | Repite las mismas llamadas (`run.loop_suspected`) | Espera sin interrumpir, en «Te esperan», con «Ver» |
| Pendiente de cerrar | Dejó una tarea para revisar, bloqueada o con cambios sin registrar, y ya no hace nada | No: va al resumen de Titi como deber pendiente |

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

**En este repo ya (2026-12-04):** el servicio `vista` de `compose.yaml`. Es el mismo Storybook, pero en un puerto libre del host, con `app_protocol: http` y ciclo `ephemeral`. Varias sesiones levantan el suyo a la vez con `env up vista`, y la app detecta la URL y abre el panel. Probado: puerto 32772, 440 entradas, y la historia y `preview.ts` responden 200. `storybook` sigue en 6006.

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
  - Hoy hay tres formas de agrupar que se pisan: zonas (en el espacio), misiones (por lógica, con chip y diálogo) y espacios (páginas). El rediseño debería dejar una: el grupo es la misión dibujada, y los espacios siguen siendo páginas. **Decidido el 2026-12-04:** zonas y misiones son una sola cosa, el grupo (`DESIGN.md`, «Tres decisiones»).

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
| Conexiones | Bitácora de videos y Convenciones (solo si ya está lista). No hay sección de plugins: el centro de plugins redirige aquí. | Nada | La sección. Plugins queda fuera por ahora (decidido el 2026-12-03). |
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
| Grupos | Zonas, misiones y espacios (§5). | Nada | Marco con título, plegable, de los ocho tonos. Su título es la misión (decidido el 2026-12-04). |
| Procesos | «Proceso: …» se ve como una terminal más y nada dice quién lo lanzó. | Nada | Fila en la sesión que lo lanzó y nodo con puerto y estado. |
| Hubs | Trabajo, Git, Entorno, Contexto y Automatizar: paneles con pestañas. | `Canvas` + `TaskNode` (grafo de tareas) | Decidido el 2026-12-04: no vuelven como paneles, se reparten entre la sesión, Phantom, la barra superior y hojas (`DESIGN.md`, «Tres decisiones»). |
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
| Incorporaciones | Cola con plan de solo lectura; reintentar, retirar y configurar. `plan`, `order`, `note`, `reject` y `merge` existen, pero solo para el orquestador. | `integration` en el estado de la sesión (en cola, conflicto, integrada) | Decidido el 2026-12-04: la cola se queda como mecanismo del controlador, sin pestaña ni orquestador aparte. La lleva Titi y se ve en la sesión y en «Te esperan». |
| Fases | Tira de «Plan» y «Cola» de solo lectura; editarlas solo desde la CLI. `PlanPhases.jsx` solo se usa en stories. | `plan` de la sesión | Ver y mover fases desde la sesión. |
| Subagentes | Lista viva de 12 por terminal y árbol de trazas; en el chat, como partes del mensaje. | `AgentPart` en el hilo | Mostrarlos en la propia sesión, no en un tablero aparte. |
| Tareas y cards con hijos | Hasta 16 hijos; el tablero «Agentes» con el árbol de encargos. | `SessionRun` (fase, ronda, checks, hijos, presupuesto, bloqueo), `DelegationPart` y el grafo de tareas | El árbol completo de una sesión: subagentes, tareas, hijos, procesos y servicios. |
| Procesos | «Proceso: …»; «Procesos vivos» en Entorno. «Corriendo» significa que la shell vive, no el comando. | Nada | El proceso con el estado de su comando, puerto y dueño. |
| Servicios (Docker) | Entorno → Docker, «De una terminal»; la interfaz no puede levantar nada. | Nada | §4. |
| Encargos entre proyectos | `agent handoff`, solo para agentes. | Nada | Ver de dónde vino un encargo y adónde fue. |
| Ramas y worktrees | Radar de ramas con conflictos previstos; las filas en «HEAD separado» no admiten ninguna acción. | Nada | Descartado (2026-12-03): cada sesión ya enseña los archivos que toca. Solo queda que Titi distinga ramas de restos de corridas al limpiar. |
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

Actualizado con las decisiones de Carlos del 2026-12-03:

1. **Titi organizadora y avisos.** Un ADR con la cadena (§1), los niveles (§6), las reglas de avisos y los estados que faltan (§3), y el vocabulario de delegación (§11). Añadir `autonomy` al registro de comandos para que Titi actúe desde la barra sin cambiar de carpeta. Una story, «Titi organiza», con los datos de la prueba: agrupar, resolver comentarios, cerrar lo que sobra, los deberes pendientes y el resumen al volver. Va primero porque decide cómo se comporta todo lo demás.
2. **Los objetos del lienzo con una sola anatomía:** navegador (chip de sesión, estado de la vista, «Comparar»), nota (Markdown, suelta o colgada), imagen y grupo (marco plegable). Cada uno lleva sus comentarios. Comparten cabecera, bandas y menú con `SessionNode`.
3. **Procesos y subdelegación:** el árbol dentro de la sesión, con subagentes, tareas y cards con sus hijos, procesos y servicios, y su línea en Phantom.
4. **Ajustes:** las ocho secciones de hoy más Avisos y Atajos. Plugins queda fuera por ahora.
5. **Espacios y minimapa:** el selector de espacios en la barra superior y el minimapa en la barra del lienzo.

Las ocho inconsistencias se cierran a medida que entra cada pieza. El radar de ramas se descarta. La cola de integración se queda como mecanismo y la lleva Titi (decidido el 2026-12-04).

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

**`harness_engineer`:**

- una retención de artefactos que quite los worktrees de cada corrida (`git worktree remove` y `prune`);
- la doctrina de delegación (§11), cuando Carlos la cierre.

**`phantom-mobile`:** pasarla al nuevo sistema de diseño (decidido el 2026-12-03, después de la app).

**Ya resuelto (2026-12-04):** se cerró el Storybook del puerto 6006 (worktree `8a588e2d`). Su `healthcheck` decía «healthy», pero su worktree ya no tenía `.storybook/` (§10).

## 10. Experimentos (2026-12-03)

Con el visto bueno de Carlos. Los datos salen del diario real del host; las pruebas en vivo se hicieron en el lienzo de este proyecto. Los scripts están en `research/experimentos/` y se repiten con los comandos del §13.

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
  - Con el sí de Carlos se cerraron los cuatro zombis (6066, 6056, 6036 y 6016).
  - El de 6006 también está roto: su `healthcheck` (`wget --spider /`) responde, pero su worktree perdió `.storybook/` y `/.storybook/preview.ts` da 404. Ver si una vista está sana exige pedir una historia, no solo la portada ni el índice.
- **Subdominios:**
  - `*.localhost` resuelve sin configurar nada. Un proxy de prueba en un solo puerto (6100) enruta por subdominio.
  - **Funciona sin tocar la configuración.** Un Storybook de esta rama, detrás del proxy, pinta la historia en `rama.refactor.localhost:6100`. El script arranca con `-h 0.0.0.0` y, en ese caso, Storybook ya abre el control de host de Vite (`allowedHosts = true`). Además, el proxy reescribe el `Host`.
  - El error que pedía `allowedHosts` engañaba: Storybook lo enseña siempre que la vista previa falla en un nombre distinto de `localhost`. La causa real era que los worktrees de esas vistas ya no tienen archivos.
  - El websocket de Vite conectó a través del proxy con el Storybook de 6006, pero falló una vez con el recién arrancado. Hay que repetir la prueba en el proxy definitivo.
- **Navegador:** las dos vistas de agente nacieron en (0,0), una encima de la otra, y con el título «Preview · key», sin sesión.
- **Verbos de Titi:**
  - Funcionan `zone`, `move`, `rename`, `hide`, `comment`, `reply` y `resolve`.
  - El host no comprueba el dueño al detener un proceso: cualquier terminal del proyecto puede detener cualquiera. Para Titi es poder; para un trabajador, un riesgo.
  - Los servicios de compose de otro worktree no los puede bajar nadie más que su dueño.

## 11. Qué es un phantom y cuándo delegar (propuesta, 2026-12-03)

Hoy la app llama «phantom» a lo que el harness llama tarea. Hay tres formas de delegar y se distinguen por dónde corren:

| Forma | Dónde vive | Qué recibe | Qué puede tocar | Cómo se verifica | Si cierras la terminal |
| --- | --- | --- | --- | --- | --- |
| Subagente (`Agent`) | Dentro del mismo proceso de Claude de la sesión | Un encargo; devuelve un resumen | La carpeta de la sesión, con sus permisos | No se verifica | Muere con ella |
| Tarea del harness (`phantom create` + `agent run`) | En un proceso aparte. El host lanza un controlador, y este arranca en frío un Claude Code (`claude -p`) u OpenCode nuevo | Un contrato: objetivo, archivos, checks y presupuesto | Solo los archivos del contrato y sin shell. Los hijos de una card van en su propio worktree | Checks que corre el controlador y, si toca, un juez | Sigue: es del host |
| Encargo (`agent handoff`) | En otra terminal interactiva, de otro proyecto o carpeta | Un brief | Lo que esa sesión decida | Lo que esa sesión decida | Sigue |

- **Vocabulario.** En la interfaz, «phantom» pasa a llamarse «tarea»: un agente aparte con una misión y un contrato. Una card es una tarea con hijos. «Subagente» queda para lo que vive dentro de la sesión, y «encargo» para lo que va a otra terminal. «Phantom» sigue siendo el nombre del producto y del harness.
- **Carriles.** Deciden cuánta ceremonia paga un cambio (`RISK_LANES.md` del harness):
  - `live`: sin ejecutor. La sesión edita y luego registra, y solo corren los checks baratos.
  - `direct`: una tarea con un ejecutor.
  - `coordinated`: una card con hijos en paralelo sobre archivos separados, con integración y juez.
  - `inspect`: solo lectura.
- **Por decidir.** Carlos quiere que todo se delegue para verlo en tiempo real. El harness acordó lo contrario el 2026-12-03: delegar requiere una razón y lo normal es trabajar inline (`RISK_LANES.md`, C11). El motivo es que cada tarea paga un ejecutor en frío: 61 s de mediana por ronda y 460 s por hijo de card. La propuesta separa las dos cosas: **todo visible, no todo delegado**.
  - Lo que la sesión hace inline se ve por sus hooks.
  - Lo que delega se ve por los eventos de la tarea, colgado de su sesión.

## 12. Skills: cómo se propaga lo aprendido

Phantom Workspace es un ADE, un entorno de desarrollo agéntico (`PRODUCT.md`). Ningún agente lee un documento como este por su cuenta: lo aprendido solo llega a las demás sesiones si vive en una skill o en las instrucciones de arranque. Hay dos canales:

- **Toolkit del harness** (`harness_engineer/toolkit/`): cualquier agente lo resuelve por el MCP `phantom`, en cualquier proyecto.
- **Skills de la app** (`phantom-workspace/skills/`) **e instrucciones de arranque** (`host/agent-policy.mjs`): llegan a cada terminal que abre la app.

Ejemplo de lo que pasa sin skill: desde el 2026-12-03 el harness admite clasificar por riesgo, pero ni `card.prepare` ni las instrucciones de arranque lo enseñan, y ninguna tarea está clasificada (0 de 1959).

| Qué se aprendió | Dónde se enseña | Proyecto | Estado |
| --- | --- | --- | --- |
| Subagente, tarea y encargo; cuándo delegar; todo visible, no todo delegado (§11) | Skill `phantom` («Efficient orchestration») y `card.prepare` («Plan y ruteo») | harness_engineer | Encargado el 2026-12-03 |
| Deberes del orquestador: seguir cada tarea hasta cerrarla, apagar lo que lanza y clasificar por riesgo | Las mismas skills y las instrucciones de arranque | harness_engineer y phantom-workspace | Encargado el 2026-12-03 |
| Previews: nada de `docker run` a mano en puertos inventados; una vista está sana si sirve una página real; se apaga lo que se levanta (§4 y §10) | `phantom-entorno` | phantom-workspace | Encargado el 2026-12-03 |
| Organizar: solo suben los bloqueos; los estados nuevos, los verbos con su nivel, el resumen y la medición (§3, §6 y §13) | Skill nueva `phantom-organizar`, para Titi | phantom-workspace | Encargado el 2026-12-03 |
| Usar el sistema de diseño al migrar la app y `phantom-mobile` | Skill del sistema de diseño | Este repo | Cuando empiece la migración |

## 13. Medir

Cada número tiene su comando, para repetirlo y ver si mejora. Línea base del 2026-12-03 (avisos: ventana de 48 h, 1000 eventos):

| Qué | Base | Hacia dónde | Cómo se mide |
| --- | --- | --- | --- |
| Interrupciones por hora | 11 sin reglas; 0,4 con las del §3 | Bajar | `node research/experimentos/avisos.mjs` |
| Eventos con un id por título | 39 % | 0 | El mismo |
| Eventos sin destino | 44 | 0 | El mismo (`entregaDelHost`) |
| Pico de «Te esperan» | 81 entradas, porque nada caduca | Que quepa en una vista | `node research/experimentos/te-esperan.mjs` |
| Deberes sin cerrar | 77 tareas de más de un día: 52 bloqueadas (hasta 16 días), 23 sin correr y 2 en recuperación. Por repositorio: harness_engineer 18, phantom-workspace 18, taller-videos 13, Ya_Cayo 12 y este repo 5 | 0 | `node research/experimentos/deberes.mjs` |
| Objetivos no logrados | 161 de 705 en la última semana, con 10,2 M de tokens | Bajar | `phantom board --since FECHA` |
| Mediana por ronda del agente | 57 s; 388 s por hijo de card | Bajar con los carriles | El mismo |
| Tareas clasificadas por riesgo | 0 de 1959 | Todas | El mismo, sección «Clasificación» |
| Storybooks zombis | 5 de 5 en este proyecto; los 5 se cerraron (el de 6006, el 2026-12-04) | 0 | `docker ps` y pedir una historia en cada puerto |
| Tareas que expiraría `phantom expire --older-than 7d` | 14 (13 bloqueadas y 1 sin correr) | 0 | `phantom expire --older-than 7d --dry-run` |
| Worktrees de corridas sin quitar | 303 carpetas `child-*` e `integration` | 0 al cerrar la corrida | Contarlas en `~/.local/state/phantom/artifacts` |

**Primera medición con los carriles (2026-12-04, 00:40).** Desde el 3 de diciembre el harness tiene los carriles y los eventos de progreso (`RISK_LANES.md`, C11 y C12):

| Qué | Antes | Desde el 3 de diciembre |
| --- | --- | --- |
| Tareas bloqueadas | 5 de 75 el 2 de diciembre, todas de este repo | 1 de 80: la card de «Cadena y avisos» |
| Objetivos logrados | 544 de 705 en la semana (77 %) | 71 de 73 (97 %) |
| Mediana de la fase del agente | 57 s por ronda | 37,5 s |
| Hijo de card, de que se crea a que cierra | 388 s | 74 s de mediana (13 hijos en 3 cards) |
| Cambios por el carril `live`, sin llamar al modelo | 20 de 75 (27 %) el 2 de diciembre | 38 de 56 (68 %) el 3 de diciembre |
| Tareas clasificadas por riesgo | 0 de 1959 | 4 de 1983 |

- La card de «Arreglos sueltos» corrió sus 4 hijos en paralelo y cerró en 2 min 37 s.
- La card de «Cadena y avisos» se bloqueó a las 00:36. Sus 6 hijos pasaron, pero la verificación conjunta (suite y build) falló al juntarlos. El harness no mezcló nada y dejó las entregas aisladas: prefiere bloquear a integrar algo roto.
- El gasto se queda en la décima parte del presupuesto (mediana 0,11): los presupuestos se pueden ajustar.
- La clasificación por riesgo no se mueve porque las skills que la enseñan aún no están integradas ni propagadas (§12).
- Lo que frenó estuvo fuera del harness: el sí de Carlos, que Previews todavía espera; el tope de 5 encargos por hora desde una misma sesión; y «Titi organiza», que tardó unos 10 min en dar su primera señal y la dio con un id por título.
- Cómo se repite: `phantom board --since 2026-12-03` y `phantom list --json`, agrupando por día de creación.

## 14. Plan en marcha (2026-12-04)

Carlos aprobó lanzar todo lo necesario para cumplir este inventario. La terminal «Organizadora · plan del inventario» lleva el plan, y sus etapas están en la tira de fases. Estos frentes corren en paralelo, cada uno en su propia terminal:

| Frente | Proyecto | Cómo | Estado (2026-12-04, 10:20) |
| --- | --- | --- | --- |
| Titi organiza: ADR, `autonomy` y estados (§8, paso 1) | Este repo | Encargo «Titi organiza: ADR, estados y autonomía» | En main (`a0096f7`): ADR 0008, `autonomy`, cuatro estados y la story. Su seguimiento, «avisos por notice y tres arreglos», también (`1646cc6`) |
| Storybook por sesión (`vista`, §4) | Este repo | Tarea `task_ccd4c5ee`, commit `1c53daa` | Probado y en main (`874a3fd`) |
| Cadena de sesiones y avisos (§1 y §3) | phantom-workspace | Encargo «Cadena de sesiones y avisos» | Bloqueada: falló su verificación conjunta, probablemente por la prueba inestable `test/video-review.test.mjs:84`, que falló y pasó al reintentar otra integración. Basta con volver a verificar desde su terminal |
| Previews por sesión (§4) | phantom-workspace | Encargo «Previews: un Docker por proyecto y una vista por sesión» | Atorada desde las 00:10 en «Leyendo encargo»; casi seguro espera un permiso para leer fuera de su carpeta |
| Arreglos sueltos (§9) | phantom-workspace | Encargo «Arreglos sueltos: zonas, review, arrange y dueño de procesos» | En main (`ec33182`), integrada desde la organizadora |
| Retención de worktrees y «Sin cerrar» (§9 y §13) | harness_engineer | Encargo «Retención de worktrees de corridas y «Sin cerrar» en el tablero» | En main del harness (`405b8b8`), integrada desde la organizadora |
| Skills de delegación y deberes (§12) | harness_engineer | Rama `terminal-7db4e9a3` | En main del harness (`314f681`) |
| Skills de entorno y organizadora (§12) | phantom-workspace | Rama `terminal-5132ca7f` | En main (`ee845de`) |
| Pegar imágenes en el chat, la terminal y las sesiones (§5) | phantom-workspace | Encargo del mismo nombre | Bloqueada como la Cadena: falló su verificación conjunta (`task_bfaec9f5`) |
| Objetos del lienzo: navegador, nota e imagen (§8, paso 2) | Este repo | Encargo | En main (`e251f47`), con la cabecera común `NodeHead` (`9370f87`) |
| Grupo: la misión dibujada (§5) | Este repo | Encargo | En main (`72239ab`): el grupo es la misión (decidido el 2026-12-04) |
| Árbol de subdelegación (§8, paso 3) | Este repo | Encargo | En main (`fe976a9`) |
| Ajustes: las ocho secciones, Avisos y Atajos (§8, paso 4) | Este repo | Encargo | En main (`32e72c9`) |
| Espacios y minimapa (§8, paso 5) | Este repo | Encargo | En main (`529dcc0`) |

La organizadora terminó el 2026-12-04 a las 10:00, cuando Carlos tomó los encargos, y sus rondas se apagaron. Los encargos de diseño no tocan `DESIGN.md` ni este documento, para no chocar al integrar.

**Queda sin dueño desde entonces** (antes lo lanzaban las rondas):

- Pedirles a la Cadena (`task_acc4ee51`) y a Pegar imágenes (`task_bfaec9f5`) que vuelvan a verificar, y aprobarle a Previews su permiso, en sus terminales de phantom-workspace. Desde otro proyecto todavía no se le puede contestar a una sesión: eso lo trae Titi como única organizadora.
- La prueba inestable de revisión de video: encargada a phantom-workspace el 2026-12-04 a las 10:50.
- Titi como única organizadora, con la cola de encargos, cuando entre la Cadena.
- Las notas como contexto de su sesión, en la app: el nodo de nota ya está en main.
- Propagar las skills, ya integradas en los dos repos: reinstalar el harness global, `phantom install --target claude --user` y un release de la app.
- Limpiar los worktrees viejos de corridas con `phantom artifacts-prune --dry-run` y luego sin `--dry-run`, cuando se propague la retención, que ya está en main del harness.
- Volver a medir el §13 cuando entren la cadena y la retención.
- Pasar a `DESIGN.md` lo que decidieron los encargos de diseño, desde el MDX de cada patrón.
- Decidir cómo llega el sistema de diseño a la app; después, la migración por partes y `phantom-mobile`.

**Quién integra.** Carlos desde la app, o una sesión cuando él se lo pide, siempre por el controlador (`branches integrate`, con sus checks). Las herramientas MCP de los agentes solo dan `branches status`, pero el controlador acepta la llamada desde la terminal: el 2026-12-04 la organizadora integró desde aquí las ramas de la app y del harness, con `npm test`. Cuando Titi lleve la cola (decidido el 2026-12-04), integrará ella. En phantom-workspace y harness_engineer, Incorporaciones está activo: lo listo pasa por su cola y por `npm test`. En este repo no hay checks de integración configurados.

Faltaban en el primer lanzamiento y dependen de otro frente:

- **Titi como única organizadora en la app:** absorbe al orquestador de integración, al chat «Phantom» y a la Bandeja (§1). El ADR 0008 ya está en main; se lanza cuando entre «Cadena de sesiones y avisos», que toca los mismos archivos del host.
- **Las notas como contexto de su sesión** (§5): van después del nodo de nota.
- **La interfaz de la app en el sistema de diseño:** el rediseño en sí. Va pieza a pieza, a medida que cada una queda lista aquí.
- **Volver a medir** (§13) cuando entren la cadena de avisos y la retención.
- **Una cola de encargos para Titi:** el host admite como mucho 5 encargos por hora desde una misma sesión (`phantom-workspace`, `host/handoffs.mjs:68`). Una organizadora que reparte trabajo necesita encolar el resto en vez de fallar. Va en el mismo encargo que «Titi como única organizadora».
- **Cómo llega el sistema de diseño a la app:** el paquete `phantom-design-system` es privado y no tiene `exports`, y la app no lo usa. Las dos van con React 19.3.1 y TypeScript 7; la app es JSX (135 archivos) con Vite 7, y este repo usa Vite 8. Sin esto, la migración no tiene camino. Lo decide Carlos.
- **Los hubs** (Trabajo, Git, Entorno, Contexto y Automatizar) se reparten (decidido el 2026-12-04, §7). Cada pestaña sale de la app cuando llega su sustituto.

Después, en orden:

1. Integrar con el sí de Carlos. En este repo ya entraron esta rama, «Titi organiza» y su seguimiento.
2. Propagar las skills: reinstalar el harness y sacar un release de la app.
3. Los objetos del lienzo, Ajustes, Espacios y minimapa, en paralelo con `env up vista`: en main desde las 10:18.
4. El árbol de subdelegación: en main desde las 10:13.
5. `phantom-mobile`.

**Decidido el 2026-12-04** (Carlos lo delegó; se revierte con su palabra): la cola de integración se queda como mecanismo y la lleva Titi; zonas y misiones son una sola cosa, el grupo; y los hubs se reparten. El detalle está en `DESIGN.md`, «Tres decisiones».
