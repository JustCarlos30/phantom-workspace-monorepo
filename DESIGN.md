# Diseño de Phantom Workspace

Registro de lo decidido. Los valores viven en `src/foundations/tokens.css`; aquí solo el porqué.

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

## Decisiones (2026-12-02)

- Oscuro por defecto, con claro par.
- Acento = color del proyecto.
- Acción en tinta, no en color.
- Ocho tonos de sistema: rojo, naranja, amarillo, verde, cian, azul, morado y rosa.
- Vidrio solo en lo que flota.

## Pendiente

1. Tipografía: sans y mono.
2. Forma: radios y bordes.
3. Elevación y sombras.
4. Espaciado y densidad.
5. Iconografía.
6. Movimiento.
7. Después, componentes.
