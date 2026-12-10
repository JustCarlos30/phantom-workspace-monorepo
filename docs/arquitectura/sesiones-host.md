---
sources: [packages/ui/src/patterns/session/SessionNode.tsx, apps/desktop/src/main/session-title.ts, apps/desktop/test/session-title.test.mjs, apps/desktop/src/main/host-rpc.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/main/session-host.ts, apps/desktop/src/main/chat-feed.ts, apps/desktop/src/shared/workspace-delta.ts, apps/desktop/src/renderer/mesa/cells.ts, apps/desktop/src/renderer/mesa/stable.ts, apps/desktop/src/shared/session.ts, apps/desktop/src/renderer/data/session-ops.ts, apps/desktop/src/renderer/mesa/session/useSessionDesk.tsx, apps/desktop/src/renderer/mesa/session/model.ts, packages/ui/src/patterns/session/ModelPicker.tsx, apps/desktop/src/main/index.ts, apps/desktop/src/main/task-record.ts, apps/desktop/src/main/task-review.ts, apps/desktop/src/shared/workspace.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/workspace.ts, apps/desktop/src/renderer/data/session-adapter.ts, apps/desktop/src/renderer/data/source.ts, apps/desktop/src/renderer/mesa/Mesa.tsx, apps/desktop/src/renderer/mesa/TaskInspector.tsx, packages/ui/src/patterns/mesa/commands.ts, apps/desktop/src/renderer/data/delegations.ts, apps/desktop/src/main/context-guard.ts]
---
# Sesiones del host y recorrido real de la mesa

<!-- 2026-12-10: tope de contexto de 140k con curva y compactación automática (`main/context-guard.ts`). -->
<!-- 2026-12-07: `main/index.ts`, `preload/index.ts` y `Mesa.tsx` ganaron los enganches del navegador de agentes (navegador-agentes.md); las sesiones del host no cambiaron. -->
<!-- 2026-12-07: `main/workspace.ts`, `main/index.ts`, `shared/workspace.ts`, `preload/index.ts`, `data/workspace.ts`, `data/source.ts` y `Mesa.tsx` ganaron los comentarios del lienzo, «Pegar aquí» y los controles de espacios (lienzo-seleccion-comentarios.md); lo que este documento explica no cambió. -->

## Qué es

La app nueva conecta el proyecto y las conversaciones del host actual por su socket local, conforme al ADR 0009. Las tareas siguen llegando del harness por MCP HTTP. Esta primera vertical permite abrir un proyecto Git, crear una conversación Claude, enviar un pedido, ejecutar una tarea registrada y leer su evidencia y parche desde Electron.

## Diagrama

