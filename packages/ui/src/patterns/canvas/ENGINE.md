# Motor del Canvas — especificación base

Estado: alpha. Alcance: **comportamiento del canvas** (cámara, entrada, animación, fondo, atención, rendimiento, varios canvas). Los nodos (`TaskNode`) se tratan como contenido; aquí solo se ajusta lo necesario para el nivel de detalle. Datos: **fixtures**, sin gestores ni backend reales.

Objetivo: una base pulida y **tematizable** para jugar en Storybook mientras la paleta, el movimiento y la densidad siguen sin decidirse. Todo lo visual del canvas sale de los tokens `--ph-canvas-*` del registro (`src/tokens/canvas.ts`, ADR 0011) y se puede sobrescribir desde los controles de la story `Playground`.

## 1. Cámara

- Estado `{ x, y, z }` en un store externo a React (objeto mutable + `subscribe`), no en `useState`.
- El plano recibe un único `transform: translate3d(x, y, 0) scale(z)` escrito en un `requestAnimationFrame`. Durante pan/zoom React **no** re-renderiza.
- React solo re-renderiza cuando cambia la **banda de detalle** (`far` < 0.6 ≤ `mid` < 1.1 ≤ `near`) o el **conjunto visible** de nodos.
- Zoom exponencial (`z *= exp(-deltaY * k)`), anclado al punto bajo el cursor, límites `0.1`–`4`.
- Histéresis de ±0.05 en los umbrales de banda para no parpadear: a la cercana se entra en 1,15 y se sale por debajo de 1,05 (`NEAR_FLOOR`).
- La cámara de cada canvas se guarda en su estado (ver §7) y se restaura.

## 2. Entrada (mouse, trackpad, teclado)

| Gesto | Acción |
|---|---|
| Rueda / dos dedos | Pan |
| Pinch (wheel con `ctrlKey`) o Ctrl/⌘ + rueda | Zoom hacia el cursor |
| Arrastrar el fondo | Pan (cursor **mano**: `grab` → `grabbing`) |
| Mantener Espacio + arrastrar | Pan sobre cualquier cosa (herramienta mano temporal) |
| Botón central + arrastrar | Pan |
| `+` / `−` / `0` / `1` | Acercar / alejar / 100 % / ajustar — **solo con el canvas enfocado** |
| Doble clic en nodo | Volar a ese nodo |

- El listener de `wheel` es `passive: false` y solo hace `preventDefault` dentro del viewport. Nunca se capturan teclas globales (el teclado pertenece a la terminal).
- Pointer Events con `setPointerCapture`; umbral de 3 px para distinguir clic de arrastre.

## 3. Animación ("que se sienta vivo")

- Un **único bucle rAF** por canvas; se detiene cuando no hay nada que animar.
- Pan con **inercia** al soltar (velocidad muestreada de los últimos ~80 ms, decaimiento exponencial).
- Zoom suavizado con amortiguador crítico hacia la cámara objetivo.
- `flyTo(rect)`: transición de cámara; si el destino está lejos, aleja y luego acerca (estilo van Wijk). Duración desde tokens de motion.
- Cambio de banda de detalle: fundido de `opacity` corto (token `--ph-canvas-motion-band`) en el contenedor de las tareas, **sin remontarlas**: cada banda tiene su nombre de keyframes y cambiar `data-detail` en el plano reinicia la animación.
- Pulso del estado `running` solo con `transform`/`opacity`; se pausa con `document.hidden` y con movimiento reducido mediante el eje `data-motion="paused"` en la raíz del lienzo (fija `--ph-motion-state`). Ningún estilo del lienzo sobrescribe `animation-play-state` de un componente ajeno (STANDARDS §3); las animaciones infinitas propias (cursor de la terminal, verbo en curso, barrido de carga del navegador) leen `--ph-motion-state`.
- `prefers-reduced-motion`: cámara instantánea, sin inercia, sin pulso.
- Solo se animan `transform` y `opacity`. Nunca `top/left/width/height`, nunca CSS `zoom`.

