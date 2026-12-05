/**
 * Instrumento: lo que flota sobre la mesa (el lienzo) y se queda: TopBar, CanvasBar, Phantom, Dock y
 * SessionRail. Radio de grupo: con el relleno de menú, las filas y cabeceras de dentro (radio de control)
 * quedan concéntricas. Los estados de dentro (hover, selección) los da el ámbito data-sheet de los tokens.
 *
 * Material (ADR 0006): satín por defecto, opaco y **sin desenfoque**. Antes el vidrio era el defecto y
 * su `backdrop-filter` se recalculaba en cada frame de pan, porque el lienzo se mueve debajo de los cinco
 * instrumentos. `data-material` en un ancestro elige otro solo para comparar:
 * - `solid`: plano elevado opaco con su canto.
 * - `glass`: el vidrio translúcido, pero sin blur (como `glassFlat`): sobre un lienzo que se mueve, el
 *   desenfoque es el coste por frame que se quiere evitar. Ningún instrumento exige vidrio real.
 */
import { createVar, globalStyle, style } from '@vanilla-extract/css';
import { satin } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

const shadow = createVar();
/** Base del satín: la cambia el tono de `data-satin` en este mismo elemento. */
const satinBase = createVar();

export const instrument = style([
  satin,
  {
    vars: {
      [shadow]: `${vars.controlHighlight}, ${vars.shadowFloat}`,
      [satinBase]: vars.satinBase,
    },
    boxSizing: 'border-box',
    borderRadius: vars.radiusGroup,
    // El fondo se arma aquí y no solo con satinBg: así el tono de data-satin cambia la base.
    backgroundColor: satinBase,
    backgroundImage: vars.satinSheen,
    // El brillo mide lo que la ventana, no lo que el instrumento: la barra superior y el dock, bajos,
    // toman el mismo tramo de luz que la cabecera de la barra de sesiones.
    backgroundSize: vars.satinSize,
    boxShadow: shadow,
    color: vars.ink,
    selectors: {
      // Tono del satín: neutro por defecto, teñido por el proyecto o en el índigo de Titi.
      '[data-satin="ambient"] &': { vars: { [satinBase]: vars.satinAmbient } },
      '[data-satin="titi"] &': { vars: { [satinBase]: vars.satinTiti } },
      // Profundo: el índigo de Titi cae a un negro azulado, con el brillo y el canto finos del Badge.
      '[data-satin="deep"] &': {
        vars: {
          [satinBase]: vars.satinDeepBase,
          [shadow]: `${vars.controlHighlight}, ${vars.controlEdge}, ${vars.shadowFloat}`,
        },
        backgroundImage: vars.satinDeep,
      },
      // Sólido: plano elevado opaco con su canto.
      '[data-material="solid"] &': {
        vars: { [shadow]: `${vars.controlHighlight}, 0 0 0 ${vars.line} ${vars.border}, ${vars.shadowFloat}` },
        background: vars.bgElevated,
      },
    },
  },
]);

// Vidrio de comparación, sin blur (los mismos valores que `glassFlat`, que no se puede componer bajo un
// selector de ancestro).
globalStyle(`[data-material="glass"] ${instrument}`, {
  vars: { [shadow]: `${vars.glassHighlight}, ${vars.shadowFloat}` },
  background: vars.glassBg,
});

// Ancla del canto del satín. Sin especificidad: quien coloque el instrumento (absolute, fixed) manda.
globalStyle(`:where(${instrument})`, { position: 'relative' });

// Canto del satín: una línea de luz (clara arriba, apagada abajo), como el borde del vidrio.
globalStyle(`${instrument}::before`, {
  position: 'absolute',
  inset: 0,
  padding: vars.line,
  borderRadius: 'inherit',
  background: vars.satinEdge,
  content: '""',
  pointerEvents: 'none',
  mask: `linear-gradient(${vars.ink} 0 0) content-box exclude, linear-gradient(${vars.ink} 0 0)`,
});
globalStyle(`:is([data-material="solid"], [data-material="glass"]) ${instrument}::before`, { content: 'none' });

export const pill = style({ borderRadius: vars.radiusPill });
