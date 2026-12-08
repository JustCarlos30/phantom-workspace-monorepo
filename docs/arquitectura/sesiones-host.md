---
sources: [packages/ui/src/patterns/session/SessionNode.tsx, apps/desktop/src/main/host-rpc.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/main/session-host.ts, apps/desktop/src/shared/session.ts, apps/desktop/src/renderer/data/session-ops.ts, apps/desktop/src/renderer/mesa/session/useSessionDesk.tsx, apps/desktop/src/renderer/mesa/session/model.ts, packages/ui/src/patterns/session/ModelPicker.tsx, apps/desktop/src/main/index.ts, apps/desktop/src/main/task-record.ts, apps/desktop/src/main/task-review.ts, apps/desktop/src/shared/workspace.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/workspace.ts, apps/desktop/src/renderer/data/session-adapter.ts, apps/desktop/src/renderer/data/source.ts, apps/desktop/src/renderer/mesa/Mesa.tsx, apps/desktop/src/renderer/mesa/TaskInspector.tsx, packages/ui/src/patterns/mesa/commands.ts, apps/desktop/src/renderer/data/delegations.ts]
---
# Sesiones del host y recorrido real de la mesa

<!-- 2026-12-07: `main/index.ts`, `preload/index.ts` y `Mesa.tsx` ganaron los enganches del navegador de agentes (navegador-agentes.md); las sesiones del host no cambiaron. -->
<!-- 2026-12-07: `main/workspace.ts`, `main/index.ts`, `shared/workspace.ts`, `preload/index.ts`, `data/workspace.ts`, `data/source.ts` y `Mesa.tsx` ganaron los comentarios del lienzo, «Pegar aquí» y los controles de espacios (lienzo-seleccion-comentarios.md); lo que este documento explica no cambió. -->

## Qué es

La app nueva conecta el proyecto y las conversaciones del host actual por su socket local, conforme al ADR 0009. Las tareas siguen llegando del harness por MCP HTTP. Esta primera vertical permite abrir un proyecto Git, crear una conversación Claude, enviar un pedido, ejecutar una tarea registrada y leer su evidencia y parche desde Electron.

## Diagrama

