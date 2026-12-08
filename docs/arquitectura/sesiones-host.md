---
sources: [packages/ui/src/patterns/session/SessionNode.tsx, apps/desktop/src/main/host-rpc.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/main/index.ts, apps/desktop/src/main/task-record.ts, apps/desktop/src/main/task-review.ts, apps/desktop/src/shared/workspace.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/workspace.ts, apps/desktop/src/renderer/data/session-adapter.ts, apps/desktop/src/renderer/data/source.ts, apps/desktop/src/renderer/mesa/Mesa.tsx, apps/desktop/src/renderer/mesa/TaskInspector.tsx, packages/ui/src/patterns/mesa/commands.ts]
---
# Sesiones del host y recorrido real de la mesa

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
| Adaptador | `renderer/data/session-adapter.ts`, `renderer/data/workspace.ts` | `toSession` convierte chat a Session (puro, en su archivo); la fuente informa desconexiones y descarta fotos antiguas. Los estados desconocidos no se convierten en permisos pendientes. |
| Ficha | `main/task-record.ts`, `mesa/TaskInspector.tsx` | Proyección validada de la tarea del cache MCP; muestra checks, consumo y resultado reales, las entregas hijas de una card y las acciones que la tarea admite. Detalle en [acciones-tarea.md](acciones-tarea.md). |
| Revisión de tarea | `main/task-review.ts` | Lee únicamente el parche del run dentro de artifacts y convierte el diff a líneas de ReviewSheet de solo lectura. |
| Revisión de sesión | `main/session-review.ts` | Cambios reales de una sesión, descartar, registrar e integrar su rama: ver [revision-sesiones.md](revision-sesiones.md). `WorkspaceController.link()` le presta el socket y el proyecto abierto. |
| Objetos del lienzo | `main/canvas-objects.ts`, `main/workspace.ts` | Notas, imágenes, navegadores y grupos como nodos del host; detalle en [objetos-lienzo.md](objetos-lienzo.md). |
| Cierre accesible | `patterns/mesa/commands.ts` | `session.close` vive también en el menú de la fila, independientemente del zoom del lienzo. |
| Hojas del host | `main/env.ts`, `main/repo.ts` | Entorno e Historial usan el segundo enlace (`coordinatorLink`) y los canales `env:*` y `repo:*`; `HostRpc.request` admite un tiempo de espera por petición (30 s por defecto) porque `docker.action` puede tardar hasta 120 s en el host. Se abren con los comandos `environment.open` e `history.open`: ver [hojas-entorno-historial.md](hojas-entorno-historial.md). |

## Flujos

1. El main conecta el socket y abre `PHANTOM_WORKSPACE` o la raíz Git del arranque. El host devuelve la identidad del proyecto; la rama se consulta a Git.
2. Al seleccionar otra carpeta, una época invalida lecturas anteriores y cambia la conexión MCP. Una conexión antigua no puede publicar tareas sobre el proyecto nuevo.
3. `createSession` pide `node.create` al host (con la caja y el espacio que le da el layout: [layout-mesa.md](layout-mesa.md)) y conserva su UUID real. Enviar, detener, configurar y contestar preguntas/permisos son promesas de RPC; los cambios de conversación llegan por fotos del host, no por mensajes inventados en React.
4. Los eventos `chat.update`, `state.changed` y `tool.status` agrupan la relectura. El host puede enviar deltas de conversación; esta primera versión relee `chat.get` y aplica fotos completas ordenadas.
5. La tarea registrada por el agente aparece por el feed del harness. «Ver tarea» abre la ficha; «Ejecutar tarea» y las demás acciones de la ficha envían `phantom.control` al host (`WorkspaceController.controlTask`), que conserva política, presupuesto y ownership del controlador.
6. `completed` viene del registro del harness. La ficha no lo deduce del fin del chat ni del proceso. «Ver los cambios» lee el parche guardado en el recibo y no incorpora ni descarta archivos.
7. Tras cada relectura de sesiones, el main pide `chat.models` con una sesión de cada proveedor presente (`claude`, `codex`, `opencode`) sin frenar la foto. Guarda solo los ids, 5 min por proveedor; si el host falla, ese proveedor queda sin catálogo y se reintenta al minuto.
8. Elegir modelo o esfuerzo envía `chat.configure` (`model`, o `reasoning` para el esfuerzo). El nodo no cambia por su cuenta: muestra lo que devuelve `chat.get` (`model` pedido, `meta.model` observado y `reasoning[proveedor]`).
9. Cerrar una sesión llama a `node.remove`; el host detiene su turno y conserva la autoridad sobre sus procesos. Cerrar Electron solo cierra sus conexiones: no apaga el daemon compartido.

