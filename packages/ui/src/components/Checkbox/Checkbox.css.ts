/** Casilla: hueco hundido con canto sin marcar; relleno con relieve, como un control con peso, marcada. */
import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const bg = createVar();
const shadow = createVar();
const sheen = createVar();

const on = '&[data-selected], &[data-indeterminate]';

export const root = style({
  vars: {
    [bg]: vars.well,
    [shadow]: `${vars.wellShadow}, inset 0 0 0 ${vars.line} ${vars.borderStrong}`,
    [sheen]: 'none',
  },
  display: 'inline-flex',
  alignItems: 'flex-start',
  gap: vars.gapRelated,
  boxSizing: 'border-box',
  minHeight: vars.sizeRow,
  padding: `calc((${vars.sizeRow} - 1lh) / 2) 0`,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  cursor: 'pointer',
  selectors: {
    '&[data-hovered]': { vars: { [bg]: vars.fill } },
    '&[data-pressed]': { vars: { [bg]: vars.fillPress } },
    [on]: {
      vars: { [bg]: vars.controlOn, [shadow]: `${vars.actionHighlight}, ${vars.controlShadow}`, [sheen]: vars.controlSheen },
    },
    '&[data-selected][data-hovered], &[data-indeterminate][data-hovered]': { vars: { [bg]: vars.controlOnHover } },
    '&[data-selected][data-pressed], &[data-indeterminate][data-pressed]': { vars: { [shadow]: vars.controlEdge } },
    // Inválida: el rojo va solo en el canto de la caja, nunca en el texto ni en el fondo.
    '&[data-invalid]': { vars: { [shadow]: `inset 0 0 0 ${vars.line} ${vars.danger}` } },
    '&[data-invalid][data-selected], &[data-invalid][data-indeterminate]': {
      vars: {
        [shadow]: `${vars.actionHighlight}, 0 0 0 ${vars.line} ${vars.surface}, 0 0 0 calc(${vars.line} * 2) ${vars.danger}`,
      },
    },
    '&[data-disabled]': { opacity: vars.disabledOpacity, cursor: 'default' },
  },
});

/** La caja se centra con la primera línea de la etiqueta, aunque haya descripción debajo. */
export const slot = style({ display: 'inline-flex', flex: 'none', alignItems: 'center', height: '1lh' });

export const box = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  width: vars.sizeMark,
  height: vars.sizeMark,
  borderRadius: vars.radiusMark,
  background: bg,
  backgroundImage: sheen,
  boxShadow: shadow,
  color: vars.thumb,
  transitionProperty: 'background-color, box-shadow, transform',
  transitionDuration: vars.durationExit,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${root}[data-pressed] &`]: { transform: vars.pressTransform },
    [`${root}[data-selected] &, ${root}[data-indeterminate] &`]: { transitionDuration: vars.durationControl },
    [`${root}[data-focus-visible] &`]: {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** La marca (SVG propio, trazo 2,5) sale rápido y entra con una escala breve y un rebote leve. */
export const mark = style({
  opacity: 0,
  scale: 0.4,
  transitionProperty: 'opacity, scale',
  transitionDuration: vars.durationExit,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${root}[data-selected] &, ${root}[data-indeterminate] &`]: {
      opacity: 1,
      scale: 1,
      transitionDuration: vars.durationFloat,
      transitionTimingFunction: `ease, ${vars.easeSpring}`,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const text = style({ display: 'flex', flexDirection: 'column', gap: vars.gapStack, minWidth: 0 });

export const label = style({});

export const description = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});
