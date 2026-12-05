import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/** Posición del pulgar en porcentaje; la publica el componente en línea. */
export const fillPercent = createVar();

const thumbSize = vars.space20;
const halfThumb = `calc(${thumbSize} / 2)`;

export const root = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  width: '100%',
  minWidth: `calc(${vars.space48} * 2)`,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  selectors: { '&[data-disabled]': { opacity: vars.disabledOpacity } },
});

export const header = style({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
});

export const label = style({});

/** El valor va en cifras tabulares para que no baile al arrastrar. */
export const output = style({
  marginLeft: 'auto',
  color: vars.ink2,
  font: vars.typeSupport,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: vars.trackingSupport,
});

/** Raíl hundido: la misma pista que el segmentado y la barra de progreso. */
const rail = {
  position: 'absolute',
  top: '50%',
  left: `calc(${halfThumb} * -1)`,
  height: vars.space6,
  borderRadius: vars.radiusPill,
  translate: '0 -50%',
} as const;

/** El recorrido del pulgar se acorta medio pulgar por lado; el raíl se pinta hasta el borde. */
export const track = style({
  position: 'relative',
  height: vars.space24,
  margin: `0 ${halfThumb}`,
  cursor: 'pointer',
  selectors: {
    '&::before': {
      ...rail,
      right: `calc(${halfThumb} * -1)`,
      background: vars.track,
      boxShadow: vars.wellShadow,
      content: '""',
      transitionProperty: 'background-color',
      transitionDuration: vars.durationControl,
      transitionTimingFunction: vars.easeOut,
    },
    '&[data-hovered]::before': { background: vars.borderStrong },
    [`${root}[data-disabled] &`]: { cursor: 'default' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { selectors: { '&::before': { transition: 'none' } } } },
});

export const fill = style({
  ...rail,
  width: `calc(${fillPercent} + ${halfThumb})`,
  background: vars.controlOn,
  backgroundImage: vars.controlSheen,
  boxShadow: vars.actionHighlight,
});

/** Pulgar blanco con sombra propia; crece un poco mientras se arrastra. */
export const thumb = style({
  top: '50%',
  boxSizing: 'border-box',
  width: thumbSize,
  height: thumbSize,
  borderRadius: vars.radiusPill,
  background: vars.thumb,
  boxShadow: vars.thumbShadow,
  cursor: 'grab',
  transitionProperty: 'scale',
  transitionDuration: vars.durationFloat,
  transitionTimingFunction: vars.easeSpring,
  selectors: {
    '&[data-dragging]': { scale: vars.scaleGrab, cursor: 'grabbing' },
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
    [`${root}[data-disabled] &`]: { cursor: 'default' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});
