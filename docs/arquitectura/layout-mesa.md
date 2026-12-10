---
sources: [apps/desktop/src/shared/layout.ts, apps/desktop/src/main/layout.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/renderer/data/layout.ts, apps/desktop/src/renderer/mesa/useLayout.ts, apps/desktop/src/renderer/mesa/SessionFrame.tsx, apps/desktop/src/renderer/mesa/RenameDialog.tsx, packages/ui/src/patterns/canvas/layout.ts, apps/desktop/test/layout.test.mjs, apps/desktop/e2e/layout.spec.mjs]
---
# Layout de la mesa: posiciones, cámara, espacios y proyectos

<!-- 2026-12-07 (rendimiento): `main/workspace.ts` aplica los `chat.update` en memoria y solo relee lo que cambió; mover un nodo cuesta un `state.get` y ningún `chat.get`. El layout no cambió. Detalle y mediciones en sesiones-host.md. -->

## Qué es

Dónde está cada sesión y cada terminal del lienzo, qué espacio se ve, con qué cámara y qué proyectos se pueden abrir. Todo lo guarda el host (el mismo documento que lee la app anterior); la mesa lo lee en cada foto y lo escribe con `node.update` y `workspace.update`. La demo no tiene layout: rejilla fija y espacios de muestra.

## Diagrama