## 4. Fondo

- Rejilla dibujada con CSS en el **viewport** (no en el plano): `background-image` + `background-size = gap · z` + `background-position = offset de cámara`. Infinita y casi gratis.
- Variantes: `dots` | `lines` | `none` (prop `background`).
- Densidad adaptativa: al alejar, la rejilla salta a múltiplos (×4) con fundido entre niveles, para mantener la densidad visual constante.
- Color, tamaño de punto y separación desde tokens `--ph-canvas-grid-*`.

## 5. Atención fuera de pantalla ("lo que necesita de mí")

- Los nodos `blocked` y `review` que quedan fuera del viewport se muestran como **indicadores en el borde** del viewport, en la dirección donde están, con punto de estado y conteo agrupado si hay varios cerca.
- Clic en el indicador → `flyTo` al nodo y foco en él.
- Son botones accesibles (react-aria-components) con nombre tipo «2 bloqueadas a la derecha».
- La cabecera muestra un contador «Necesita de ti: N».

## 6. Rendimiento

- **Culling**: solo se montan los nodos que intersectan el viewport + 1 pantalla de margen. Índice espacial por rejilla hash (`spatialIndex.ts`).
- Aristas en un solo SVG, también recortadas al área visible.
- Nodos con `contain: layout paint style` y envueltos en `memo`; los huecos del lienzo (`TaskSlot`, `FreeSlot`) también, y `FreeSlot` solo se repinta si cambia su caja, su banda, `onscreen` o quien lo pinta.
- Regiones y títulos de columna pasan por el mismo recorte que los nodos; el SVG de aristas y regiones mide solo la parte visible del plano (`viewBox` sobre ese rectángulo), no el plano entero.
- La cámara se guarda en el store al asentarse (fin de gesto o de animación, `controller.onSettle`) y al desmontar, no en cada fotograma.
- `will-change: transform` en el plano **solo durante el gesto** (se quita al terminar para que el texto quede nítido).
- En `far` se pinta una versión mínima del nodo (punto + título + resumen).
- Sin `setInterval`, sin timers por nodo, sin blur ni filtros animados en nodos. **Únicas sombras permitidas en la caja del nodo:** `--ph-node-material` y, si te necesita, `--ph-node-needs` / `--ph-node-failed` (brillo interior y caídas cortas, desenfoque ≤ 28 px; medidas en `Stress 500` haciendo zoom, rinden igual que `--ph-shadow-raised`). En los pines de comentario, `--ph-shadow-raised`. Lo que va dentro de un nodo (cajones, insignias) se separa con borde u `outline`, no con sombra.
- Lo que flota sobre el plano en movimiento (indicadores de atención) usa `glassFlat`, sin `backdrop-filter`.
- Meta: **60 fps** en pan/zoom con 500 nodos; 0 commits de React durante un gesto.
- `PerfOverlay` (opcional, prop `debug`): FPS, ms/frame, nodos montados/total, commits de React.

## 7. Varios canvas (uno por repo)

- `canvasStore.ts`: mapa `workspaceId → { camera, selection }`, serializable.
- Solo **un** canvas montado a la vez (el activo). Los inactivos no tienen DOM, timers ni rAF.
- Cambiar de repo restaura su cámara al instante.

## 8. Qué NO hacer

- Cámara en estado de React.
- Animar propiedades de layout o usar `zoom`.
- `will-change` permanente.
- Montar todos los canvas a la vez.
- Timers por nodo, `setInterval`.
- Blur o filtros en nodos; en su caja, sombras distintas de `--ph-node-material`, `--ph-node-needs` y `--ph-node-failed`.
- `backdrop-filter` en lo que viaja con el plano o flota sobre él mientras se mueve.
- `key` de banda en un contenedor de nodos (remonta todo lo visible).
- Capturar teclas globales o el zoom del navegador fuera del canvas.
- Librerías de pizarra (tldraw, React Flow) en esta etapa.

