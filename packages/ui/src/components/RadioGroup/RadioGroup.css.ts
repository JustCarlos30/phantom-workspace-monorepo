import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const bg = createVar();
const shadow = createVar();
const sheen = createVar();

export const root = style({
  display: 'inline-flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  minWidth: 0,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const header = style({ display: 'flex', flexDirection: 'column', gap: vars.gapStack });

export const legend = style({ color: vars.ink2, font: vars.typeMicro, letterSpacing: vars.trackingMicro });

export const options = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  selectors: { [`${root}[data-orientation="horizontal"] &`]: { flexFlow: 'row wrap', gap: vars.gapGroup } },
});

export const radio = style({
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
  cursor: 'pointer',
  selectors: {
    '&[data-hovered]': { vars: { [bg]: vars.fill } },
    '&[data-pressed]': { vars: { [bg]: vars.fillPress } },
    '&[data-selected]': {
      vars: { [bg]: vars.controlOn, [shadow]: `${vars.actionHighlight}, ${vars.controlShadow}`, [sheen]: vars.controlSheen },
    },
    '&[data-selected][data-hovered]': { vars: { [bg]: vars.controlOnHover } },
    // Inválido: el rojo va solo en el canto del círculo.
    '&[data-invalid]': { vars: { [shadow]: `inset 0 0 0 ${vars.line} ${vars.danger}` } },
    '&[data-invalid][data-selected]': {
      vars: {
        [shadow]: `${vars.actionHighlight}, 0 0 0 ${vars.line} ${vars.surface}, 0 0 0 calc(${vars.line} * 2) ${vars.danger}`,
      },
    },
    '&[data-disabled]': { opacity: vars.disabledOpacity, cursor: 'default' },
  },
});

/** El círculo se centra con la primera línea de la etiqueta, aunque haya descripción debajo. */
export const slot = style({ display: 'inline-flex', flex: 'none', alignItems: 'center', height: '1lh' });

/** Sin elegir: hueco hundido con canto. Elegido: relleno con relieve y punto blanco. */
export const circle = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  width: vars.sizeMark,
  height: vars.sizeMark,
  borderRadius: vars.radiusPill,
  background: bg,
  backgroundImage: sheen,
  boxShadow: shadow,
  transitionProperty: 'background-color, box-shadow, transform',
  transitionDuration: vars.durationExit,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${radio}[data-pressed] &`]: { transform: vars.pressTransform },
    [`${radio}[data-selected] &`]: { transitionDuration: vars.durationControl },
    [`${radio}[data-focus-visible] &`]: {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** El punto sale rápido y entra creciendo desde el centro con un rebote leve. */
export const dot = style({
  width: vars.space8,
  height: vars.space8,
  borderRadius: vars.radiusPill,
  background: vars.thumb,
  boxShadow: vars.thumbShadow,
  opacity: 0,
  scale: 0.3,
  transitionProperty: 'opacity, scale',
  transitionDuration: vars.durationExit,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    // Al pulsar una opción sin elegir, el punto se asoma: anticipa a dónde va.
    [`${radio}[data-pressed] &`]: { opacity: vars.pressDim, scale: 0.6 },
    [`${radio}[data-selected] &`]: {
      opacity: 1,
      scale: 1,
      transitionDuration: vars.durationFloat,
      transitionTimingFunction: `ease, ${vars.easeSpring}`,
    },
    [`${radio}[data-selected][data-pressed] &`]: { scale: 0.8 },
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
