# Diseño de Phantom Workspace

Registro de lo decidido. Los valores viven en `packages/ui/src/tokens/`; aquí solo el porqué.

## Dirección

Profundidad y vidrio. Referencias: iOS 27, macOS 27 y One UI 9. Se rechaza el patrón plano de las herramientas de desarrollo (paneles grises idénticos, color solo en la sintaxis).

## Cinco reglas de color

1. Calma en lo grande, color fuerte en lo pequeño.
2. Cada color tiene versión viva (puntos, iconos, rellenos) y versión texto.
3. El estado nunca es un fondo lavado: punto o icono más palabra.
4. El color del proyecto es el ambiente: tiñe el lienzo y lo recoge el vidrio.
5. Vidrio solo en lo que flota; el contenido es opaco.

## Estructura de tokens

- **Neutros**: `canvas`, `surface`, `well`, `bg-elevated`, `fill*`, `border*`, `ink*`. H 265 con croma mínimo.
- **Sistema**: `sys-<tono>` (vivo) y `sys-<tono>-text` (texto ≥ 4,5:1); `sys-<tono>-soft` solo para selección y diff.
- **Ambiente**: `ambient`, `tint`, `tint-soft` según `data-ambient`; de ellos salen `focus`, `selection`, `link`, `canvas-ambient` y `glass-tinted-bg`.
- **Vidrio**: `glass-bg`, `glass-blur`, `glass-saturate`, `glass-edge`, `glass-highlight`, `glass-shadow`. Respaldo opaco en `bg-elevated`.
- **Roles**: `action`, `working`, `attention`, `danger`, `success`, `alert-*`, `ansi-*`, `syntax-*`, `diff-*`, `terminal-*`.

## Contrato de uso

Qué color aparece, cuándo y sobre qué.

| Situación | Superficie | Color | Forma |
| --- | --- | --- | --- |
| Reposo | Lienzo con ambiente y paneles opacos | Ninguno | Texto en tinta |
| Acción principal | Cualquiera | Tinta (`--ph-action`) | Botón lleno |
| Foco, selección, enlace | Cualquiera | Color del proyecto (`--ph-tint`) | Aro, fila, texto |
| Trabajando | Panel o vidrio | Verde vivo | Punto + palabra |
| Necesita atención | Panel o vidrio | Amarillo vivo | Punto o icono + palabra |
| Error | Panel o vidrio | Rojo | Icono + palabra |
| Listo | Panel o vidrio | Ninguno (neutro) | Check en ink-2 + palabra |
| En pausa | Panel o vidrio | Ninguno (neutro) | Punto en ink-3 + palabra |
| Aviso flotante | Vidrio | Solo el icono | Toast |
| Aviso en línea | Opaco neutro (`bg-elevated`) | Solo el icono | Icono + título |
| Acción destructiva | Diálogo | Rojo solo en el botón | Botón |
| Salida de terminal, sintaxis y diff | Hundido opaco (`well`) | Versión texto de cada tono | Texto |

Nunca: un color de estado como fondo de panel; dos vidrios teñidos a la vez; un estado comunicado solo con color.

**Listo es neutro.** Deja de ser verde: check SVG (trazo 1.5) en `ink-2` y la palabra en tinta. El verde vivo queda solo para «Trabajando», para que ambos estados no se confundan. `--ph-success` se mantiene para alertas de éxito y diff añadido.

**Paleta.** Morado y rosa conservan valores propios, no los de Apple. La paleta actual es la de por defecto, extensible por la regla de tonos.

## Decisiones (2026-12-02)

- Oscuro por defecto, con claro par.
- Acento = color del proyecto.
- Acción en tinta, no en color.
- Ocho tonos de sistema: rojo, naranja, amarillo, verde, cian, azul, morado y rosa.
- Vidrio solo en lo que flota.

## Propuesta del 2026-12-02 (pendiente de ajuste visual)

Valores en `packages/ui/src/tokens/`; piezas de muestra provisionales en `FoundationKit.tsx`.

### Espaciado

Las cajas están definidas por nivel (`--ph-inset-control`, `row`, `group`, `panel`, `window`, `menu`) y la separación por relación (`--ph-gap-inline`, `related`, `group`, `section`). Nadie lleva margen propio: el contenedor separa con `gap`. Así el mismo nivel se ve igual en cualquier sitio y la densidad cambia en un solo punto (`data-density="compact"`).