## 9. Stories (Patterns/Canvas)

`Default`, `Playground` (controles: fondo, color/tamaño/separación de rejilla, intensidad de movimiento, debug), `Far`, `Mid`, `Near`, `Blocked`, `Empty`, `Busy`, `Matrix`, `Dots`, `Lines`, `NoBackground`, `Attention` (cámara lejos de los bloqueados), `FlyTo`, `Selection` (selección múltiple de nodos libres, con prueba de interacción), `ReducedMotion`, `Stress100`, `Stress500`, `Stress1000`, `MultiRepo` (10 repos con selector).

## 10. Implementación (v0.1)

Archivos: `engine/camera.ts` (matemática pura: bandas, zoom anclado, fit, trayectoria van Wijk), `engine/useCamera.ts` (controlador con el bucle rAF, inercia, amortiguador y `flyTo`), `engine/useCanvasInput.ts` (listeners nativos sobre el viewport), `engine/spatialIndex.ts`, `engine/canvasStore.ts`, `CanvasBackground`, `AttentionIndicators`, `PerfOverlay`.

- **Suscripción de React.** `useSyncExternalStore` con instantáneas de texto: la banda y el rectángulo montado, que es el viewport + 1 pantalla ampliado al borde de las celdas de culling. La celda crece con el alejamiento (`cullCell(z)`: 512 px del plano a z ≥ 1, ×2 por cada mitad de escala), así en pantalla mide siempre ~500–1000 px y el pan en far no cruza una celda por fotograma. Misma clave, mismo conjunto montado: React solo hace commit al cruzar una celda o cambiar de banda. Los indicadores de atención usan otra instantánea (agrupación por borde y tramo, 5 tramos por borde), calculada una vez por fotograma y guardada con su clave. Una tercera dice qué nodos libres están en el viewport estricto (`onscreen`).
- **Layout por banda.** `deriveLayout(tasks, { detail })` calcula el alto de los nodos según el detalle (`nodeHeight(task, detail)`), así que las posiciones cambian al cambiar de banda. El ajuste (`fit`) prueba near → mid → far y se queda con el primer encuadre cuya banda coincide con su layout. `Default` arranca ajustado; con `defaultZoom` arranca en esa escala anclado al origen.
- **Plano.** Títulos de columna (Lista, En curso, Revisión/Bloqueada, Completada y, si hay, Cancelada) sobre las columnas. Aristas con flecha (`markerUnits = strokeWidth`, escala con `--ph-canvas-edge-width`) que salen y entran a la altura del título.
- **Far legible.** El nodo far muestra punto, título y resumen con tamaños del plano `--ph-canvas-far-*` (título 28 px, resumen 22 px): el texto queda ≥ micro (11 px) en pantalla hasta z ≈ 0.5. Por debajo es vista de conjunto.
- **Rutas de scope.** Una línea por archivo; si no cabe, se recorta por `/` desde el principio (`…/canvas/TaskNode.tsx`) y, en último caso, elipsis. La ruta completa queda en `title`.
- **Fondo.** Dos capas (nivel fino y ×4) con `--m`, `--x`, `--y` escritos por frame; la capa fina se funde entre z·4ᵏ = 1 y 0.25. Se corrige la rejilla v0, cuyo `background-size` de un solo valor dejaba una fila de puntos suelta.
- **Movimiento.** Duraciones desde tokens (`--ph-canvas-motion-fly`, `-zoom`, `-inertia`, `-band`) multiplicadas por `--ph-canvas-motion-scale` (0 = instantáneo). Se leen con `getComputedStyle` al empezar un gesto, no por frame.
- **Pulso.** Se pausa con `document.hidden` o movimiento reducido (`data-motion="paused"` en la raíz). Fuera de pantalla los nodos se desmontan por culling; dentro del margen de una pantalla siguen montados, y los nodos libres reciben `onscreen = false` para no pintar lo caro (la terminal de `SessionNode`).
- **Teclado.** Además de la tabla del §2, con el plano enfocado las flechas mueven 64 px. Los nodos culled no están en el orden de Tab; los indicadores de atención y `flyTo` dan acceso a lo importante fuera de vista. Si el nodo enfocado se desmonta, el foco vuelve al plano.
- **Varios canvas.** El `Canvas` recibe `store` y usa `workspace.id`; la cámara se guarda en cada frame escrito y se restaura al montar. Para cambiar de repo se remonta con `key` (la story `MultiRepo` usa Tabs con un solo panel montado).
- **API.** Props nuevas: `defaultCamera`, `background`, `debug`, `reducedMotion`, `store`, `handleRef` (`flyToTask`, `fit`, `getCamera`). Se retiran `zoom`/`onZoomChange` (la cámara ya no es estado de React).
- **Fixtures** (`__stories__/fixtures.ts`, solo Storybook: ningún archivo de runtime importa de `__stories__/`). `generateWorkspace({ seed, count })` (mulberry32) genera tareas con dependencias hacia tareas previas y cards; `repoWorkspaces` son 10 repos generados.

