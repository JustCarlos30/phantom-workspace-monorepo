# Motor del Canvas — especificación base

Estado: alpha. Alcance: **comportamiento del canvas** (cámara, entrada, animación, fondo, atención, rendimiento, varios canvas). Los nodos (`TaskNode`) se tratan como contenido; aquí solo se ajusta lo necesario para el nivel de detalle. Datos: **fixtures**, sin gestores ni backend reales.

Objetivo: una base pulida y **tematizable** para jugar en Storybook mientras la paleta, el movimiento y la densidad siguen sin decidirse. Todo lo visual del canvas sale de tokens `--ph-canvas-*` y se puede sobrescribir desde los controles de la story `Playground`.

## 1. Cámara

- Estado `{ x, y, z }` en un store externo a React (objeto mutable + `subscribe`), no en `useState`.
- El plano recibe un único `transform: translate3d(x, y, 0) scale(z)` escrito en un `requestAnimationFrame`. Durante pan/zoom React **no** re-renderiza.
- React solo re-renderiza cuando cambia la **banda de detalle** (`far` < 0.6 ≤ `mid` < 1.2 ≤ `near`) o el **conjunto visible** de nodos.
- Zoom exponencial (`z *= exp(-deltaY * k)`), anclado al punto bajo el cursor, límites `0.1`–`4`.
- Histéresis de ±0.05 en los umbrales de banda para no parpadear.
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
- Cambio de banda de detalle: fundido de `opacity` corto (token `motion.duration.fast`).
- Pulso del estado `running` solo con `transform`/`opacity`; se pausa fuera de pantalla y con `document.hidden`.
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
- Nodos con `contain: layout paint style`.
- `will-change: transform` en el plano **solo durante el gesto** (se quita al terminar para que el texto quede nítido).
- En `far` se pinta una versión mínima del nodo (punto + título + resumen).
- Sin `setInterval`, sin timers por nodo, sin sombras ni filtros en nodos.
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
- Sombras, blur o filtros en nodos.
- Capturar teclas globales o el zoom del navegador fuera del canvas.
- Librerías de pizarra (tldraw, React Flow) en esta etapa.

## 9. Stories (Patterns/Canvas)

`Default`, `Playground` (controles: fondo, color/tamaño/separación de rejilla, intensidad de movimiento, debug), `Far`, `Mid`, `Near`, `Blocked`, `Empty`, `Busy`, `Matrix`, `Dots`, `Lines`, `NoBackground`, `Attention` (cámara lejos de los bloqueados), `FlyTo`, `ReducedMotion`, `Stress100`, `Stress500`, `Stress1000`, `MultiRepo` (10 repos con selector).