### Forma

Radios `mark`, `control`, `group`, `panel`, `window` y `pill`. Regla concéntrica: radio interior = radio exterior − relleno (menú 14 con relleno 4 → ítem 10). Lo anidado así se ve alineado en las esquinas.

### Elevación

Cuatro planos: hundido (`well`), plano (`surface` + `border`), elevado (`bg-elevated` + `shadow-raised`) y flotante (vidrio + `shadow-float`). Cada plano se lee sin explicación; solo lo flotante lleva vidrio y sombra larga. Lo flotante nace de su origen: aparece a `--ph-float-offset` del control y crece desde él.

### Foco y selección

El aro de foco aparece solo con teclado, nunca con clic de ratón. El campo marca foco con borde fino, sin halo. Seleccionado = relleno `--ph-selection`, sin borde.

### Movimiento

Salir es más rápido que entrar (`exit` 140 ms frente a `float` 280 ms). Pulsar cambia el relleno sin deformar (variante final por elegir, ver «Densidad, avisos y pulsación»); el resorte tiene un solo rebote leve. Con `prefers-reduced-motion` las duraciones pasan a 0 y no hay escala.

### Iconografía

Hugeicons (trazo redondeado de 1,5), decidido el 2026-12-02. Solar gustó como segunda opción. `Icon` de `FoundationKit` pinta Hugeicons a 14, 16 y 20 px.

### Densidad, avisos y pulsación (2026-12-02)

- Densidad holgada por defecto (control 2,25 rem, fila 2 rem, relleno de fila 0,75 rem) y compacta opcional con `data-density="compact"`.
- Los avisos entran y salen por la derecha (`--ph-toast-shift`); con movimiento reducido solo cambia la opacidad.
- Pulsar no deforma por defecto: cambia el relleno. La variante final queda por elegir entre relleno, atenuar (`--ph-press-dim`) y escala (`--ph-press-scale`), conmutables con `data-press`.

## Componentes (desde 2026-12-02)

Los fundamentos quedan como punto de partida: lo que cambie después parte de `packages/ui/src/tokens/`. Las normas están en `docs/STANDARDS.md` y la decisión de fuente única en el ADR 0005.

La librería vive en `packages/ui/src/components/` (35 piezas): Titi, Icon, Spinner, Button, IconButton, Chip, Status, Switch; Field, TextField, SearchField, TextArea; Checkbox, SegmentedControl, ToggleButton, Slider, RadioGroup; Popover, Menu, Select, Tooltip, Dialog, Toast; Surface, Row, Separator, Kbd, Badge, Tabs, ProgressBar, Skeleton, EmptyState, Notice, Disclosure y ProjectMark.

Todo lo que muestra Storybook sale de ahí (decisión de Carlos, 2026-12-02): las páginas de Foundations y el patrón Canvas usan los componentes reales y solo tokens vigentes. Se retiraron `FoundationKit`, las clases de control de `specimen.css` y `docs-kit/TokenTable`. El marco de Storybook lleva tema propio (`packages/ui/.storybook/theme.ts`, traducción a hex del tema oscuro).

### Relieve y material en los controles (2026-12-02)

Los controles se sentían planos frente a las referencias (iOS, macOS, One UI). Ahora:

- Lo que tiene peso lleva relieve: brillo superior, canto fino y sombra de contacto (`--ph-control-highlight`, `-edge`, `-shadow`, `-sheen`), que se aplana al pulsar.
- Lo hundido lleva sombra interior (`--ph-well-shadow`); pistas y pulgares deslizantes usan `--ph-track` y `--ph-thumb-raised`.
- La acción destructiva es rojo profundo con texto blanco (`--ph-danger-fill`, `--ph-on-danger`), no rojo vivo con texto negro.
- Botón y chip tienen variante teñida (color del proyecto) y de vidrio; el vidrio solo encima de contenido. `shape="pill"` da la cápsula de las barras flotantes.
- El interruptor lleva pulgar blanco con sombra en los dos temas y la pista encendida usa `--ph-control-on`.
- Los puntos de estado vivos llevan un halo suave de su color; «Error» es icono más palabra.
- Anchos de lo que flota, grosor de línea, duraciones de actividad, escalas de entrada y el orden de apilado son tokens (`--ph-width-*`, `--ph-line`, `--ph-duration-spin|pulse|sweep`, `--ph-scale-*`, `--ph-z-*`).