## 11. Nodos libres (2026-12-03)

- `Canvas` recibe `nodes` (`CanvasFreeNode`, solo datos): cada uno trae su caja (`x`, `y`, `width`, `height`) y puede declarar `attention` para los indicadores del borde. Los pinta un único `renderNode(id, detail, onscreen)` estable (`useCallback`); `render` por nodo queda `@deprecated` porque un closure por nodo impide memoizar el hueco. Van a la derecha de las tareas; entran en el culling, en `fit` y en `flyToTask` como cualquier nodo.
- **`nodeCoordinates`.** `'zone'` (por defecto): las cajas son relativas a una zona a la derecha de las tareas y no pueden ser negativas. `'plane'` (2026-12-07): las cajas son coordenadas del plano tal cual, también negativas; entonces son las tareas las que se apartan: `deriveLayout` recibe un `origin` a la izquierda de todos los nodos libres (`min(0, x mínima) − hueco − ancho de tareas`). El `CanvasLayout` publica `x`/`y` porque su caja ya no empieza en (0,0); `fit`, el culling y la capa SVG usan esa caja.
- **Guardar la cámara.** `store.set` solo se llama al acabar un gesto o una animación y al desmontar: un paneo con rueda o un zoom instantáneo (movimiento reducido) no avisan. Quien necesite cada cambio sigue `subscribeView`.
- **Caja fija.** A diferencia de `TaskNode`, un nodo libre no cambia de alto con la banda: nada se mueve al cruzar un umbral.
- **Fuera del fundido de banda.** Se montan en un contenedor sin `key` de banda para conservar su estado (lo que escribes). Mientras hay foco en un campo de dentro, o el nodo declara `hold`, su banda no cambia.
- **Volar a un nodo libre** lleva a z = 1,25 y lo deja en la banda cercana: es donde se trabaja con él. Si a esa escala no cabe en el alto libre, baja hasta caber (`focusZoom`), sin pasar de 1,05, el mínimo que sostiene la cercana. El vuelo llega con esa banda puesta (`FlyOptions.band`): viniendo de la media, 1,05–1,15 no alcanzaría el umbral de entrada.
- **Lo que tapan los instrumentos** (`occludeLeft`, `occludeTop`, `occludeBottom`, en px de pantalla). `flyToTask` no centra en el viewport sino en lo que queda libre (`focusTarget` en `engine/camera.ts`): si el nodo cabe en el alto libre, centrado. A 1440×900 quedan unos 756 px: una sesión de 600 cabe a 1,25 (750 px) y una guardada de 660 baja a 1,15. Si no cabe ni a 1,05 (más de 720 de alto, o el centro de mandos crecido), su borde inferior queda en el borde libre de abajo y lo que sobra sale por arriba, porque lo que se usa de una sesión (campo, modelo, esfuerzo, permisos) está abajo. De `occludeBottom` solo cuenta hasta el 40 % del alto (`OCCLUDE_BOTTOM_MAX`).
- **Rueda.** Dentro de `[data-canvas-scroll]` con desbordamiento, la rueda desplaza ese contenido y no se escapa al lienzo al llegar al final. Ctrl/⌘ + rueda sigue siendo zoom.
- **Doble clic** sobre un control o sobre texto que se desplaza no vuela.
- `fitPadding`: aire de «Ajustar», para lo que tapan las barras que flotan.