```mermaid
flowchart LR
  Mesa[Mesa y TaskInspector] -- "órdenes async" --> P[preload]
  P -- "IPC validado" --> W[WorkspaceController]
  W -- "foto entera al conectar,<br/>después workspace:delta" --> P
  P -- "incrementos; la fuente recompone la foto" --> Mesa
  W -- "RPC JSON por host.sock" --> Host[host actual]
  Host -- "chat.update (mensajes y deltas)" --> Feed[ChatFeed]
  Feed -- "conversaciones al día, sin releer" --> W
  Host -- "chat y control de procesos" --> Agent[CLI del agente]
  W -- "proyecto seleccionado" --> H[connectHarness]
  H -- "MCP HTTP: tareas y replay" --> Harness[harness]
  P -- "ficha / revisión" --> Evidence[proyección y lector acotado]
  Evidence -- "recibo del run" --> Files[parche en artifacts]
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Transporte al host | `main/host-rpc.ts` | Correlaciona peticiones, limita mensajes y tiempos, reintenta conexiones y rechaza operaciones de resultado ambiguo sin repetirlas. |
| Proyecto y sesiones | `main/workspace.ts` | Valida respuestas del host, abre la raíz Git, crea sesiones canónicas y traduce órdenes al RPC público del host. |
| IPC | `main/index.ts`, `preload/index.ts` | Solo acepta frames propios. Expone operaciones concretas, no un `invoke` genérico, comandos de shell ni lectura arbitraria de archivos. Los canales `voice:*` del dictado son aparte: [voz.md](voz.md). `workspace:open-project` cambia de proyecto por id; la ruta sale de lo que el host listó. |
| Conversaciones al día | `main/chat-feed.ts` | `ChatFeed`: guarda cada conversación y le aplica los `chat.update` del host (mensajes enteros por id y deltas de texto con su revisión), sin releer. Conserva la identidad de los mensajes y partes que no cambian. Devuelve `reload` cuando no puede seguir (reinicio, cambio de proveedor, delta sin base). |
| Incrementos por IPC | `shared/workspace-delta.ts` | `snapshotDelta` (main) compara la foto enviada con la nueva por identidad y manda solo campos, sesiones, mensajes y partes que cambiaron; `applyWorkspaceDelta` (ventana) recompone la foto y devuelve `null` si el incremento no encaja con la que tiene. |
| Identidad estable en la mesa | `renderer/mesa/cells.ts`, `renderer/mesa/stable.ts` | `createCells` guarda el elemento de cada nodo de sesión mientras sus dependencias sean las mismas; `useStable` conserva listas y contextos que dicen lo mismo. `cellStats` cuenta construcciones por sesión para las pruebas. |
| Documentos | `shared/workspace.ts` | Foto con revisión, proyecto, estado del host, conversaciones y catálogos de modelos por proveedor. No contiene credenciales del host. |
| Modelo y esfuerzo | `main/workspace.ts`, `patterns/session/SessionNode.tsx` | El main lee `chat.models` por proveedor y lo publica en la foto; el nodo ofrece dos menús, modelo y esfuerzo, con lo elegido marcado. |
| Adaptador | `renderer/data/session-adapter.ts`, `renderer/data/workspace.ts` | `toSession` convierte chat a Session (puro, en su archivo): partes del hilo (texto, razonamiento, herramienta con líneas cambiadas, subagente, permiso, pregunta), error/hora/uso del turno, medidor de contexto y coste, cola en pausa, compactación, plan y relevo. La fuente informa desconexiones y descarta fotos antiguas. Los estados desconocidos no se convierten en permisos pendientes. |
| Ficha | `main/task-record.ts`, `mesa/TaskInspector.tsx` | Proyección validada de la tarea del cache MCP; muestra checks, consumo y resultado reales, las entregas hijas de una card y las acciones que la tarea admite. Detalle en [acciones-tarea.md](acciones-tarea.md). |
| Revisión de tarea | `main/task-review.ts` | Lee únicamente el parche del run dentro de artifacts y convierte el diff a líneas de ReviewSheet de solo lectura. |
| Revisión de sesión | `main/session-review.ts` | Cambios reales de una sesión, descartar, registrar e integrar su rama: ver [revision-sesiones.md](revision-sesiones.md). `WorkspaceController.link()` le presta el socket y el proyecto abierto. |
| Objetos del lienzo | `main/canvas-objects.ts`, `main/workspace.ts` | Notas, imágenes, navegadores y grupos como nodos del host; detalle en [objetos-lienzo.md](objetos-lienzo.md). |
| Sesión completa (main) | `main/session-host.ts`, `shared/session.ts` | `SessionHost`: proveedores disponibles (`providers.list`), variantes o motivo de fallo de cada catálogo, permisos predeterminados del proyecto, lo que cuelga del nodo (`plan`, `relay`, `hidden`), trazas (`agent.traces.list`) y las órdenes fuera del turno. No conoce a Electron. |
| Sesión completa (mesa) | `renderer/data/session-ops.ts`, `mesa/session/` | `sessionsView` (extras, árboles, archivadas) y `useSessionDesk`: menú «Más» del nodo, comandos `session.rename/archive/resume`, diálogos, cola y borradores por sesión. `Mesa.tsx` solo lo engancha. |
| Selector de modelo | `patterns/session/ModelPicker.tsx` | Menú hasta 12 modelos; buscador a partir de ahí. Siempre ofrece «Predeterminado del proveedor». |
| Cierre accesible | `patterns/mesa/commands.ts` | `session.close` vive también en el menú de la fila, independientemente del zoom del lienzo. |
| Hojas del host | `main/env.ts`, `main/repo.ts` | Entorno e Historial usan el segundo enlace (`coordinatorLink`) y los canales `env:*` y `repo:*`; `HostRpc.request` admite un tiempo de espera por petición (30 s por defecto) porque `docker.action` puede tardar hasta 120 s en el host. Se abren con los comandos `environment.open` e `history.open`: ver [hojas-entorno-historial.md](hojas-entorno-historial.md). |

## Flujos

1. El main conecta el socket y abre `PHANTOM_WORKSPACE` o la raíz Git del arranque. El host devuelve la identidad del proyecto; la rama se consulta a Git.
2. Al seleccionar otra carpeta, una época invalida lecturas anteriores y cambia la conexión MCP. Una conexión antigua no puede publicar tareas sobre el proyecto nuevo.
3. `createSession` pide `node.create` al host (con la caja y el espacio que le da el layout: [layout-mesa.md](layout-mesa.md)), conserva su UUID real y, en ese nodo, pide `terminal.create`: con eso el host le da worktree y rama propios ([sesion-worktree.md](sesion-worktree.md)). Enviar, detener, configurar y contestar preguntas/permisos son promesas de RPC; los cambios de conversación llegan por fotos del host, no por mensajes inventados en React.
4. Eventos del host. Un `chat.update` se aplica en memoria (`ChatFeed.apply`) y no cuesta ninguna llamada: la foto se publica agrupada a 30 ms. Solo si no se puede seguir (`reset`, otro proveedor, delta sin su base, o un evento que llega mientras se lee esa conversación) se pide `chat.get` de esa conversación. El evento también trae `compactions` (el resultado de compactar). Lo que los eventos no traen se lee aparte: al empezar o acabar una operación (`operation`: compactar, continuar) se pide el `chat.get` de esa conversación, porque puede cambiar el hilo entero, y al acabar un turno se lee el estado (encargos a Phantom). Una conversación sigue marcada «leyéndose» hasta que su respuesta se carga: un evento que llegue entre la respuesta y la carga hace que se vuelva a leer. `state.changed` pide un `state.get` y relee únicamente las conversaciones cuyo `node.data` cambió (de ahí salen modelo, esfuerzo y modo); `tool.status` y `agent.traces.changed` añaden `agent.traces.list`. Al abrir, al reconectar y con `refresh()` se lee todo, con hasta 8 `chat.get` a la vez (el tope del host por conexión). Las lecturas van en serie entre sí y una foto de nodos anterior a una escritura de objeto se descarta, como antes.
4b. Del main a la ventana viaja un incremento (`workspace:delta`) con la revisión de la foto sobre la que se aplica. La fuente (`data/workspace.ts`) recompone la foto en el renderer —el puente copia los objetos, así que ahí es donde se conserva la identidad—, ignora incrementos viejos y, si uno no encaja, pide la foto entera (`workspace:snapshot`). Una sesión que no cambió es el mismo objeto `Session` de una foto a otra, y sus mensajes y partes también.
4c. En la mesa, el nodo de una sesión solo se vuelve a construir si cambia algo suyo (`cells` en `Mesa.tsx`); los contextos que envuelven el lienzo (comandos, objetos) no cambian por una foto que solo trae texto, y los mensajes y filas del hilo son `memo`.
5. La tarea registrada por el agente aparece por el feed del harness. «Ver tarea» abre la ficha; «Ejecutar tarea» y las demás acciones de la ficha envían `phantom.control` al host (`WorkspaceController.controlTask`), que conserva política, presupuesto y ownership del controlador.
6. `completed` viene del registro del harness. La ficha no lo deduce del fin del chat ni del proceso. «Ver los cambios» lee el parche guardado en el recibo y no incorpora ni descarta archivos.
7. Tras cada relectura de sesiones, el main pide `chat.models` con una sesión de cada proveedor presente (`claude`, `codex`, `opencode`) sin frenar la foto. Guarda solo los ids, 5 min por proveedor; si el host falla, ese proveedor queda sin catálogo y se reintenta al minuto.
8. Elegir modelo o esfuerzo envía `chat.configure` (`model`, o `reasoning` para el esfuerzo). El nodo no cambia por su cuenta: muestra lo que devuelve `chat.get` (`model` pedido, `meta.model` observado y `reasoning[proveedor]`).
9a. Encargos a Phantom en el hilo. En cada lectura del estado `SessionHost.observe` pide `phantom.controllers` (una llamada por proyecto; la disparan `state.changed`, `tool.status` y el fin de un turno, no cada trozo de texto) y agrupa por `origin.nodeId` los controladores `run`: de cada uno solo cruzan `id`, `taskId`, `status`, fechas, modelo pedido y error (`side.delegations`). En el renderer, `data/delegations.ts` los cruza con la tarea del feed del harness (objetivo, carril, estado) y pone una tarjeta «Delegó en Phantom» (`DelegationPart`) al final de la respuesta que estaba en curso cuando se pidió. Sin la tarea en el feed queda una nota con el id, no una tarjeta con datos supuestos. Límites: el host conserva los controladores activos y los 8 cerrados más recientes del proyecto, así que los encargos viejos dejan de verse; los tramos en vivo de la tarjeta (ejecución, verificación, juez) necesitan `session.run`, que la app aún no rellena: la tarjeta dice qué se delegó y cómo acabó. Un encargo lanzado desde la ficha de la tarea no tiene `origin` y no aparece en ningún hilo.
9. Sesión completa. Cada lectura del estado del proyecto llama a `SessionHost.observe`: toma `sessionDefaults` del documento del proyecto, lee `agent.traces.list` solo cuando toca (al abrir, con `refresh()` y con `tool.status` o `agent.traces.changed`; una llamada por proyecto) y refresca `providers.list` cada 5 min sin esperar por él. La foto lleva `extras` (proveedores, detalle de catálogos, permisos predeterminados) y cada sesión su `side` (plan, relevo, archivada, agentes).
10. Órdenes fuera del turno (`workspace:session-action`, validadas con `sessionActionSchema`): renombrar (`node.update` con `title`), archivar y restaurar (`node.update` con `data.hidden`, enviando el `data` vigente), enviar ya o reanudar la cola (`chat.queue.send`), sacar un mensaje para editarlo (`chat.queue.remove`, que devuelve su texto), conversación nueva (`chat.clear`), compactar (`chat.compact`), continuar con resumen (`chat.continue`, solo Codex) y volver al modelo o esfuerzo predeterminado (`chat.configure` con `null`). `workspace:session-defaults` guarda los permisos con los que nacen las sesiones (`workspace.update`).
11. El agente se elige en una sesión sin conversación: el control de bienvenida envía `chat.configure` con `provider`. `workspace:create-session` también admite el proveedor. Solo se ofrecen los que `providers.list` da como habilitados y con CLI. Sin proveedor pedido, `createSession` usa el motor de chats de los ajustes del host si está habilitado y, si no, el primer proveedor habilitado (`chatProviderOf` en `main/settings.ts`); sin lectura del host, Claude.
12. **Título de una sesión nueva.** Con el primer mensaje de una sesión que sigue en «Nueva sesión», `nameSession` pide un título corto a un modelo ligero en una llamada de una sola vez (30 s, mensaje por stdin, `cwd` temporal) y lo guarda con `node.update`. El generador depende del proveedor de la sesión (`titleRunnerFor` en `main/session-title.ts`): Claude Code → `claude -p --model haiku --tools ''`; OpenCode → `opencode run --pure -m <modelo ligero>` (el de Ajustes › Modelos, `ModelsConfig.titleModel()`); Codex → Claude. Si el binario preferido no está (ENOENT) se usa el otro; un fallo del modelo no cambia de motor ni inventa un título.
13. Una sesión archivada sigue en el host con su conversación; la fuente la saca de la lista del lienzo y la lleva a `SessionsView.archived`. Se restaura desde «Archivadas (N)» (menú de cualquier sesión o lienzo vacío).
14. Cerrar una sesión llama a `terminal.close`; el host termina el PTY de su copia, detiene su turno, quita el nodo y retira el worktree si no se pierde nada. (`node.remove` falla con ese PTY en marcha.) Cerrar Electron solo cierra sus conexiones: no apaga el daemon compartido.

## Límites y trampas

- Con el host apagado, el aviso ofrece «Iniciar host» solo si su unidad de systemd de usuario está instalada; la app nunca lo lanza (`docs/arquitectura/escritorio.md`, ADR 0018).
- Se requiere un repositorio Git: `open()` resuelve su raíz con `gitRoot` antes de tocar nada y, si la carpeta no lo es, falla con «… no es un repositorio Git. Phantom abre repositorios: ejecuta `git init`…» sin cambiar de proyecto. Un repositorio sin commits se abre (la rama sale de `symbolic-ref`). El host es una contraparte externa existente, no se carga su implementación dentro de Electron.
- Socket: `PHANTOM_HOST_SOCKET`; por defecto `<PHANTOM_WORKSPACE_HOME o XDG_STATE_HOME/phantom-workspace>/host.sock`. Si el host no está, se informa el error; el cliente no crea un daemon detached.
- Harness: `PHANTOM_HOME`/XDG como antes. `PHANTOM_DESKTOP_DATA` permite separar el perfil de Electron.
- El host usa `streaming` como estado de respuesta, mientras las tareas del harness usan `running`. El esfuerzo de la UI se envía al host como `reasoning`.
- El catálogo se pide por proveedor, no por sesión: el host lo calcula con la carpeta de trabajo del nodo, así que dos sesiones del mismo proveedor en carpetas con configuración distinta comparten la lista de la primera. Si el proveedor está deshabilitado por la política del host o su CLI no lista modelos, no hay selector de modelo: no se inventa una lista.
- `ModelCatalogs` lleva solo ids; las `variants` de OpenCode van en `extras.catalogs` y son el esfuerzo que se ofrece para el modelo elegido (sin modelo elegido o sin variantes, no hay control). Si `chat.models` falla, `extras.catalogs[proveedor].error` trae el motivo literal y el nodo lo dice junto al modelo. No pasan los grupos ni se puede escribir un modelo fuera de la lista. El host rechaza cambiar modelo o esfuerzo con el turno en marcha: los dos controles se deshabilitan.
- Lo que el host no publica y por eso no se pinta: imágenes como parte del mensaje, tareas/procesos/servicios en el árbol (solo plan y subagentes de las trazas) y la espera por cuota (`quota.queue` va por tarea y es un evento sin foto). De la cuota solo se pinta un relevo ya hecho (`node.data.relay.status === 'done'`).
- **Tope de contexto (140k).** `main/context-guard.ts` (`ContextGuard`) mira cada conversación al publicar las sesiones (`sessionsNow`): guarda una muestra por cada `meta.contextTokens` nuevo (las últimas 240) y marca dónde empezó cada compactación (`operation: 'compact'`, manual o automática). La curva viaja en `SessionDocument.context` y la tarjeta la pinta junto al medidor, con la línea del tope; el medidor avisa desde 105k (`CONTEXT_WARN`) y se pone en amarillo al pasar 140k. Si un turno visto terminar en esta app deja el contexto por encima del tope, sin cola ni otra operación en curso, pide `chat.compact` con la misma orden que el botón, para cualquier proveedor. Abrir la app con una sesión ya larga no compacta; un rechazo del host se muestra en la tarjeta y no se repite con el mismo contexto: el siguiente turno lo vuelve a intentar.
- `chat.compact` responde al terminar y puede tardar más que el tope del RPC (30 s): la orden espera 1,5 s por un rechazo inmediato y después el avance llega por `chat.get` (`operation: 'compact'`). Un fallo tardío queda en `compactions` del host: `chat.get` lo trae (el main solo deja cruzar `id`, `status`, `error` y las fechas), `compactionFailure` toma la última si acabó en `error` y el hilo lo dice al final («No se pudo compactar el contexto…») hasta que hay un mensaje posterior al fallo. Una compactación cancelada no se anuncia.
- Permisos predeterminados del proyecto: se eligen en Ajustes → Agentes → «Sesiones de <proyecto>» (`setSessionDefaults`, `extras.defaultPermissionMode`; ver [ajustes.md](ajustes.md)). Valen para las sesiones que se creen después.
- El borrador de cada sesión vive en memoria de la ventana (`useSessionDesk`): sobrevive a que el nodo se desmonte, no a recargar la app.
- Esta vertical conecta chats y tareas directas. Los objetos del lienzo sí están conectados ([objetos-lienzo.md](objetos-lienzo.md)). La terminal (PTY/xterm) está en [terminal.md](terminal.md); los ajustes están en [ajustes.md](ajustes.md). La revisión e integración de sesiones está en [revision-sesiones.md](revision-sesiones.md). El contexto se lee del harness: [contexto.md](contexto.md). La conversación principal de Phantom (`phantom:<proyecto>`) y los avisos de todos los proyectos van por un segundo enlace al host: ver [coordinador.md](coordinador.md).
- Una sesión nueva nace con worktree y rama propios porque `createSession` le abre una terminal en el host (`terminal.create`), que deja una shell viva por sesión. Las sesiones creadas antes no tienen copia y su conversación corre en la carpeta del proyecto. Coste y alternativas: [sesion-worktree.md](sesion-worktree.md).
- `WorkspaceController` ignora los `chat.update` de `phantom:*`: esa conversación no es una sesión del lienzo y la lee `main/coordinator.ts`. Los nodos `terminal` sin proveedor de chat son PTY y los lleva `main/terminals.ts` (ver [terminal.md](terminal.md)); `SessionNode` recibe su xterm por `terminalView`.
- La revisión de una tarea es histórica y de texto: hasta 512 KiB, sin symlinks ni salida del directorio del run. No vuelve a ejecutar los checks ni afirma que el workspace actual siga idéntico al snapshot. La cabecera identifica la rama del proyecto abierto, no una rama hija deducida.
- Abrir un proyecto sigue leyendo todas sus conversaciones enteras y mandando la foto completa una vez por IPC: es lo que queda caro con muchas sesiones largas (ver Mediciones). Leer en paralelo no lo acorta de forma medible: el host atiende en un hilo.
- `refresh()` relee todo del host, pero si nada cambió no cruza nada por IPC ni cambia ninguna sesión.
- El ensamblado de incrementos vive en el renderer, no en el preload: `contextBridge` copia lo que cruza y perdería la identidad. `onUpdate` (fotos enteras) se conserva en la fuente para las pruebas y como compatibilidad.
- La mesa supone que mensajes y partes no se mutan: se sustituyen. Las cachés por identidad (`toMessage`, `toPart`, `pendingDecisions`, `deliveriesIn`, `cells`) dependen de eso.
- No hay virtualización del hilo: una sesión abierta monta todos sus mensajes. Con hilos de 40 mensajes no es lo que limita (ver Mediciones); con hilos mucho más largos habría que medirlo.

## Mediciones

Medido el 2026-12-07 en la máquina de desarrollo (Linux, Electron de la app), «antes» = `integracion/pendientes` en 5efd4a1, con los mismos bancos. Host real: solo lecturas a través de un filtro (`scripts/bench-sessions.mjs real`); sintético: host aislado con N sesiones de 40 mensajes (≈640 KB cada una) y un doble del CLI (`scripts/bench-host.mjs`). Los milisegundos varían de una corrida a otra (±20 %); llamadas y bytes son exactos.

Main y fuente (`node scripts/bench-sessions.mjs`):

| Escenario | Medida | Antes | Después |
| --- | --- | --- | --- |
| Host real (proyecto de 182 nodos, 2 conversaciones) | un `chat.update` | 5 RPC, 604 KB del host, 516 KB por IPC | 0 RPC, 0 KB |
| | streaming, 101 eventos | 255 RPC, 30,8 MB del host, 26,3 MB por IPC, 51 fotos | 0 RPC, 0,12 MB por IPC, 101 fotos |
| | `refresh()` | 89 ms, 687 KB por IPC | 67 ms, 0,8 KB por IPC |
| 50 sesiones | un `chat.update` | 52 RPC, 746 ms, 31,7 MB por IPC | 0 RPC, 16 ms |
| | streaming, 101 eventos | 364 RPC, 224 MB del host, 222 MB por IPC, 7 fotos en 5,6 s | 0 RPC, 0,13 MB por IPC, 101 fotos |
| | `refresh()` | 679 ms, 31,7 MB por IPC, 150 sesiones cambian de identidad | 329 ms, 0 KB, 0 sesiones |
| | abrir | 792 ms, 95 MB por IPC | 915 ms, 31,7 MB por IPC |
| 200 sesiones | un `chat.update` | 202 RPC, 1781 ms, 126,8 MB por IPC | 0 RPC, 13 ms |
| | streaming, 101 eventos | 404 RPC, 256 MB del host, 254 MB por IPC, 2 fotos en 5,8 s; main parado hasta 650 ms | 0 RPC, 0,13 MB por IPC, 101 fotos; main parado ≤5 ms |
| | `refresh()` | 2319 ms, 126,8 MB por IPC | 1734 ms, 0 KB |
| | abrir | 2052 ms, 380 MB por IPC | 1812 ms, 126,9 MB por IPC |

Lienzo en Electron (`node e2e/bench-canvas.mjs N`, ventana a la vista, 60 Hz):

| Sesiones | Escena | Antes: fps · p95 · peor fotograma · bloqueo | Después |
| --- | --- | --- | --- |
| 50 | vista general, reposo | 41 · 67 ms · 100 ms · 117 ms | 61 · 17 ms · 17 ms · 0 |
| 50 | vista general, desplazar | 60 · 18 ms · 33 ms · 0 | 60 · 17 ms · 22 ms · 0 |
| 50 | vista general, zoom | 53 · 33 ms · 50 ms · 10 ms | 60 · 17 ms · 17 ms · 0 |
| 50 | vista general, una sesión transmite | 49 · 67 ms · 117 ms · 479 ms | 60 · 17 ms · 33 ms · 0 |
| 50 | de cerca, transmite la sesión abierta | 11 · 164 ms · 1733 ms · 3310 ms | 59 · 17 ms · 50 ms · 10 ms |
| 50 | de cerca, transmite otra sesión | 10 · 117 ms · 2053 ms · 2074 ms | 51 · 33 ms · 150 ms · 130 ms |
| 200 | vista general, reposo | 12 · 200 ms · 367 ms · 1370 ms | 54 · 33 ms · 50 ms · 0 |
| 200 | vista general, desplazar | 21 · 117 ms · 217 ms · 953 ms | 38 · 55 ms · 73 ms · 13 ms |
| 200 | vista general, zoom | 44 · 50 ms · 118 ms · 122 ms | 54 · 33 ms · 50 ms · 16 ms |
| 200 | vista general, una sesión transmite | 50 · 17 ms · 534 ms · 614 ms | 53 · 33 ms · 67 ms · 42 ms |
| 200 | de cerca, desplazar | 53 · 21 ms · 187 ms · 3010 ms | 60 · 17 ms · 24 ms · 0 |
| 200 | de cerca, transmite la sesión abierta | 59 · 17 ms · 67 ms · 30 ms | 55 · 20 ms · 150 ms · 92 ms |
| 200 | de cerca, transmite otra sesión | 16 · 65 ms · 2670 ms · 7243 ms | 58 · 17 ms · 67 ms · 16 ms |

Una corrida por celda: sirven para el orden de magnitud, no para comparar diferencias pequeñas. «Bloqueo» es la suma de lo que cada tarea larga pasa de 50 ms. Con 200 sesiones, «antes» pinta pocas fotos durante la transmisión (el main tardaba unos 2 s en cada relectura): por eso algunas filas de «antes» parecen fluidas entre parones de 0,5 a 2,7 s, y por eso «de cerca, transmite la sesión abierta» no mejora en fps: antes casi no se pintaba el texto que llegaba. Tiempo hasta ver las sesiones en la barra al lanzar la app: 2,8 s → 1,5 s con 50 y 7,5 s → 6,3 s con 200.

Qué limitaba, según el perfil de CPU del renderer con 50 sesiones (2026-12-07): el 60 % del tiempo de cada foto era React recorriendo el árbol porque cambiaban los contextos de comandos y de objetos (`propagateParentContextChanges`), y después `pendingDecisions` recorriendo todos los mensajes de todas las sesiones en cada pintado. Lo que queda: desplazar la vista general con 200 nodos (38 fps) reconstruye los nodos cuya visibilidad o nivel de detalle cambia, y abrir el proyecto.

## Cómo verificarlo

- `npm run verify`: contratos de IPC, RPC con socket real, estados, proyección, parser de diff y lectura acotada. `test/workspace-models.test.mjs` cubre el catálogo por proveedor y `chat.configure` contra un socket real; `test/session-adapter.test.mjs` y `test/session-host.test.mjs`, el adaptador (cada parte), el menú y las órdenes de la sesión completa.
- Rendimiento, sin tiempos: `test/workspace-incremental.test.mjs` cuenta las llamadas al host por evento, lo que cruza por IPC y cuántas sesiones cambian de identidad; `test/chat-feed.test.mjs`, los deltas; `e2e/perf.spec.mjs`, que un turno en una sesión no reconstruye el nodo de las otras. Los bancos (`scripts/bench-sessions.mjs`, `e2e/bench-canvas.mjs`) dan las cifras de Mediciones y no corren en `verify`.
- `PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e`: recorrido real en Electron, con host y MCP aislados. Ver [pruebas-electron.md](pruebas-electron.md).
