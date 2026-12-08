---
sources: [packages/ui/src/patterns/canvas/selection.ts, packages/ui/src/patterns/canvas/engine/useSelection.ts, apps/desktop/src/renderer/mesa/canvas, apps/desktop/src/renderer/mesa/comments, apps/desktop/src/shared/canvas-comments.ts, apps/desktop/src/main/canvas-comments.ts, apps/desktop/test/canvas-comments.test.mjs, apps/desktop/test/canvas-desk.test.mjs, apps/desktop/e2e/canvas.spec.mjs]
---
# Lienzo: selección múltiple, menú contextual y comentarios

## Qué es

Lo que el lienzo de la mesa hace con varias cosas a la vez y con el botón derecho, y los hilos de comentarios clavados en el lienzo o sobre una sesión u objeto. La selección es del `Canvas` (sistema de diseño); qué significa mover, cerrar o comentar lo decide la mesa, que lo guarda en el host: cajas con `node.update`, espacio con `data.spaceId` y comentarios con `comment.*`, los mismos que ve la app anterior. La demo (sin host) tiene selección y menú, pero no comentarios ni movimiento en bloque: no hay dónde guardarlos.

## Diagrama

```mermaid
flowchart LR
  Sel["useSelection<br/>(Canvas)"] -- "onSelectionChange · onNodesMove · onNodesRemove · onMenu · onPoint (CanvasHit)" --> Desk["useCanvasDesk<br/>(mesa/canvas)"]
  Desk -- "moveSessions" --> Layout["useLayout"]
  Desk -- "move · dismiss · create(at) · pasteAt" --> Objects["useCanvasObjects"]
  Desk -- "moveToSpace · removeSpace · shiftSpace" --> Layout
  Desk -- "onPoint / startAt" --> Comments["useCanvasComments<br/>(mesa/comments)"]
  Comments -- "CommentsSource.run (IPC workspace:comment)" --> Main["runComment<br/>(main/canvas-comments.ts)"]
  Layout -- "IPC workspace:layout" --> Ctrl["WorkspaceController"]
  Main -- "comment.add · reply · update · remove · chat.send" --> Host
  Ctrl -- "node.update · workspace.update" --> Host
  Host -- "state.get: workspace.comments" --> Ctrl
  Ctrl -- "snapshot.comments" --> Comments
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Matemática de la selección | `packages/ui/.../canvas/selection.ts` | Marco, sumar y quitar, caja del conjunto, imán (`snapDelta`), paso de las flechas. Pura. |
| Gestos | `packages/ui/.../canvas/engine/useSelection.ts` | Listeners nativos en captura: Mayús + clic, marco, arrastre en bloque, teclas, clic derecho, clic de la herramienta Comentario. Entrega `CanvasHit`. Detalle en `ENGINE.md` §12. |
| Escritorio del lienzo | `mesa/canvas/useCanvasDesk.tsx`, `model.ts` | Estado de la selección, barra de la selección, menú contextual, confirmaciones, y qué ofrece la barra superior para el espacio. `Mesa.tsx` solo cablea. |
| Comentarios en la mesa | `mesa/comments/useCanvasComments.tsx`, `model.ts` | Capa de pins que sigue a la cámara, borrador, panel del hilo (responder, enviar a una sesión, resolver, reabrir, borrar). |
| Documento y modelo | `shared/canvas-comments.ts` | `CanvasCommentDocument`, `CommentCommand`, encargo (`assignNote`, `assigneeOf`, `assignBrief`), `pinPoint`, `commentAge`. |
| Frontera con el host | `main/canvas-comments.ts` | Esquema zod de las órdenes, `readComments` (tolerante) y `runComment`. |

## Flujos

1. **Seleccionar.** Mayús + clic suma o quita; Mayús + arrastrar el fondo dibuja el marco. Con dos o más aparece la barra de la selección («N seleccionados · Mover a… · Cerrar… · ✕») y cada nodo lleva anillo. Cambiar de proyecto o de espacio la vacía.
2. **Mover en bloque.** Arrastrar la cabecera de un seleccionado (o las flechas) avisa una vez con `onNodesMove(ids, dx, dy)`: las sesiones van a `layout.moveSessions` y los objetos a `objects.move`, cada uno con su escritura optimista de siempre. `expandSelection` añade lo que encierra un grupo desplegado seleccionado.
3. **Cerrar en bloque.** `Supr`, «Cerrar…» de la barra o del menú. Con más de uno se confirma diciendo qué pasa con cada cosa (`dismissSummary`): las sesiones se cierran (`closeSession`), los navegadores se ocultan y notas, imágenes y grupos se borran con un único aviso «Deshacer» (`objects.dismiss`). Uno solo se cierra como con su ✕. Una sesión o terminal con cambios sin incorporar pregunta aparte, también dentro de un cierre en bloque, de una en una ([sesion-worktree.md](sesion-worktree.md), flujo 7).
4. **Menú contextual.** `onMenu(hit)` abre un `Menu` anclado al punto. En el fondo: crear aquí sesión, nota, navegador o grupo (nacen centrados en el punto, apartándose de lo que haya), terminal nueva (donde la ponga el host), comentar aquí y pegar aquí. Sobre un nodo: comentar aquí, mover a otro espacio y cerrar o borrar; si el nodo es parte de una selección de varios, actúa sobre toda ella (`menuTargets`).
5. **Pegar aquí.** `objects.pasteAt(punto)` anota el sitio y `workspace:paste` llama a `webContents.paste()`: el evento `paste` llega al lienzo como un Ctrl+V. Una imagen nace ahí; un texto nace como nota (solo por este camino: Ctrl+V suelto con texto no crea nada). El sitio caduca a los 3 s.
6. **Mover de espacio.** `LayoutChange` `nodes-space` reescribe `data.spaceId` de cada nodo partiendo de su `data` vigente (`spacePatch`); al principal es quitar el campo. Borrar un espacio (`space-remove`) pasa antes sus nodos al principal y después quita el espacio; reordenar (`space-order`) reescribe la lista. Ver [layout-mesa.md](layout-mesa.md).
7. **Comentar.** Con la herramienta Comentario (o «Comentar aquí»), un clic deja un borrador. Sobre una sesión u objeto se guarda `nodeId` y el punto en fracción de su caja (0–1); en el fondo, el punto del plano y el espacio. Al guardar o cancelar, la herramienta vuelve a Seleccionar. La lista llega en cada foto (`snapshot.comments`), numerada como la numera el host (`#n` = posición en `workspace.comments`).
8. **Pins.** Una capa sobre el lienzo recibe la cámara en variables CSS por fotograma (`subscribeView`); cada ancla se coloca con `transform`. Un hilo clavado en un nodo vive donde viva su nodo (también al cambiar de espacio) y no se pinta si el nodo está cerrado. Los resueltos no se pintan.
9. **Enviar a una sesión.** `runComment` envía el hilo por `chat.send` a esa sesión (`assignBrief`: dónde está, qué se dijo y qué se espera, con la marca `[phantom:comentario <id>]`) y, solo si la entrega no falla, añade al hilo una respuesta con autor `Encargo` y texto «Encargado a «título» · sesión <id>». De esa respuesta sale el encargado al releer (`assigneeOf`); el pin pasa a «encargado» y el panel dice cómo va esa sesión.
10. **Phantom.** Nombrar `@phantom` en el texto lo entrega el propio host al agente del proyecto; la mesa solo enseña el estado de esa entrega (`handoff`).

