---
sources: [apps/desktop/src/shared/terminal.ts, apps/desktop/src/main/terminals.ts, apps/desktop/src/main/terminal-ipc.ts, apps/desktop/src/preload/terminal.ts, apps/desktop/src/renderer/data/terminal.ts, apps/desktop/src/renderer/data/terminal-stream.ts, apps/desktop/src/renderer/mesa/terminal, packages/ui/src/patterns/terminal, apps/desktop/test/terminals.test.mjs, apps/desktop/test/terminal-stream.test.mjs, apps/desktop/e2e/terminal.spec.mjs]
---
# Terminal real en el lienzo

## Qué es

Una terminal es un nodo del lienzo con un PTY de verdad. El proceso, su pantalla, su historial y su worktree son **del host** (`terminal.*`); la app solo los enseña con xterm.js y les manda teclas. En la mesa una terminal es una sesión más (`provider: 'terminal'`): comparte cabecera, estado, avisos de Phantom, barra y minimapa con las conversaciones.

## Diagrama

```mermaid
flowchart LR
  View["TerminalView (xterm.js)\npackages/ui"] -- "onInput / onResize" --> Host["TerminalHost\nmesa/terminal"]
  Host -- "write / replace" --> View
  Host -- "open(id)" --> Stream["terminal-stream.ts\ncaptura + secuencia"]
  Stream -- "IPC terminal:attach / write / resize" --> Ctl["TerminalController\nmain/terminals.ts"]
  Ctl -- "IPC terminal:stream (solo vistas montadas)" --> Stream
  Ctl -- "IPC terminal:update (foto)" --> Source["withTerminals\ndata/terminal.ts"]
  Source -- "Session provider terminal" --> Mesa["Mesa.tsx"]
  Ctl -- "socket: terminal.* / node.* / state.get" --> Hostd["Host (PTY, worktree, historial)"]
  Hostd -- "terminal.output / exit / resync, session.changed" --> Ctl
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Tipos | `apps/desktop/src/shared/terminal.ts` | `TerminalDocument` (un nodo con su sesión vigente), foto, eventos de salida y límites (texto 11–24 px, 16 384 caracteres por escritura). |
| `TerminalController` | `apps/desktop/src/main/terminals.ts` | Traduce nodo → sesión, valida, lleva la foto del proyecto abierto y reenvía la salida **solo** de las sesiones con vista montada. No guarda salida ni lanza procesos. |
| IPC | `main/terminal-ipc.ts`, `preload/terminal.ts` | Canales `terminal:*` por nodo, validados con zod. El renderer nunca nombra una sesión ni un RPC. |
| Flujo | `renderer/data/terminal-stream.ts` | Captura inicial + salida en orden por `seq`; hueco, `resync` o reconexión vuelven a pedir la captura. Puro, sin xterm. |
| Fuente | `renderer/data/terminal.ts` | `toTerminalSession` y `withTerminals`: añade las terminales a las sesiones de la mesa y enruta `send`, `stop`, `closeSession` y `answerPermission` al PTY. |
| Nodo | `renderer/mesa/terminal/` | `useTerminals` (comando `canvas.terminal` y quién pinta), `TerminalNode` (`SessionNode` + menú), `TerminalHost` (une vista y flujo). |
| Vista | `packages/ui/src/patterns/terminal/` | `TerminalView` (xterm + barra: rama o carpeta, celdas, tamaño de texto, terminar), `TerminalClosed`, `theme.ts` (tokens → colores sRGB). |

El enlace con el host es el mismo `HostRpc` que usan el coordinador y los avisos (`main/index.ts`): no hay un socket ni un proceso por terminal.

## Flujos

**Crear** (dock o tecla T, `canvas.terminal`):
1. `node.create {type:'terminal'}`, con la caja del hueco libre que eligió la mesa (680×520) y su espacio, y `terminal.create {nodeId, cols, rows}`.
2. El host crea el worktree `worktrees/<proyecto>/<nodo>` con la rama `phantom/terminal-<nodo>` (si el proyecto es un repositorio con commits) y lanza la shell. Si no puede, el nodo queda `failed` con `launchError` y se enseña.
3. La mesa selecciona el nodo y vuela a él; la rama va en el chip de la barra.

**Mover y redimensionar:** la terminal va en el mismo marco que una sesión (`SessionFrame`): se arrastra por la cabecera, se cambia de tamaño por la esquina y su caja se guarda en el nodo del host (`workspace:session-box`). Al cambiar de tamaño, xterm ajusta filas y columnas y manda `terminal.resize`. Cada `TerminalDocument` trae su caja (`place`): la mesa la usa mientras la foto del layout, que llega por otro canal, aún no trae ese nodo. Detalle en [layout-mesa.md](layout-mesa.md).

**Ver** (solo en la banda cercana, con el nodo a la vista y la vista abierta):
1. `TerminalHost` monta `TerminalView` y abre el flujo: se suscribe a `terminal:stream` **antes** de `terminal:attach`.
2. `attach` devuelve la pantalla serializada y su `seq`; lo que llegó entre medias se aplica después, ordenado y sin repetir.
3. Con la captura puesta, la vista ajusta filas y columnas a su caja y manda `terminal.resize`.
4. Al alejarse, salir de pantalla o cerrar la vista, xterm se desmonta y el main deja de reenviar su salida. A media distancia se leen 7 líneas con `terminal.tail` cada 3 s; lejos, nada.

**Reconectar:**
- Se reinicia la app: el proceso sigue en el host; al montar la vista se recupera la pantalla.
- Se reinicia el host: el PTY muere con él. La sesión queda `exited` (cierre ordenado) o `lost` (caída), el historial se conserva y «Nueva sesión» lanza otra en el mismo nodo y worktree.
- El host soltó salida por presión (`terminal.resync`) o falta un `seq`: se pide otra captura sin tapar la pantalla.

**Te necesita:** el host lee la pantalla (`session.changed`). `awaiting_approval` pone el nodo en «Confianza» o «Permiso» con «Sí» y «No»:
- confiar en la carpeta → `terminal.trust`;
- permiso retenido por el host (`permission.held`) → `terminal.permission.answer` con Permitir / Siempre / No, también desde el aviso de Phantom;
- permiso que el host no retiene → se teclea `1` o Esc en el TUI.

El aviso de Phantom de una terminal de este proyecto lo da la propia sesión (acción «Ver»: vuela al nodo); el de otro proyecto lo da `main/attention.ts` y, al cambiar de proyecto, la mesa vuela al nodo.

**Cerrar:** «Cerrar la vista» guarda `viewClosed` en el nodo y no toca el proceso. «Terminar el proceso» es `terminal.stop` (queda el nodo y su historial). «Quitar del lienzo» es `terminal.close`: el host mata el proceso, quita el nodo y libera el worktree solo si no se pierde nada. Si la copia tiene cambios sin incorporar, la mesa lo pregunta antes y dice qué rama y qué carpeta se quedan en disco ([sesion-worktree.md](sesion-worktree.md), flujo 7).

## Límites y trampas

- **Chat ↔ Terminal no existe en el host** como conmutador del mismo nodo. Solo hay un paso de ida (`chat.terminal.prepare/continue`, solo Claude) que crea una terminal de continuación y resume con un modelo. La app no lo ofrece.
- `node.update` sustituye `data` entero: `configure` relee el nodo justo antes de escribir. `fontSize` usa la misma clave que la app anterior.
- El host no clasifica el riesgo de un permiso de terminal: `session.permission` trae `id`, `tool`, `detail`, `held`, `count` y `at`, nada más (`host/terminals.mjs`). La clasificación que sí hace para las conversaciones (`danger()` en `host/chat-permissions.mjs`) necesita la entrada completa de la herramienta, que aquí no se publica. Se enseña herramienta y detalle, sin marca de peligro; marcarlo pide un cambio en el host.
- `terminal.trust` exige que `~/.claude.json` exista con `projects`; si no, el host lo rechaza y la mesa enseña el error.
- La instalación de dependencias del worktree (`terminal.setup`) se enseña en una banda del nodo, con reintentar si falla: [sesion-worktree.md](sesion-worktree.md).
- xterm usa el renderer de DOM. Bajo el zoom del lienzo corrige la posición del ratón (`correctScaledMouse`) para que la selección caiga en su celda.
- Copiar es Ctrl+Mayús+C y pegar Ctrl+Mayús+V; dentro de la terminal la mesa no escucha atajos (`data-keys="terminal"`).
- **La fila de una terminal en la barra solo ofrece «Abrir» y «Cerrar sesión».** Renombrar, archivar y reanudar la cola son órdenes de conversación (`workspace:session-action`) y el main las rechaza para un PTY con «La sesión no pertenece al proyecto abierto»; el registro de comandos las oculta cuando el contexto trae `terminal: true` (`mesa/commands.ts`, `SessionRail`). Una terminal no se puede renombrar desde la mesa.
- Un nodo `terminal` con `data.chat.provider` es una conversación: lo lleva `WorkspaceController`, no este sistema.

## Cómo verificarlo

```bash
cd apps/desktop && node --test test/terminals.test.mjs test/terminal-stream.test.mjs
PHANTOM_E2E_HOST_ROOT=<checkout del host> npx playwright test e2e/terminal.spec.mjs
npm run storybook -w phantom-ui   # Patterns/Terminal, sin PTY
```

La E2E crea la terminal desde el dock, ejecuta `echo` en el PTY real, comprueba la rama del worktree, reinicia la app y el host, contesta el diálogo de confianza y distingue cerrar la vista, terminar y quitar.