## Límites y trampas

- Con el host apagado, el aviso ofrece «Iniciar host» solo si su unidad de systemd de usuario está instalada; la app nunca lo lanza (`docs/arquitectura/escritorio.md`, ADR 0018).
- Se requiere un repositorio Git: `open()` resuelve su raíz con `gitRoot` antes de tocar nada y, si la carpeta no lo es, falla con «… no es un repositorio Git. Phantom abre repositorios: ejecuta `git init`…» sin cambiar de proyecto. Un repositorio sin commits se abre (la rama sale de `symbolic-ref`). El host es una contraparte externa existente, no se carga su implementación dentro de Electron.
- Socket: `PHANTOM_HOST_SOCKET`; por defecto `<PHANTOM_WORKSPACE_HOME o XDG_STATE_HOME/phantom-workspace>/host.sock`. Si el host no está, se informa el error; el cliente no crea un daemon detached.
- Harness: `PHANTOM_HOME`/XDG como antes. `PHANTOM_DESKTOP_DATA` permite separar el perfil de Electron.
- El host usa `streaming` como estado de respuesta, mientras las tareas del harness usan `running`. El esfuerzo de la UI se envía al host como `reasoning`.
- El catálogo se pide por proveedor, no por sesión: el host lo calcula con la carpeta de trabajo del nodo, así que dos sesiones del mismo proveedor en carpetas con configuración distinta comparten la lista de la primera. Si el proveedor está deshabilitado por la política del host o su CLI no lista modelos, no hay selector de modelo: no se inventa una lista.
- Del catálogo solo pasan los ids. No pasan los grupos ni las `variants` de OpenCode, y el esfuerzo de OpenCode (que depende del modelo) no se ofrece. Tampoco hay forma de volver al modelo predeterminado (`model: null`) ni de escribir un modelo fuera de la lista. El host rechaza cambiar modelo o esfuerzo con el turno en marcha: los dos menús se deshabilitan.
- Esta vertical conecta chats y tareas directas. Los objetos del lienzo sí están conectados ([objetos-lienzo.md](objetos-lienzo.md)). PTY/xterm sigue pendiente; los ajustes están en [ajustes.md](ajustes.md). La revisión e integración de sesiones está en [revision-sesiones.md](revision-sesiones.md). El contexto se lee del harness: [contexto.md](contexto.md). La conversación principal de Phantom (`phantom:<proyecto>`) y los avisos de todos los proyectos van por un segundo enlace al host: ver [coordinador.md](coordinador.md).
- `createSession` solo crea el nodo (`node.create`): la sesión nueva no tiene worktree ni rama propios y su conversación corre en la carpeta del proyecto. El host da copia propia al abrirle una terminal (`terminal.create`).
- `WorkspaceController` ignora los `chat.update` de `phantom:*`: esa conversación no es una sesión del lienzo y la lee `main/coordinator.ts`. La terminal no se ofrece.
- La revisión de una tarea es histórica y de texto: hasta 512 KiB, sin symlinks ni salida del directorio del run. No vuelve a ejecutar los checks ni afirma que el workspace actual siga idéntico al snapshot. La cabecera identifica la rama del proyecto abierto, no una rama hija deducida.
- Las conversaciones del proyecto se releen completas y de forma secuencial. El recorrido está acreditado funcionalmente; todavía no es un presupuesto de rendimiento con cientos de sesiones.

## Cómo verificarlo

- `npm run verify`: contratos de IPC, RPC con socket real, estados, proyección, parser de diff y lectura acotada. `test/workspace-models.test.mjs` cubre el catálogo por proveedor y `chat.configure` contra un socket real.
- `PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e`: recorrido real en Electron, con host y MCP aislados. Ver [pruebas-electron.md](pruebas-electron.md).