## Titi, primera pantalla y barra lateral (2026-12-02)

- **Titi es la presencia del agente**, no un adorno (decisión de Carlos). Componente `Titi`: cuerpo blanco y ojos oscuros en los dos temas; la cara sigue al estado (reposo, trabajando, atención, error, listo, en pausa) y el punto de estado va sobre el hombro. La palabra la pone quien lo contiene. Trabajando flota y parpadea; con movimiento reducido queda quieto. Dibujo provisional.
- **Primera pantalla:** el lienzo vacío recibe con Titi grande, el nombre del proyecto y una sola acción principal («Nueva sesión»). Ejemplo en `Examples/Mesa` (escena vacía).
- **Barra lateral de V3** (`Patterns/Sidebar`): **retirada** el 2026-12-02 por decisión de Carlos, junto con sus pruebas de Storybook (`Examples/Primera pantalla` y las variantes de material y tono de `Examples/Mesa`; material y tono siguen en los controles del Playground). La sustituye la barra de sesiones de la mesa. Su modelo de datos vive en `packages/ui/src/patterns/mesa/model.ts`.
- Tokens nuevos: `--ph-width-sidebar`, `--ph-width-rail`, `--ph-size-titi-*`, `--ph-titi-body|eyes|shadow|drift`, `--ph-duration-drift|blink`.

## Propuesta: la mesa y los materiales (2026-12-02, en evaluación)

- **La mesa:** el lienzo ocupa la ventana; encima flotan tres instrumentos con una sola pregunta cada uno: sesiones (¿quién me necesita?), barra superior (¿dónde estoy?) y dock (¿qué hago?, con el único Titi). Ver `Examples/Mesa`.
- **Vidrio para lo pasajero** (menús, popovers, avisos, bandeja abierta); **satín para lo que se queda** (barra, dock): opaco, con el color del proyecto en un brillo arriba (`--ph-satin-bg`, `--ph-satin-tint`) y un canto de luz (`--ph-glass-edge`). Motivo: en Linux el desenfoque es poco fiable y ninguna herramienta de agentes revisada usa translucidez en su estructura.

### Materiales y ámbitos (ADR 0006)

- **Satín profundo** (`data-satin="deep"`; ya no es el tono por defecto: desde 2026-12-03 los instrumentos van en neutro y el índigo es de Phantom): el índigo de Titi cae a un negro azulado, con el brillo y el canto del Badge. El lienzo lo sigue con `data-canvas="deep"`.
- **Ejes en `src/tokens/axes.ts`**, como `data-density`: `data-sheet` (estados translúcidos con relieve dentro de lo que flota y se queda), `data-dots="plain"` (puntos sin halo) y `data-canvas="deep"`. Ningún patrón sobrescribe el interior de un componente.
- **Instrumentos:** `Patterns/Mesa/Phantom` (con `Composer` y `VoiceAura`), `Patterns/Mesa/Dock`, `Patterns/Mesa/TopBar` y `Patterns/Mesa/SessionRail` (documentada, pero la mesa ya no la monta: su contenido vive en la conversación de Phantom). El dock es una píldora con relleno de menú (concéntrica con sus controles); la barra de sesiones y la barra superior son cajas de grupo con `--ph-inset-sidebar` (la superior se alinea con la cabecera de la de sesiones, 2026-12-03). A la orilla de la ventana, `--ph-inset-float`.

### Barra de sesiones como Finder (2026-12-02)

Carlos la vio genérica y apretada frente a macOS: el relleno de menú (4 px) pegaba filtro y filas al canto, cada cabecera llevaba chevron, icono, título y cuenta, las filas tenían dos líneas con el repositorio cortado y la palabra de estado comía el título. Eligió el modelo de Finder:

- **Espacio interior por regla.** Token nuevo `--ph-inset-sidebar` (0,75 rem; 0,5 en compacta): la selección no toca el canto. Tres franjas (filtro, secciones, uso) separadas por `--ph-gap-related`.
- **Secciones de Finder.** `DisclosureGroup variant="sidebar"`: título pequeño en `ink-3`, sin icono ni líneas; el chevron al final, visible en hover, con foco o con la sección cerrada.
- **Una línea, un dato.** Punto, título y un solo dato a la derecha (motivo, plan o tiempo). Repositorio y agente pasan al nombre accesible y al título del menú de la fila.
- **Filtro sin losa.** `Field`/`SearchField` `variant="fill"`: relleno suave sin hueco ni borde en reposo.
- **Lo que no cabe se desplaza** y se funde al llegar al pie; «Mostrar N más» despliega ahí mismo en lugar de mandar a la búsqueda.

