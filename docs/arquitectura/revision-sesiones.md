---
sources: [apps/desktop/src/main/session-review.ts, apps/desktop/src/shared/session-review.ts, apps/desktop/src/renderer/data/review.ts, apps/desktop/src/main/host-rpc.ts, apps/desktop/e2e/review.spec.mjs, apps/desktop/e2e/provider-review.mjs, packages/ui/src/patterns/review/ReviewSheet.tsx]
---
# Revisión e integración de los cambios de una sesión

<!-- 2026-12-07 (rendimiento): `main/host-rpc.ts` lee el socket por trozos sin recorrer el buffer entero en cada uno; el protocolo, los límites y los tiempos de espera no cambiaron. Detalle y mediciones en sesiones-host.md. -->

## Qué es

La hoja de revisión (`ReviewSheet`) enseña lo que una sesión del host cambió y deja decidir sobre ello: comentar y pedir cambios, descartar un archivo o un trozo, marcar visto, registrar lo pendiente e integrar la rama. Git es del host: la app solo traduce cada decisión a su RPC público (`repo.*`, `branch.*`, `merge.*`, `chat.send`) y pinta lo que el host devuelve. La decisión de diseño está en el [ADR 0017](../adr/0017-revision-e-integracion-de-sesiones.md) (propuesto).

## Diagrama

```mermaid
flowchart LR
  Sheet[ReviewSheet y nodo de sesión] -- "decisiones" --> Mesa[Mesa.tsx]
  Mesa -- "MesaSource: integrate, discard…" --> R[createSessionReviews<br/>renderer/data/review.ts]
  R -- "IPC review:*" --> C[SessionReviewController<br/>main/session-review.ts]
  C -- "repo.changes / repo.diff" --> Host[host actual]
  C -- "repo.file.read + repo.file.write" --> Host
  C -- "branch.commit / branch.integrate" --> Host
  C -- "merge.status / merge.submit" --> Host
  C -- "chat.send" --> Host
  Host -- "git" --> Tree[worktree de la sesión<br/>o carpeta del proyecto]
  R -- "deliverReview / dropReview,<br/>sesiones con changes, integration, chores" --> Mesa
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Documentos y funciones puras | `shared/session-review.ts` | `SessionReviewDocument`, lectura del diff de un archivo (`parseFileDiff`), deshacer un trozo sobre el contenido actual (`revertHunk`), atribución por herramientas (`touchedPaths`) y los mensajes a la sesión. |
| Controlador | `main/session-review.ts` | Decide dónde trabaja la sesión, lee cambios y diffs, y ejecuta descartar, registrar, integrar, pedir cambios y pedir que resuelva. Valida las respuestas del host con zod. Registra los canales `review:*`. `leftover` (canal `review:leftover`) dice qué quedaría en disco al cerrar un nodo con copia propia; lo usa el aviso de cierre ([sesion-worktree.md](sesion-worktree.md)). |
| Enlace | `main/workspace.ts` (`link()`) | Da al controlador el mismo socket y el proyecto abierto, nada más. |
| Espera larga | `main/host-rpc.ts` | `request` admite un tiempo de espera propio: integrar corre las pruebas del proyecto en el host. |
| Fuente | `renderer/data/review.ts` | Sigue las fotos de sesiones, relee al terminar cada turno, entrega la vuelta nueva y guarda lo visto. |
| Mesa | `renderer/mesa/Mesa.tsx` | Solo enganches: vueltas por sesión (`rounds`), retirar la revisión, errores visibles. |
| Hoja | `patterns/review/ReviewSheet.tsx` | Sin `onIntegrate` no ofrece «Incorporar». |

## Qué son «los cambios de una sesión»

Depende de dónde trabaja, y eso lo decide el host:

- **Con copia propia (`worktree`).** El host crea el worktree y la rama `phantom/terminal-<nodo>` cuando a un nodo se le abre una terminal (`terminal.create` → `prepareTerminalDirectory`), y guarda `data.worktree` y `data.cwd` en el nodo. Sus conversaciones corren ahí. Esta app lo pide al crear cada sesión, como la anterior ([sesion-worktree.md](sesion-worktree.md)). Los cambios son todo lo que separa esa rama de la base: commits y archivos sin registrar.
- **Sin copia propia (`checkout`).** Un nodo creado solo con `node.create` (las sesiones anteriores a ese cambio, o una a la que el host no pudo dar copia) no tiene `data.cwd`: su conversación corre en la carpeta del proyecto, sobre la rama base, igual que la conversación principal. Ahí no hay rama que integrar y los cambios sin registrar son de todos. A la sesión se le atribuyen solo los archivos que su conversación editó con herramientas (`Edit`, `Write`…); lo cambiado por una orden de shell no se le atribuye.

## Flujos

1. **Lectura.** Cada foto de sesiones pasa por `observe`. Una sesión que no trabaja y cuyo último mensaje cambió se relee: `repo.changes` (lista), `branch.overview` (conflicto previsto y solicitud en cola, solo con rama propia) y un `repo.diff` por archivo contra la base.
2. **Entrega.** Si el diff cambió, la fuente llama a `deliverReview`: la mesa abre una vuelta nueva, o la guarda hasta cerrar la hoja si está abierta. Sin cambios, `dropReview`. La sesión llega a la mesa con `changes`, `integration` y `chores`.
3. **Pedir cambios.** Los comentarios van en un mensaje (`chat.send`) con ruta, tramo y texto. Al terminar el turno se repite el paso 1.
4. **Descartar.** El host no tiene orden para descartar. Se lee el archivo (`repo.file.read`), se deshace el trozo sobre su contenido actual y se guarda con `repo.file.write` y el hash leído.
5. **Registrar («Pendiente de cerrar»).** `branch.commit` sobre la rama de la sesión. En la carpeta del proyecto, solo si todo lo que hay sin registrar lo editó esa sesión.
6. **Integrar.** Registra lo pendiente y después: con la cola de incorporaciones activa, `merge.submit` desde la terminal de la sesión; sin ella, `branch.integrate`.
7. **Conflicto.** «Pedir que lo resuelva» envía a la sesión el mensaje para traer la base a su rama y resolver.

```mermaid
stateDiagram-v2
  [*] --> ready: turno terminado con cambios (rama propia)
  ready --> queued: Incorporar
  queued --> integrated: merge y pruebas pasan
  queued --> conflict: el merge choca (se deshace)
  queued --> failed: las pruebas fallan (se deshace)
  conflict --> ready: la sesión resuelve en su rama
  failed --> ready: la sesión corrige
  integrated --> [*]