## Límites y trampas

- **El host no guarda a quién se encargó un hilo.** Por eso el encargo es una respuesta más del hilo: se ve también en la app anterior, como un mensaje de «Encargo». Borrar esa respuesta no es posible desde la mesa; un encargo nuevo manda sobre el anterior.
- **Enviar a una sesión inicia un turno** de esa sesión (o entra en su cola): gasta modelo. No hay «deshacer».
- **Arrastrar el fondo sigue moviendo el lienzo**; el marco pide Mayús. Solo se seleccionan nodos libres (sesiones y objetos), no tareas.
- **Con un solo nodo seleccionado no hay anillo ni teclas del conjunto**: es de su marco. Sobre una tarea, «comentar» deja el pin en el lienzo, no en la tarea (el host no la conoce como nodo).
- **Un nodo necesita `<header>`** para ser asa del arrastre en bloque.
- **Mover o borrar varios son varias escrituras** al host, una por nodo: si una falla a medias, las anteriores quedan hechas y se enseña el error. Al borrar un espacio, el espacio solo se quita si todos sus nodos pasaron al principal.
- **Los comentarios no se pueden mover ni editar** desde la mesa (el host admite `comment.update {x, y, text}`), ni hay lista de hilos ni forma de ver los resueltos: el modelo lo contempla (`showResolved`) pero no hay control.
- **El menú del fondo no ofrece comparar vistas** (`CompareNode`): compara la misma ruta en la vista previa de varias sesiones, y el host no da servicios de vista previa por sesión (`env.*` es del proyecto). El «Comparar» de la app anterior es otra cosa: dos versiones de una misma imagen o vídeo.
- En pruebas, un `contextmenu` debe ser un `MouseEvent` con `clientX`/`clientY`: `locator.dispatchEvent('contextmenu')` de Playwright entrega un `Event` sin coordenadas.

## Cómo verificarlo

```sh
node --test apps/desktop/test/canvas-engine.test.mjs apps/desktop/test/canvas-comments.test.mjs apps/desktop/test/canvas-desk.test.mjs apps/desktop/test/layout.test.mjs
cd apps/desktop && npm run build && PHANTOM_E2E_HOST_ROOT=<checkout del host> npx playwright test e2e/canvas.spec.mjs
```

La story `Patterns/Canvas → Selection` trae una prueba de interacción (Mayús + clic, flechas).
