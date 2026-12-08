---
sources: [apps/desktop/src/shared/worktree-setup.ts, apps/desktop/src/main/worktree-setup.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/preload/worktree-setup.ts, apps/desktop/src/renderer/data/worktree-setup.ts, apps/desktop/src/renderer/mesa/setup/useSetups.tsx, apps/desktop/src/renderer/mesa/session/useCloseGuard.tsx, packages/ui/src/patterns/session/SetupBand.tsx, apps/desktop/test/worktree-setup.test.mjs, apps/desktop/e2e/session-worktree.spec.mjs]
---
# Copia de trabajo de cada sesión y su instalación

## Qué es

Cada sesión nueva nace con su propia copia del proyecto (un worktree de Git) y su propia rama, `phantom/terminal-<nodo>`. Así dos sesiones no se pisan y cada una tiene una rama que revisar e incorporar. La copia, la rama y la instalación de dependencias son **del host**; la app pide la copia al crear la sesión, enseña en el nodo cómo va la instalación y ofrece reintentar si falla. La decisión está en el [ADR 0020](../adr/0020-sesion-nueva-con-worktree-y-pty.md) (propuesta).

## Diagrama

```mermaid
sequenceDiagram
  participant Mesa as Mesa (renderer)
  participant W as WorkspaceController (main)
  participant S as WorktreeSetupController (main)
  participant Host
  Mesa->>W: workspace:create-session
  W->>Host: node.create (chat, caja, espacio)
  W->>Host: terminal.create (nodo, 80×24)
  Host->>Host: git worktree add -b phantom/terminal-<nodo>
  Host->>Host: lanza la shell (PTY) en la copia
  Host-->>W: sesión PTY y nodo con data.worktree y data.cwd
  W-->>Mesa: sesión lista
  Host-)S: terminal.setup (queued, checking, installing…)
  S-)Mesa: setup:update → banda en el nodo
  Host-)S: terminal.setup (ready o failed)
  Mesa->>S: setup:retry (si falló)
  S->>Host: terminal.setup.retry, o terminal.create si no hay PTY
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Documento y funciones puras | `shared/worktree-setup.ts` | `WorktreeSetupDocument` (solo para nodos con algo que enseñar), `setupTail` (últimas líneas sin colores) y `setupReason` (el motivo sin las instrucciones del host). |
| Reserva de la copia | `main/workspace.ts` (`createSession`, orden `close`) | Tras `node.create` llama a `terminal.create` y lo espera. Cerrar va por `terminal.close`. Son los únicos enganches en ese archivo. |
| Controlador | `main/worktree-setup.ts` | Lee nodos y sesiones PTY (`state.get`, `terminal.list`), sigue `terminal.setup` por evento, publica la foto y traduce «reintentar». Registra `setup:snapshot` y `setup:retry`. No instala nada. |
| Puente | `preload/worktree-setup.ts` | `window.phantom.setup`: foto, cambios y reintentar por id de nodo. |
| Fuente | `renderer/data/worktree-setup.ts` | `SetupSource` para `useSyncExternalStore`; escucha al main solo mientras alguien mira. |
| Mesa | `renderer/mesa/setup/useSetups.tsx` | `band(id)`: la banda del nodo y su «Reintentar». `Mesa.tsx` solo la pasa al nodo de sesión y al de terminal. |
| Aviso al cerrar | `renderer/mesa/session/useCloseGuard.tsx`, `main/session-review.ts` (`leftover`, canal `review:leftover`) | Antes de cerrar pregunta al host qué cambia en la copia (`repo.changes`); si hay algo, pide confirmación con la rama y la carpeta que se quedan y ofrece revisar. |
| Banda | `packages/ui/.../session/SetupBand.tsx` | Franja bajo la cabecera del nodo (`SessionNode.band`): preparando, instalando con la última línea, o fallo con «Reintentar». No se pinta de lejos. |

## Flujos

1. **Crear una sesión.** `node.create` (con su caja y espacio) y después `terminal.create` en ese nodo, con una shell de 80×24. Es exactamente lo que hacía la app anterior: el host no tiene otra orden que reserve la copia. La sesión no se entrega a la mesa hasta que `terminal.create` contesta, para que un mensaje no pueda correr antes en la carpeta del proyecto.
2. **Dónde trabaja.** El host guarda `data.worktree` (`path`, `branch`, `source`) y `data.cwd` en el nodo. Las conversaciones de ese nodo corren en `data.cwd`; la revisión (`session-review.ts`) lee la rama de ahí y ofrece «Incorporar».
3. **Instalar dependencias.** Al terminar `terminal.create`, si la copia tiene `package.json` y `package-lock.json`, el host instala: clona `node_modules` del checkout principal (`cp --reflink=auto`) cuando coincide con el lock, y si no corre `npm ci`. Avisa con `terminal.setup` (`queued`, `checking`, `installing`, y al final `ready`, `skipped`, `failed` o `cancelled`). Un proyecto sin `package.json`, con otro gestor de paquetes o sin lock se salta (`skipped`): no hay banda.
4. **Banda.** `preparing` mientras el nodo está en `launchState: 'creating'`; `installing` con las últimas líneas de la salida; `failed` con el motivo. Con todo listo el nodo no lleva documento y la banda desaparece.
5. **Reintentar.** Con el PTY en marcha y la copia reservada: `terminal.setup.retry` (solo repite la instalación). Sin PTY (falló el arranque, se terminó, o el host se reinició a media instalación): `terminal.create` en el mismo nodo, que reutiliza la copia guardada, lanza la shell e instala.
6. **Sin copia.** Si `terminal.create` falla antes de reservarla, la sesión existe igual (como en la app anterior) y trabaja en la carpeta del proyecto: la banda dice «Sin copia propia» con el motivo del host (`launchError`) y «Reintentar». Si el proyecto no tiene commits o Git no está, el host no da copia y lo anota en `worktreeReason`; no es un fallo.
7. **Cerrar.** Antes de cerrar (✕ del nodo, «Cerrar sesión» de la fila, cerrar una selección, la orden del coordinador y «Quitar del lienzo» de una terminal) la mesa pregunta por `review:leftover`: si la copia tiene archivos que cambian respecto a la base, registrados o no, sale una confirmación que dice cuántos son y qué se queda en disco (la rama y la carpeta), con «Volver», «Revisar cambios» (abre la revisión; una terminal no la tiene) y «Cerrar y dejar en disco». Sin cambios, o sin copia propia, cierra sin preguntar. Si el host no puede leer la copia, se pregunta igual diciendo que no se sabe. El cierre es `terminal.close`: el host termina el PTY, quita el nodo y retira la copia y la rama solo si no se pierde nada (árbol limpio y rama ya incorporada); si no, se quedan en disco.
8. **Tareas del harness.** Una tarea registrada desde la copia lleva como `workspace` la ruta del worktree. El harness identifica el proyecto por el directorio Git común (`projectIdentity`), y `tasks list` y el feed de actividad usan ese ámbito por defecto: la mesa, que pregunta con la carpeta del proyecto, las recibe. No hizo falta cambiar nada.

## Coste (medido el 2026-12-07)

Host aislado de la E2E, repositorio de dos archivos, 10 sesiones seguidas:

| Qué | Medida |
| --- | --- |
| `node.create` solo | 2 ms (mediana) |
| `terminal.create` (worktree + shell) | 31 ms de mediana, 62 ms la primera |
| Procesos | 1 shell por sesión (`bash`: 7,5 MB residentes; `fish`, la shell de Carlos: 12 MB) |
| Memoria del host | +0,85 MB por sesión (el emulador de pantalla del PTY) |

Sobre este monorepo (1039 archivos, en btrfs): `git worktree add` tarda 0,05 s y ocupa 9,6 MB; clonar `node_modules` (810 MB aparentes) tarda 1,3 s y, por ser copia con `reflink`, no ocupa disco nuevo hasta que algo cambia. En un sistema de archivos sin `reflink` esa copia sí ocupa entera. Sin medir: `npm ci` completo cuando no se puede clonar (el host lo corta a los 4 minutos).

## Límites y trampas

- **Un PTY por sesión.** La shell queda viva mientras viva el host aunque nadie la use: es lo que hacía la app anterior. Terminarla al acabar la instalación ahorraría el proceso, pero el host cancela la instalación si el PTY muere antes, reintentar exige el PTY en marcha y no se comprobó la cola de incorporaciones (`merge.submit`) con el PTY terminado. Ver el ADR 0020.
- **Tras reiniciar el host la shell no vuelve.** La copia y la rama siguen; la conversación sigue trabajando en ellas. Solo se nota si la instalación estaba a medias (la banda queda en fallo con «Reintentar»).
- **`node.remove` falla con el PTY en marcha.** Por eso cerrar una sesión usa `terminal.close`.
- **Cerrar una sesión con cambios sin incorporar deja la copia y la rama en disco.** La mesa lo avisa antes (flujo 7), pero después no hay dónde verlas ni borrarlas desde la app: el host no tiene orden para listar copias huérfanas ni para descartarlas. Se limpian a mano con `git worktree remove` y `git branch -D`.
- **El aviso mira archivos, no commits.** Una rama con commits que no cambian ningún archivo respecto a la base (un commit vacío) no avisa, y el host la conserva igual. Varios cierres a la vez preguntan de uno en uno.
- **`node_modules` enlazado no vale.** El host exige un directorio propio; uno instalado a mano sin su marcador se conserva y la instalación falla con ese motivo.
- **Las sesiones creadas antes de este cambio siguen sin copia** (no tienen `data.worktree`): trabajan en la carpeta del proyecto y no ofrecen «Incorporar».
- **Una terminal con el arranque fallido no lleva banda:** ya lo dice su propio nodo, con «Nueva sesión».
- La banda no se pinta en la banda lejana del lienzo.

## Cómo verificarlo

```sh
cd apps/desktop && node --test test/worktree-setup.test.mjs test/layout.test.mjs
PHANTOM_E2E_HOST_ROOT=<checkout del host> npx playwright test e2e/session-worktree.spec.mjs e2e/review.spec.mjs   # tras npm run build
npm run storybook -w phantom-ui   # Patterns/Session/SetupBand
```

La E2E crea la sesión desde el dock, comprueba copia, rama y PTY en el host, sigue la instalación con un `npm` de mentira en el PATH del host aislado (fallo, reintento y éxito), registra una tarea desde la copia y la ve en la mesa, cierra con cambios sin incorporar (aviso con rama y carpeta, «Volver», «Revisar cambios») y sin ellos (el host retira copia y rama), y quita una terminal con cambios dejando su copia en disco.