```mermaid
flowchart LR
  Canvas["Canvas (plane)"] -- "store.get/set, subscribeView" --> useLayout
  SessionFrame -- "move / resize / flechas" --> useLayout
  useLayout -- "LayoutSource (IPC workspace:session-box, workspace:layout, workspace:open-project)" --> Main["WorkspaceController"]
  Main -- "node.update · workspace.update · workspace.open · state.get (socket)" --> Host
  Host -- "state.changed" --> Main
  Main -- "snapshot.layout + snapshot.projects" --> useLayout
  useLayout -- "phantom.space.<proyecto>" --> LS[(localStorage)]
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Modelo puro | `shared/layout.ts` | Tipos (`ProjectLayout`, `SessionPlace`, `LayoutChange`, `RecentProject`), `layoutPatch`, conversión de cámara, `arrangeSessions`, `spotNear`/`spotAfter`, `snapMove`, `nudgeOf`, `sortProjects`. |
| Frontera con el host | `main/layout.ts` | Esquemas zod de lo que envía el renderer, `readLayout`, `readProjects`, `boxPatch`, `gitRoot`, `branchOf`, `recentProjects`. |
| Escrituras | `main/workspace.ts` | `moveSession`, `changeLayout(projectId, …)`, `createSession(title, place)`, `listProjects`, `projectPath`; la foto lleva `layout` y `projects`. |
| Fuente | `renderer/data/layout.ts` | `LayoutSource` y `plainError` (quita el prefijo de Electron a los errores del main). |
| Lógica de la mesa | `mesa/useLayout.ts` | Espacio activo, sesiones visibles, cajas con movimientos optimistas, guardado de cámara, crear sesión en un hueco, proyectos. `Mesa.tsx` solo cablea. |
| Marco de la sesión | `mesa/SessionFrame.tsx` | Arrastre por la cabecera con imán, asa de tamaño, flechas. |
| Lienzo | `packages/ui/.../canvas/Canvas.tsx`, `layout.ts` | `nodeCoordinates="plane"`: los nodos libres usan coordenadas del plano y las tareas se apartan a su izquierda. |

## Coordenadas: un solo sistema, sin conversión

- La caja de una sesión u objeto es `x`, `y`, `width`, `height` del nodo del host, tal cual (enteros; pueden ser negativos). Es el mismo plano que pinta la app anterior: lo que se mueve en una se ve en el mismo sitio en la otra.
- La cámara es la misma transformación en las dos apps: `pantalla = plano · zoom + (x, y)`. Host `{x, y, zoom}` ↔ lienzo `{x, y, z}`; solo cambia el nombre. Al guardar se redondea (x, y a 2 decimales; zoom a 4) y el zoom se acota a 0,1–4 (el host admite hasta 10; el lienzo no).
- La única diferencia es el origen de la pantalla: `(x, y)` se mide desde la esquina del área del lienzo de cada app, y sus barras no ocupan lo mismo. Una cámara guardada por una app se ve desplazada esas decenas de píxeles en la otra.
- La cámara inicial del host `(0, 0, 1)` se trata como «sin elegir»: el lienzo encuadra solo. La app anterior hace lo mismo.
- Las tareas del harness no existen en el host: se pintan a la izquierda de todos los nodos (`origin` de `deriveLayout`), fuera del sistema guardado.

## Flujos

1. **Foto.** Cada relectura del proyecto (`state.get` con `workspaceId`) produce `layout`: cámara, espacios válidos y la caja y `spaceId` de cada sesión y de cada terminal (todo nodo `terminal` del host, con conversación o sin ella). Un `state.changed` global relee, con 300 ms de espera, todos los proyectos para `projects` (el abierto primero; después por uso y último acceso; 12 como mucho; la rama de cada uno se pregunta a Git).
2. **Colocar.** `arrangeSessions` deja cada sesión donde dice el host. «Sin posición» es no tener caja válida o compartir la esquina exacta con una sesión anterior (el host crea en 0,0): esas caen en el primer hueco libre de una rejilla y se guardan ahí una vez. Una caja menor que 380×320 se pinta con ese mínimo sin reescribirla.
3. **Mover y redimensionar.** `SessionFrame` mueve con `transform` mientras dura el gesto; al soltar, `useLayout` aplica el cambio como optimista y llama a `moveSession`, que envía por `node.update` solo los campos que cambian (nunca `data`). Si el host lo rechaza, se deshace y se enseña el error. Imán: bordes y centros de vecinos a menos de 6 px de pantalla; Alt lo suelta. Flechas: 8 px, 48 con Mayús.
4. **Crear sesión o terminal.** Nace en el centro de lo que se ve, o en el hueco más cercano; en un espacio vacío, en el origen (`useLayout.spot`). `node.create` lleva la caja (520×600 la sesión, 680×520 la terminal; las sesiones guardadas conservan su caja, también las de 520×660 de antes) y `data.spaceId`. Una terminal llega a la mesa por su propio canal antes que la foto del layout: mientras tanto su sitio sale de su documento (`placeHint`), para que no caiga un instante en la rejilla ni se guarde ahí.
5. **Espacios.** El principal (`''`, «Principal») son los nodos sin `spaceId` o con el de un espacio que ya no existe; los demás están en `workspace.spaces`, cada uno con su cámara. Crear, renombrar, reordenar (`space-order`) y borrar (`space-remove`) reescriben la lista entera con `workspace.update` partiendo de la última vista del main. Qué espacio se ve es preferencia de la ventana (`localStorage`, clave `phantom.space.<id>`, la misma de la app anterior). Alt+1…9 y la orden `space.go` del coordinador usan la lista `[Principal, …espacios]`.
6. **Cámara.** El `Canvas` se remonta por proyecto y espacio (`key`) y pide su cámara a `store.get`. `useLayout` sigue la vista y la guarda cuando lleva 700 ms quieta, solo si alguien la movió (puntero, rueda o teclado): abrir un proyecto no reescribe su cámara con el encuadre automático. `changeLayout` lleva el id del proyecto: una cámara que llega después de cambiar de proyecto se rechaza.
7. **Borrar un espacio y mover de espacio.** Borrar pide confirmación y dice cuántas cosas pasan al principal; el main reescribe primero `data.spaceId` de cada nodo de ese espacio (uno por `node.update`, partiendo de su `data` vigente: `spacePatch`) y solo después quita el espacio, así un fallo a medias no deja nada huérfano. Lo que se mueve conserva su caja: puede quedar encima de algo del principal. Pasar sesiones u objetos a otro espacio es el cambio `nodes-space` (misma escritura), desde el menú del nodo o la barra de la selección: ver [lienzo-seleccion-comentarios.md](lienzo-seleccion-comentarios.md). El principal no se borra ni se reordena.
8. **Crear una sesión en un punto.** `createSession(title, at)` (menú del fondo) la deja en el hueco libre más cercano a ese punto. Su proveedor y su título automático: [sesiones-host.md](sesiones-host.md).
9. **Proyectos.** El menú de la barra lista los recientes; elegir uno guarda las cámaras pendientes y llama a `workspace.open` con su carpeta. Renombrar envía `workspace.update { name }`; la carpeta no se toca.

## Límites y trampas

- **Selección múltiple** (2026-12-07): el `Canvas` selecciona varios nodos libres y los mueve en bloque con imán del conjunto ([lienzo-seleccion-comentarios.md](lienzo-seleccion-comentarios.md)). Movido de uno en uno, el imán sigue actuando solo sobre sesiones y terminales; los objetos no lo tienen.
- **Una terminal recién creada llega a la mesa antes que a la foto del proyecto** (la trae `TerminalController`; `WorkspaceController` relee 50 ms después de `state.changed`, o más tarde si ya estaba leyendo). Si en ese hueco se mueve, se recoloca o se pasa de espacio, `moveSession` y `moveNodes` releen el proyecto antes de rechazarla (`known`); sin eso salía «La sesión no pertenece al proyecto abierto».
- **Una terminal comparte el mínimo de las sesiones** (380×320): por debajo, xterm no tendría sitio.
- **No se puede** reubicar la carpeta de un proyecto (`workspace.relocate`) ni arrastrar un nodo a un espacio (se mueve desde el menú). Reordenar un espacio es de un puesto en un puesto, desde el selector. No hay controles que lo simulen.
- `workspace.update` sustituye `spaces` entero: dos ventanas que crean espacios a la vez pueden pisarse (gana la última).
- El color de los proyectos de la lista es fijo: el host no guarda uno.
- Sin proyecto abierto no hay lista de recientes: solo «Abrir otra carpeta».
- `store.set` del `Canvas` no avisa de paneos con rueda ni de zoom sin animación; por eso `useLayout` se suscribe a `subscribeView`.

## Cómo verificarlo

```sh
cd apps/desktop && node --test test/layout.test.mjs
PHANTOM_E2E_HOST_ROOT=<checkout del host> npx playwright test e2e/layout.spec.mjs   # tras npm run build
```

La E2E mueve y redimensiona una sesión, crea y renombra un espacio, guarda su cámara, intenta abrir una carpeta sin Git, reinicia host y app y compara con lo que el host tiene por su socket. Los arrastres se entregan como eventos de puntero al elemento: el tamaño de la ventana lo decide el gestor de ventanas.
