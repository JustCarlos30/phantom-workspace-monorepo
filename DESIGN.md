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

## Pendiente

1. Tipografía: sans y mono.
2. Forma: radios y bordes.
3. Elevación y sombras.
4. Espaciado y densidad.
5. Iconografía.
6. Movimiento.
7. Después, componentes.
