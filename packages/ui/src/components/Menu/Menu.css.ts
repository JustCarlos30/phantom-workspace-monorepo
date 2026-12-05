/** La lista va dentro de la superficie flotante de Popover; aquí solo el relleno y los ítems. */
import { createVar, style } from '@vanilla-extract/css';
import { recipe } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const ink = createVar();

export const list = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  minWidth: vars.widthMenu,
  maxHeight: 'inherit',
  margin: 0,
  padding: vars.insetMenu,
  overflow: 'auto',
  borderRadius: 'inherit',
  outline: 'none',
});

export const section = style({ display: 'flex', flexDirection: 'column', gap: vars.gapStack });

export const title = style({
  display: 'flex',
  alignItems: 'center',
  boxSizing: 'border-box',
  height: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const separator = style({
  flex: 'none',
  height: vars.line,
  margin: `${vars.space2} ${vars.insetRow}`,
  border: 0,
  background: vars.border,
});

/** Ítem: radio concéntrico con el menú (grupo − relleno). */
const itemBase = style({
  vars: { [ink]: vars.ink },
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  borderRadius: `calc(${vars.radiusGroup} - ${vars.insetMenu})`,
  outline: 'none',
  color: ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  cursor: 'default',
  transitionProperty: 'background-color, box-shadow',
  transitionDuration: vars.durationPress,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered], &[data-focused]': { background: vars.fill, boxShadow: vars.stateRelief },
    '&[data-pressed]': { background: vars.fillPress, transition: 'none' },
    // Pesa más que el tono (clase sola): deshabilitado manda sobre `danger`.
    '&[data-disabled]': { vars: { [ink]: vars.inkDisabled }, background: 'transparent' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const item = recipe({
  base: itemBase,
  variants: {
    tone: {
      neutral: {},
      /** El color solo señala estado: palabra e icono en rojo, el fondo sigue neutro. */
      danger: { vars: { [ink]: vars.danger } },
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export const label = style({ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' });

/** Hueco del check: reservado en todos los ítems para que los textos queden alineados. */
export const check = style({
  display: 'inline-flex',
  flex: 'none',
  width: vars.sizeIcon,
  height: vars.sizeIcon,
  color: vars.tint,
  selectors: { [`${itemBase}[data-disabled] &`]: { color: 'inherit' } },
});

/** El atajo es un Kbd `plain`. En el menú va en ink-2: ink-3 sobre el vidrio claro da 4,36:1 y no llega a AA. */
export const shortcut = style({
  selectors: {
    [`${itemBase} &`]: { marginLeft: vars.gapRelated, color: vars.ink2 },
    [`${itemBase}[data-disabled] &`]: { color: 'inherit' },
  },
});