Ajuste del mismo día: el punto de estado no decía de quién era la sesión y todo seguía apretado. Ahora:

- **Marca del agente en lugar del punto.** Claude, Codex y OpenCode entran al registro de iconos como marcas rellenas (Simple Icons, CC0), en gris y algo más pequeñas que la caja para pesar como un trazo; una terminal lleva su icono. `Row` con `icon` y `status` pone el estado en el icono: señal amarilla o roja en la esquina (el icono se recorta alrededor) y respiro mientras trabaja.
- **Solo el título; el detalle, al pasar.** La fila ya no lleva dato a la derecha. Una tarjeta (`PopoverPanel` no modal, anclada al canto de la barra) cuenta estado y motivo, repositorio y rama, agente, cuánto lleva, cuándo cambió y el plan. Sale a los 600 ms como un tooltip, al momento al recorrer la lista y con el teclado.
- **Conteo en las cabeceras**, al final; en hover cede su sitio al chevron.
- **Más aire.** Filas cómodas (2,5 rem) y `--ph-gap-group` entre secciones.

### Barra superior: lugar y vista (2026-12-02)

Carlos pidió alinearla con la mesa y mejorar su UX y DX. Eligió la vista de Figma/Miro y el menú de proyectos con punto y rama:

- **Dos respuestas a «¿dónde estoy?».** Proyecto (punto, nombre, rama) y distancia al lienzo: «− 100 % +», con el porcentaje real del `Canvas`. El porcentaje abre el menú de vista (Acercar, Alejar, Ajustar todo, Tamaño real) con las teclas del lienzo; la barra las enseña pero no las registra.
- **Menú de proyectos como el lugar.** Cada fila: punto, nombre y rama a la derecha; el activo con el check de la selección. «Abrir carpeta…» aparte y solo si hay manejador.
- **Alineada con la barra de sesiones** (2026-12-03, Carlos): mismo material, radio de grupo, `--ph-inset-sidebar` y controles de radio de control; su fila queda a la altura del filtro. El brillo del satín se reparte sobre el alto de la ventana (`--ph-satin-size`), no sobre el del instrumento, para que barras y dock compartan la luz.
- **Instrumentos compactos** (2026-12-03, Carlos los vio demasiado grandes): la barra de sesiones y la superior declaran `data-density="compact"` en su raíz (se cambia pasando otro `data-density`); el lienzo sigue holgado. Barra superior 44 px, filas de sesiones 32 px (`--ph-size-row-comfortable` baja a 2 rem en compacta). Cada instrumento mide lo que su pregunta pide; comparten material, radio, borde superior y línea central, no el tamaño. El dock se queda holgado (44 px): es la acción.
- **Carpeta en lugar del punto** (2026-12-03, Carlos): el punto significa estado, así que un proyecto verde se leía «Trabajando». Se compararon monograma, carpeta teñida y avatar; Carlos eligió la carpeta. `ProjectMark` es una carpeta en el color del proyecto, siempre junto al nombre. «Abrir carpeta…» lleva `+` para no confundirse con un proyecto.
- **API.** `zoom` y `onViewAction(action)` sustituyen a `onZoomIn`/`onZoomOut`/`onFit`; `bindCanvasView(ref)` la conecta a un `Canvas`, que gana `onZoomChange` (por porcentaje entero), `zoomTo` y `CANVAS_ZOOM_STEP`. Token nuevo: `--ph-measure-branch`.

## El dock como centro de mandos (2026-12-03)

Carlos eligió el dock como núcleo de la interacción, como la barra inferior de Figma y Miro. Responde a tres verbos más la presencia: **pedir** a un agente, **crear** en el lienzo e **ir** a algo, con Titi diciendo qué pasa. El dock es global y no cambia con la selección; lo contextual irá junto al objeto. Plan por fases:

