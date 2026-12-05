import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const root = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  minHeight: vars.sizeRow,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  cursor: 'pointer',
  selectors: { '&[data-disabled]': { opacity: vars.disabledOpacity, cursor: 'default' } },
});

/** Pista 44×24 hundida; pulgar blanco de 20 con sombra propia. */
export const track = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  boxSizing: 'border-box',
  width: `calc(${vars.space20} + ${vars.space24})`,
  height: vars.space24,
  padding: `0 ${vars.space2}`,
  borderRadius: vars.radiusPill,
  background: vars.fillHover,
  boxShadow: vars.controlEdge,
  transitionProperty: 'background-color',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${root}[data-hovered] &`]: { background: vars.borderStrong },
    [`${root}[data-selected] &`]: { background: vars.controlOn },
    [`${root}[data-focus-visible] &`]: {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
    [`${root}[data-selected][data-hovered] &`]: { background: vars.controlOnHover },
  },
});

/**
 * Pulgar. Al pulsar se alarga hacia donde va: anima `width` y no `scale`, porque escalar en X convierte
 * la cápsula en un óvalo (los extremos dejan de ser semicírculos). El reflujo se queda dentro de la
 * pista, que tiene tamaño fijo y un solo hijo.
 */
export const thumb = style({
  width: vars.space20,
  height: vars.space20,
  borderRadius: vars.radiusPill,
  background: vars.thumb,
  boxShadow: vars.thumbShadow,
  transitionProperty: 'translate, width',
  transitionDuration: vars.durationFloat,
  transitionTimingFunction: vars.easeSpring,
  selectors: {
    [`${root}[data-selected] &`]: { translate: vars.space20 },
    [`${root}[data-pressed] &`]: { width: vars.space24 },
    [`${root}[data-selected][data-pressed] &`]: { translate: vars.space16 },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const label = style({});