## 12. Selección múltiple, pins y menú contextual (2026-12-07)

Solo de **nodos libres** (las tareas no se mueven: su sitio lo decide el layout). La matemática es pura (`selection.ts`: marco, sumar y quitar, caja del conjunto, imán, paso de las flechas) y los gestos viven en `engine/useSelection.ts`, con listeners nativos en captura sobre el viewport: nada de esto renderiza React mientras dura el gesto.

- **Props.** `selection` / `onSelectionChange` (controlada; sin ella el lienzo lleva la suya), `onNodesMove(ids, dx, dy)`, `onNodesRemove(ids)`, `expandSelection(ids)`, `onPoint(hit)` y `onMenu(hit)`. `CanvasHit` trae el nodo (si lo hay), el punto en coordenadas de los nodos libres, el punto dentro del nodo en fracción de su caja (`at`) y el de la ventana.
- **Gestos** (herramienta Seleccionar). Mayús + clic sobre un nodo lo suma o lo quita. Mayús + arrastrar el fondo dibuja el marco y suma lo que toca (no hace falta encerrarlo). Un clic sin Mayús sobre un nodo deja solo ese; uno en el fondo vacía la selección. Arrastrar el fondo sin Mayús sigue moviendo el lienzo. `Esc` vacía la selección, y cancela un marco o un arrastre en curso.
- **Uno solo no es asunto del lienzo.** Con un nodo seleccionado no se pinta anillo ni se interceptan teclas: lo mueve, lo redimensiona y lo cierra su propio marco (el de quien lo pinta). El anillo (`data-picked` en `[data-canvas-slot]`) y lo demás empiezan con dos.
- **Mover en bloque.** Con dos o más, la cabecera (`<header>`) de cualquiera de los seleccionados es el asa del conjunto: el gesto se corta en captura y el marco propio del nodo no lo ve. Durante el arrastre los `slot` llevan un `transform` (y `data-moving`); al soltar se avisa una vez con `onNodesMove` y quien monta la mesa guarda las cajas. El imán pega la caja **del conjunto** a los vecinos que no se mueven (bordes con bordes y centro con centro, a 6 px de pantalla; `Alt` lo suelta). Las flechas mueven 8 px del plano y 48 con Mayús, con el foco en el plano o en un nodo, nunca dentro de un campo. `expandSelection` añade lo que viaja con la selección sin estar en ella (lo que encierra un grupo).
- **Borrar.** `Supr` o `Retroceso` con dos o más avisa con `onNodesRemove`; el lienzo no borra nada. Qué es cerrar, qué es borrar y la confirmación son de quien monta la mesa.
- **Menú contextual.** `onMenu` con el clic derecho sobre un nodo o el fondo; no dentro de un campo de texto, una página (`webview`) ni una terminal, donde el clic derecho es suyo. El lienzo no pinta el menú.
- **Herramienta Comentario.** Con `tool="comment"`, un clic (no un arrastre) en el fondo o sobre un nodo avisa con `onPoint` y no activa lo de debajo; el fondo no se mueve. El pin y el hilo los pinta quien monta la mesa.
- **Lector de pantalla.** Una región `status` dice «N seleccionados» cuando hay dos o más; la ayuda del plano nombra los gestos.
- **Trampa.** `useCanvasInput` recibe `onBackgroundDown`: si devuelve `true`, el gesto es de la selección y el lienzo no se mueve. Un nodo que quiera ser arrastrable en bloque necesita un `<header>`: es lo único que se toma como asa.