1. **Alineación con la barra de sesiones (hecha).** Material, luz y medidas las resuelve «Barra superior: lugar y vista» (`--ph-satin-size`, instrumentos compactos, dock de 44 px). Aquí, la tarjeta al pasar de la barra pasa a ser `HoverCard` (`packages/ui/src/patterns/mesa/HoverCard.tsx`), lista para que la reutilice el dock: nace del canto de su instrumento.
2. **Registro de comandos (hecho).** Nombre, icono, atajo y superficies de cada acción en un solo sitio (ADR 0007). El dock y el menú de las filas ya leen de él. La vista del lienzo se queda en la barra superior: sus teclas son del lienzo con foco.
3. **Phantom, la isla (hecho, alpha, 2026-12-03).** El chat lateral desaparece. Phantom es el corazón de la mesa y por eso es lo único con diseño propio (`packages/ui/src/patterns/mesa/Phantom.tsx`):
   - **La barra de sesiones es el centro de navegación** (Carlos, 2026-12-05): se queda grande, como el panel de capas de Figma: a toda la altura de la ventana, 320 px (`--ph-width-nav`), filas de 32 px y texto de control. No se adelgaza para dar sitio al lienzo.
   - **Un solo material para todos los instrumentos** (Carlos, 2026-12-05): Phantom va en el mismo satín neutro que la barra superior, la barra del lienzo, el dock y la barra de sesiones, y sigue el tema. Antes llevaba el índigo de Titi y era oscuro también en tema claro: tres barras con tres materiales se leían como tres apps. El índigo queda solo en Titi. Su campo va en relleno (`--ph-fill`, translúcido en `data-sheet`), como el campo de una barra: no abre un pozo.
   - **Pequeña: píldora y una línea.** Cerrada es una píldora (Titi y el campo `Composer`: «Pide o busca…», destino delante, `/` comandos del registro, `Ctrl K`). Si pasa algo, una sola línea encima: el aviso (palabra de estado, sesión, lo que pide, `+N` y el verbo que lo resuelve) o lo que Phantom hace ahora (el paso en curso; si corta trabajo, «Ahora no» y su verbo). No hay pila ni frase grande: el centro de mandos no crece solo.
   - **La barra lateral vive en la conversación.** La mesa ya no monta `SessionRail`. Titi abre la isla hacia arriba y dentro está todo: «Te esperan» (avisos enteros, con «Luego»), «Trabajando», «En reposo», «En el lienzo» (filas `Row`; elegir una hace que el campo le hable a ella), «Lo que has pedido» (tu línea tras «›» y los pasos, que son ids del registro) y el uso de proveedores al pie. Los grupos se separan por rótulo y línea, no por cajas.
   - **Lo que te necesita: la cosa, no la cuenta.** Phantom lo cuenta sin que preguntes; no hay contador ni punto amarillo. Un solo Titi por escena, sin punto: la cara dice el ánimo.
   - **Phantom y el dock conviven.** Abajo, en el centro, dos piezas a la misma altura y con la separación de lo relacionado: Phantom (pedir y lo que te necesita; índigo) y el `Dock` (crear; neutro). El dock son las herramientas, como la barra inferior de Figma: los comandos de la superficie `dock` del registro (terminal T, navegador B, nota N) y «Nueva sesión» (A), la única acción en tinta. Ya no lleva Titi, voz, bandeja ni búsqueda: son de Phantom. Phantom crece hacia arriba; el dock no se mueve.
   - **Espacios por regla.** En la isla y el campo solo hay rellenos por nivel (`--ph-inset-sidebar` en la superficie de la isla y del dock, el mismo aire que la barra superior; `--ph-inset-row` en filas) y separaciones por relación (`--ph-gap-stack`, `inline`, `related`); nada lleva margen ni `--ph-space-*` suelto. Radio de ventana con relleno de menú. El desplazamiento de la conversación no enseña barra (`scrollbar-width: none`, como las pestañas): el contenido se desvanece arriba y abajo para decir que hay más.
   - **La voz (2026-12-03).** Se le habla a Phantom, no se dicta en un campo: no hay botón de micrófono. Se pulsa a Titi (`voice.toggle`, tecla V) y Titi se adelanta y late con la voz; la conversación se abre con su propio botón (el cheurón). Mientras escucha, el campo dice «Te escucho…», escribe lo que oye y lo deja para corregir o enviar con Enter. En toda la mesa, `VoiceAura` (`packages/ui/src/patterns/mesa/VoiceAura.tsx`) un vórtice: anillos de luz que nacen en el borde de la mesa y caen girando hacia Titi (su posición llega en `--voice-x` / `--voice-y`), y al callar todo se recoge en él; con los colores de sistema que ya existen (`--ph-sys-purple`, `-blue`, `-cyan`, `-pink`; sin color nuevo), sobre el lienzo y bajo los instrumentos; el lienzo se apaga un punto. Sigue el volumen real del micrófono con `--voice-level` (0–1), que `useVoice` escribe en la raíz de la mesa (lo heredan el aura y Titi) sin volver a pintar React; el atajo se enseña en el propio campo («V hablar») y enviar lleva una flecha (`arrow-up`) distinta del cheurón de la conversación; sin micrófono gira sola y con movimiento reducido queda quieta. Es decorativa: que escucha lo dicen Titi y el campo. **Cierre del dictado (2026-12-07):** lo dictado se suma a lo ya escrito y, al parar, queda en el campo (el de Phantom toma el foco); no se envía solo. Sin motor de voz o sin micrófono no se abre y un aviso dice qué falta; cómo funciona está en `docs/arquitectura/voz.md`.
   - **Hover y acción rápida (2026-12-03).** La etiqueta flotante es lo más alto de la mesa: lleva `--ph-shadow-float` y, sobre Phantom, su material (`Tooltip tone="titi"`: el índigo de Titi un paso más claro), nunca gris. La de Titi sale a su izquierda, fuera de la isla, y la del cheurón sobre la isla entera (`triggerRef`), para no tapar el aviso ni su acción. Recogido, la línea dice lo que desatasca (la palabra del estado y qué pide; de quién es, al pasar el cursor y al abrir) y su acción va en relleno (`secondary`): la única acción en tinta de la mesa sigue siendo «Nueva sesión».
   - **Elevación sin ambigüedad (2026-12-03).** No había tokens que añadir, sino un orden que cumplir: en oscuro cada plano es más claro que el de debajo. Lienzo (`--ph-canvas`) < nodos (`--ph-surface` + `--ph-shadow-raised`; antes usaban `--ph-bg-elevated` y eran lo más claro de la pantalla) < lo que flota (satín, que en oscuro parte de `--ph-bg-elevated` como ya hacía en claro; antes se mezclaba con el lienzo y quedaba por debajo de los nodos). `--ph-shadow-float` gana en oscuro un contorno, porque la sombra sola no se ve sobre casi negro. El contrato está en el comentario «Elevación» de `packages/ui/src/tokens/`.
   - **Los nodos tienen cuerpo (Carlos, 2026-12-05).** Con `shadow-raised` el nodo era una pegatina: al 60 % su sombra medía menos de un píxel y la atención se pintaba como contorno entero, así que el lienzo se leía como una cuadrícula de rectángulos. Ahora los nodos (sesión, tarea, objeto) llevan `--ph-node-material`: el brillo superior de los instrumentos y una caída corta (`--ph-shadow-node`). Lo que te necesita sube un punto con `--ph-node-needs` / `--ph-node-failed`: acento de 2 px arriba en su color y luz teñida debajo, sin contorno. La caída es corta a propósito: medida en `Stress 500` haciendo zoom, rinde igual que `shadow-raised` (mediana 16,6 ms, p95 50 ms en ambos).