```

## Límites y trampas

- **La cola `merge.*` no está disponible por defecto.** `workspace.integration.enabled` nace en falso; activarla (`merge.configure {enabled:true}`) instala hooks en el `.git` del proyecto, y sin `auto` ni sesión orquestadora nadie la vacía. La app no la activa. Sin cola se usa `branch.integrate`, que comparte el mismo cerrojo (una integración a la vez por proyecto), corre las pruebas del proyecto, deshace el merge si fallan y lo aborta si hay conflicto.
- **Con la cola activa hace falta la terminal de la sesión.** `merge.submit` identifica a quien pide por `sessionId` de terminal; una sesión sin terminal no puede solicitarla y la app lo dice.
- **Descartar solo sirve para archivos de texto modificados.** `repo.file.write` exige que el archivo exista: uno nuevo no se puede borrar ni uno borrado restaurar. La app lo dice y propone pedírselo a la sesión. Un diff recortado por el host (más de 768 KiB) tampoco se descarta.
- **Si el archivo cambió desde la lectura, no se toca.** El trozo se busca por su contenido; si no está, o está dos veces lejos de donde se leyó, la orden falla.
- **La sesión debe estar quieta** para descartar, registrar o integrar.
- **Integrar registra antes lo pendiente** con el mensaje «<título>: cambios de la sesión». `branch.commit` registra todo el worktree (`git add -A`).
- **Una sesión sin copia propia no tiene rama que integrar.** Las nuevas nacen con ella; las creadas antes, o las que el host dejó sin copia (la banda del nodo lo dice y ofrece reintentar), no ofrecen «Incorporar».
- **La relectura es por turno.** Un cambio hecho fuera de la conversación (tú, otra herramienta) no refresca la hoja hasta el siguiente turno o hasta la orden `review.open`.
- **Lo visto** se guarda en `localStorage` como ruta → huella del diff; si el archivo cambia, deja de estar visto.
- **Tope de lectura:** 80 archivos y 2 MiB de diff por revisión; lo omitido queda anotado en el documento (`notes`), que la hoja aún no pinta.
- **Ajustes de Git:** la revisión no configura la integración. `merge.configure` tiene un solo camino, Ajustes → Git (`settings:save` con `integration`, ver [ajustes.md](ajustes.md)); el controlador solo lee `merge.status` al integrar para saber si la cola está activa. Los canales `review:git-settings` y `review:configure-git` se retiraron.
- El resultado de «en cola sin nadie que integre» solo se ve como estado «En cola»: no hay un aviso informativo que lo explique.

## Cómo verificarlo

```sh
npm run verify
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e
```

- `test/session-review.test.mjs`: diffs reales de Git deshechos trozo a trozo, y el controlador contra un host de guion (qué RPC, con qué y en qué orden).
- `test/review-source.test.mjs`: cuándo se relee, vueltas, lo visto, estados de integración.
- `e2e/review.spec.mjs`: Electron y host reales sobre un repositorio temporal: una sesión creada desde el dock (con su worktree) edita, revisar, descartar un trozo, pedir cambios, `review.open` del coordinador e integrar con pruebas.