```mermaid
flowchart LR
  Mesa[Mesa y TaskInspector] -- "órdenes async / fotos con revisión" --> P[preload]
  P -- "IPC validado" --> W[WorkspaceController]
  W -- "RPC JSON por host.sock" --> Host[host actual]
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
4. Los eventos `chat.update`, `state.changed` y `tool.status` agrupan la relectura. El host puede enviar deltas de conversación; esta primera versión relee `chat.get` y aplica fotos completas ordenadas.
5. La tarea registrada por el agente aparece por el feed del harness. «Ver tarea» abre la ficha; «Ejecutar tarea» y las demás acciones de la ficha envían `phantom.control` al host (`WorkspaceController.controlTask`), que conserva política, presupuesto y ownership del controlador.
6. `completed` viene del registro del harness. La ficha no lo deduce del fin del chat ni del proceso. «Ver los cambios» lee el parche guardado en el recibo y no incorpora ni descarta archivos.
7. Tras cada relectura de sesiones, el main pide `chat.models` con una sesión de cada proveedor presente (`claude`, `codex`, `opencode`) sin frenar la foto. Guarda solo los ids, 5 min por proveedor; si el host falla, ese proveedor queda sin catálogo y se reintenta al minuto.
8. Elegir modelo o esfuerzo envía `chat.configure` (`model`, o `reasoning` para el esfuerzo). El nodo no cambia por su cuenta: muestra lo que devuelve `chat.get` (`model` pedido, `meta.model` observado y `reasoning[proveedor]`).
9a. Encargos a Phantom en el hilo. En la misma relectura `SessionHost.observe` pide `phantom.controllers` (una llamada por proyecto; `tool.status` ya dispara la relectura) y agrupa por `origin.nodeId` los controladores `run`: de cada uno solo cruzan `id`, `taskId`, `status`, fechas, modelo pedido y error (`side.delegations`). En el renderer, `data/delegations.ts` los cruza con la tarea del feed del harness (objetivo, carril, estado) y pone una tarjeta «Delegó en Phantom» (`DelegationPart`) al final de la respuesta que estaba en curso cuando se pidió. Sin la tarea en el feed queda una nota con el id, no una tarjeta con datos supuestos. Límites: el host conserva los controladores activos y los 8 cerrados más recientes del proyecto, así que los encargos viejos dejan de verse; los tramos en vivo de la tarjeta (ejecución, verificación, juez) necesitan `session.run`, que la app aún no rellena: la tarjeta dice qué se delegó y cómo acabó. Un encargo lanzado desde la ficha de la tarea no tiene `origin` y no aparece en ningún hilo.
9. Sesión completa. Cada relectura del proyecto llama a `SessionHost.observe`: toma `sessionDefaults` del documento del proyecto, lee `agent.traces.list` (una llamada por proyecto; el evento `agent.traces.changed` también relanza la relectura) y refresca `providers.list` cada 5 min sin esperar por él. La foto lleva `extras` (proveedores, detalle de catálogos, permisos predeterminados) y cada sesión su `side` (plan, relevo, archivada, agentes).
10. Órdenes fuera del turno (`workspace:session-action`, validadas con `sessionActionSchema`): renombrar (`node.update` con `title`), archivar y restaurar (`node.update` con `data.hidden`, enviando el `data` vigente), enviar ya o reanudar la cola (`chat.queue.send`), sacar un mensaje para editarlo (`chat.queue.remove`, que devuelve su texto), conversación nueva (`chat.clear`), compactar (`chat.compact`), continuar con resumen (`chat.continue`, solo Codex) y volver al modelo o esfuerzo predeterminado (`chat.configure` con `null`). `workspace:session-defaults` guarda los permisos con los que nacen las sesiones (`workspace.update`).
11. El agente se elige en una sesión sin conversación: el control de bienvenida envía `chat.configure` con `provider`. `workspace:create-session` también admite el proveedor. Solo se ofrecen los que `providers.list` da como habilitados y con CLI.
12. Una sesión archivada sigue en el host con su conversación; la fuente la saca de la lista del lienzo y la lleva a `SessionsView.archived`. Se restaura desde «Archivadas (N)» (menú de cualquier sesión o lienzo vacío).
13. Cerrar una sesión llama a `terminal.close`; el host termina el PTY de su copia, detiene su turno, quita el nodo y retira el worktree si no se pierde nada. (`node.remove` falla con ese PTY en marcha.) Cerrar Electron solo cierra sus conexiones: no apaga el daemon compartido.

## Límites y trampas

- Con el host apagado, el aviso ofrece «Iniciar host» solo si su unidad de systemd de usuario está instalada; la app nunca lo lanza (`docs/arquitectura/escritorio.md`, ADR 0018).
- Se requiere un repositorio Git: `open()` resuelve su raíz con `gitRoot` antes de tocar nada y, si la carpeta no lo es, falla con «… no es un repositorio Git. Phantom abre repositorios: ejecuta `git init`…» sin cambiar de proyecto. Un repositorio sin commits se abre (la rama sale de `symbolic-ref`). El host es una contraparte externa existente, no se carga su implementación dentro de Electron.
- Socket: `PHANTOM_HOST_SOCKET`; por defecto `<PHANTOM_WORKSPACE_HOME o XDG_STATE_HOME/phantom-workspace>/host.sock`. Si el host no está, se informa el error; el cliente no crea un daemon detached.
- Harness: `PHANTOM_HOME`/XDG como antes. `PHANTOM_DESKTOP_DATA` permite separar el perfil de Electron.
- El host usa `streaming` como estado de respuesta, mientras las tareas del harness usan `running`. El esfuerzo de la UI se envía al host como `reasoning`.
- El catálogo se pide por proveedor, no por sesión: el host lo calcula con la carpeta de trabajo del nodo, así que dos sesiones del mismo proveedor en carpetas con configuración distinta comparten la lista de la primera. Si el proveedor está deshabilitado por la política del host o su CLI no lista modelos, no hay selector de modelo: no se inventa una lista.
- `ModelCatalogs` lleva solo ids; las `variants` de OpenCode van en `extras.catalogs` y son el esfuerzo que se ofrece para el modelo elegido (sin modelo elegido o sin variantes, no hay control). Si `chat.models` falla, `extras.catalogs[proveedor].error` trae el motivo literal y el nodo lo dice junto al modelo. No pasan los grupos ni se puede escribir un modelo fuera de la lista. El host rechaza cambiar modelo o esfuerzo con el turno en marcha: los dos controles se deshabilitan.
- Lo que el host no publica y por eso no se pinta: imágenes como parte del mensaje, tareas/procesos/servicios en el árbol (solo plan y subagentes de las trazas) y la espera por cuota (`quota.queue` va por tarea y es un evento sin foto). De la cuota solo se pinta un relevo ya hecho (`node.data.relay.status === 'done'`).
- `chat.compact` responde al terminar y puede tardar más que el tope del RPC (30 s): la orden espera 1,5 s por un rechazo inmediato y después el avance llega por `chat.get` (`operation: 'compact'`). Un fallo tardío queda en `compactions` del host: `chat.get` lo trae (el main solo deja cruzar `id`, `status`, `error` y las fechas), `compactionFailure` toma la última si acabó en `error` y el hilo lo dice al final («No se pudo compactar el contexto…») hasta que hay un mensaje posterior al fallo. Una compactación cancelada no se anuncia.
- Permisos predeterminados del proyecto: se eligen en Ajustes → Agentes → «Sesiones de <proyecto>» (`setSessionDefaults`, `extras.defaultPermissionMode`; ver [ajustes.md](ajustes.md)). Valen para las sesiones que se creen después.
- El borrador de cada sesión vive en memoria de la ventana (`useSessionDesk`): sobrevive a que el nodo se desmonte, no a recargar la app.
- Esta vertical conecta chats y tareas directas. Los objetos del lienzo sí están conectados ([objetos-lienzo.md](objetos-lienzo.md)). La terminal (PTY/xterm) está en [terminal.md](terminal.md); los ajustes están en [ajustes.md](ajustes.md). La revisión e integración de sesiones está en [revision-sesiones.md](revision-sesiones.md). El contexto se lee del harness: [contexto.md](contexto.md). La conversación principal de Phantom (`phantom:<proyecto>`) y los avisos de todos los proyectos van por un segundo enlace al host: ver [coordinador.md](coordinador.md).
- Una sesión nueva nace con worktree y rama propios porque `createSession` le abre una terminal en el host (`terminal.create`), que deja una shell viva por sesión. Las sesiones creadas antes no tienen copia y su conversación corre en la carpeta del proyecto. Coste y alternativas: [sesion-worktree.md](sesion-worktree.md).
- `WorkspaceController` ignora los `chat.update` de `phantom:*`: esa conversación no es una sesión del lienzo y la lee `main/coordinator.ts`. Los nodos `terminal` sin proveedor de chat son PTY y los lleva `main/terminals.ts` (ver [terminal.md](terminal.md)); `SessionNode` recibe su xterm por `terminalView`.
- La revisión de una tarea es histórica y de texto: hasta 512 KiB, sin symlinks ni salida del directorio del run. No vuelve a ejecutar los checks ni afirma que el workspace actual siga idéntico al snapshot. La cabecera identifica la rama del proyecto abierto, no una rama hija deducida.
- Las conversaciones del proyecto se releen completas y de forma secuencial. El recorrido está acreditado funcionalmente; todavía no es un presupuesto de rendimiento con cientos de sesiones.

## Cómo verificarlo

- `npm run verify`: contratos de IPC, RPC con socket real, estados, proyección, parser de diff y lectura acotada. `test/workspace-models.test.mjs` cubre el catálogo por proveedor y `chat.configure` contra un socket real; `test/session-adapter.test.mjs` y `test/session-host.test.mjs`, el adaptador (cada parte), el menú y las órdenes de la sesión completa.
- `PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e`: recorrido real en Electron, con host y MCP aislados. Ver [pruebas-electron.md](pruebas-electron.md).