4. **Herramientas y presencia (hecho, 2026-12-03).** Terminal (T), navegador (B), nota (N) y sesión de agente (A) en el dock; la bandeja y la presencia pasaron a Phantom (punto 3).

## Sesiones en el lienzo (2026-12-03)

V1, V2 y V3 rehicieron tres veces la piel de la sesión sin tocar lo de debajo: el estado se deducía en ocho sitios que se contradecían, chat y terminal eran dos productos en un nodo y había dos juegos de umbrales de zoom. Esta vez se empezó por lo que el host y el harness exponen de verdad (`packages/ui/src/patterns/session/model.ts`).

- **Un solo estado.** `sessionState` es la única deducción: tono, palabra, motivo y verbo. De él leen el nodo, la línea de Phantom, sus filas y el borde del lienzo. El orden está en `SessionNode.mdx`.
- **Amarillo y rojo solo si te bloquea.** Lo que separa «te necesita», «falló» y «se arregla sola» es la autonomía del bloqueo (`ask_user`, `human`, `auto`/`orchestrator`), no la palabra «bloqueada». Terminar va en neutro; esperar cuota es una espera con hora.
- **Tres bandas, una caja.** Las del motor del lienzo. El nodo no cambia de tamaño entre ellas y su banda se congela mientras escribes o hablas dentro. El texto y los botones de media y lejos van en unidades del plano.
- **La decisión, desde cualquier zoom.** Una a la vez, siempre abajo. Lo que puede romper algo no se concede desde lejos ni desde el aviso de Phantom: su verbo es «Ver».
- **Chat y terminal, dos vistas de un nodo.** Misma cabecera y mismo estado.
- **La voz sigue siendo de Titi.** Con una sesión elegida, lo que dices va a ella; no hay segundo micrófono.
- **La luz de la voz es un canto, no una pantalla** (Carlos, 2026-12-03): `VoiceAura` recorre el borde de quien te escucha, la ventana si hablas con Phantom o el nodo si hablas con una sesión, y el lienzo no se apaga. Es solo niebla, en olas (Carlos descartó el borde y las figuras geométricas): tres frentes de color que entran desde la orilla y avanzan con la voz. Una sola familia de color, la de Titi (violeta, índigo, azul y un velo lila; sin rosa ni cian, que daban arcoíris). En el nodo la niebla va sobre el fondo y bajo el contenido, para no chocar con textos ni botones. El remolino entero queda como `variant="vortex"`.
- **Lo que se ve trabajando:** archivos modificados (línea que se abre en la lista), mensajes en espera sobre el campo, y la delegación en Phantom como tarjeta en el hilo firmada por Titi.
- **Tamaño** (Carlos los vio pequeños): caja de 520 × 600 (era 520 × 660; a 125 % no cabía entre la barra superior y el centro de mandos en una ventana de 1440 × 900, 2026-12-07) y la mesa abre encuadrada a lo ancho (`defaultCamera="fit-width"`), no con todo a la vista.
- **El lienzo aloja nodos libres** (`Canvas` `nodes`): viven fuera del fundido de banda para no perder lo que escribes, y sobre lo que se desplaza la rueda es suya.
- **No se pinta lo que no existe:** permiso dentro de una ejecución del harness, inicio de un check, diffs de Codex, razonamiento de OpenCode.

Por decidir con Carlos: si el grafo de tareas convive con las sesiones en el mismo lienzo (`Examples/Mesa`, control `content`); el dibujo de la banda lejana; si el destello de llegada basta o hace falta sonido.

## Titi organiza (2026-12-04, propuesta)

Decisión en el ADR 0008. Lo que cambia en la mesa:

- **Solo interrumpe lo que bloquea** a una sesión y únicamente Carlos destraba (permiso, credencial, pregunta). Cada aviso lleva su acción. Lo demás espera en la lista o va al resumen al volver: `sessionState` da también `notice`.
- **Cuatro estados que antes eran «En reposo»:** Esperando a su tarea (verde, porque algo suyo trabaja), Sin actividad (neutro), En bucle (amarillo, con «Ver») y Pendiente de cerrar (neutro, con «Cerrar»). Ver la tabla de `SessionNode.mdx`.
- **Los pasos de Titi llevan su nivel:** Ver, Sugerir, Con tu sí o Sola (`autonomy` en el registro). Sugerir y Con tu sí se pintan como el paso que espera tu aprobación, con «Ahora no» y el verbo del comando.
- Ejemplo completo en `Examples/Titi organiza`.

## Tres decisiones (2026-12-04, delegadas por Carlos)

Carlos las delegó; cualquiera se revierte con su palabra. Los datos están en `docs/INVENTARIO.md` (§5, §7 y §14).

1. **La cola de integración se queda como mecanismo, no como lugar ni como rol.**
   - **Se queda lo que protege `main`:** una incorporación a la vez por proyecto, checks tras cada merge y deshacerlo si fallan. El conflicto vuelve a la sesión dueña de la rama y los trabajadores siguen sin poder integrar por su cuenta.
   - **Se va lo que la hace un sitio aparte:** el orquestador de integración y la pestaña «Cola». La lleva Titi (`branch.integrate`, Con tu sí, ADR 0008). En la interfaz es el estado `integration` de cada sesión (en cola, conflicto o integrada) y «Integrar» en «Te esperan».
   - **Pedir la incorporación deja de ser un paso del agente.** Una sesión que termina con commits ya está «Lista para integrar»; si deja cambios sin commit, está «Pendiente de cerrar».
   - **Un solo camino en todos los proyectos.** Hoy este repo integra directo y sin checks, y la app y el harness, por cola. Falta un job `verify` en `compose.yaml` para que el controlador lo corra aquí.
   - **Por qué:** el 2026-12-04 había tres ramas listas paradas en la app y el harness, porque cada trabajador tenía que commitear, traer `main` y pedir la incorporación, y una solicitud seguía en cola sin que nadie la incorporara. Aquí, con la cola apagada, integrar fue un comando.
2. **Zonas y misiones son una sola cosa: el grupo.**
   - Un grupo es un marco con título, plegable a un chip y en uno de los ocho tonos. Su título es la misión; sus notas y su próxima acción son las de la misión de la app.
   - **Pertenecer es estar dentro.** Una sesión, nota o navegador dentro del marco es de esa misión, y sacarlo lo saca. El chip de misión de los nodos y su diálogo desaparecen.
   - Un grupo vive en un espacio; los espacios siguen siendo páginas.
   - **Titi agrupa por misión:** «Agrúpame todo esto» crea o rellena grupos, y `arrange --by` gana `group`.
   - **Define el nodo de grupo:** la cabecera de `SessionNode`, el plegado como chip y los tonos del sistema, que sustituyen a `iris`, `mint`, `amber`, `rose` y `slate`.
   - **Por qué:** tres formas de agrupar se pisaban. La misión sin dibujo no se ve en el lienzo, y el marco sin significado no le dice nada a Titi.
3. **Los hubs no vuelven como paneles: se reparten.** Cada cosa vive con su dueño:

   | Hub y pestaña | Va a |
   | --- | --- |
   | Trabajo · Tareas | La sesión que la lanzó, en su árbol. Las sueltas o sin cerrar, a «Te esperan» y al resumen de Titi |
   | Trabajo · Pendientes | Phantom: tus pendientes viven en la conversación con Titi |
   | Trabajo · Misiones | Los grupos del lienzo (decisión 2) |
   | Git · Ramas | La sesión: sus archivos y su integración. Limpiar es de Titi; el radar ya se descartó |
   | Git · Historial | Una hoja desde la barra superior |
   | Git · Cola | La decisión 1 |
   | Entorno · Este proyecto | Procesos y vistas previas, en la sesión que los lanzó. El servicio del proyecto («En vivo»), en la barra superior |
   | Entorno · Docker y Todos los proyectos | Una hoja desde la barra superior. Los zombis los cierra Titi |
   | Contexto · Documentos y memoria | Una hoja desde Phantom. Lo que es de una sesión va como nota colgada de ella |
   | Contexto · Skills | Ajustes › Agentes |
   | Automatizar · Secuencias | Phantom: Titi las corre o las programa, y las cuenta en el resumen |
   | Automatizar · Navegador | El nodo de navegador |
   | Automatizar · Código | Una sesión |

   - **Lo que necesita una lista entera se abre como hoja**, como `ReviewSheet`, y no como panel. El lienzo queda para los objetos de trabajo: sesiones, navegadores, notas, imágenes y grupos.
   - **En la app, cada pestaña se retira cuando llega su sustituto**, pieza a pieza. Hasta entonces, el hub sigue.
   - **Por qué:** la mesa ya metió la barra lateral en Phantom y la hoja de revisión sustituyó al panel de cambios. Además, el inventario pide ver subagentes, tareas y procesos en su sesión, no en un tablero aparte.

## Pendiente

1. Tipografía: sans y mono (por defecto Onest y Commit Mono).
2. Elegir la variante de pulsación: relleno, atenuar o escala.
3. ~~Retirar la tubería legado~~ (hecho, ADR 0011) y declarar `react-aria` en `package.json`.
4. Componente `Link`; nivel de apilado para flotantes dentro de un diálogo; línea de datos del nodo del Canvas, que se corta.
5. Después, moléculas y vistas.
6. Phantom: referencias con `@` en el campo; decidir si `SessionRail` y `HoverCard` se retiran (la mesa ya no los monta) o si su filtro y el menú por fila pasan a la conversación; probar la voz con micrófono real.
7. Sesiones: Markdown completo e imágenes en el hilo (el host no publica imágenes como parte del mensaje) y xterm real en la vista de terminal. ~~Menú de la fila desde el registro de comandos~~ y ~~que lo escrito sobreviva a salir de pantalla~~: hechos (`defaultDraft`/`onDraftChange` en `SessionNode`; la app guarda el borrador por sesión).
8. Lo que falta frente a la app y el harness, la prueba de la organizadora y el orden propuesto están en `docs/INVENTARIO.md` (2026-12-03).
