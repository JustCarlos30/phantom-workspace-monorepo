/** El disparador es el marco de Field (`fieldFrame`); aquí solo lo propio del Select y su lista. */
import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';
import { fieldBorder } from '../Field/Field.css';

export const root = style({ minWidth: 0 });

export const trigger = style({
  selectors: {
    [`${root} &`]: {
      width: '100%',
      border: 0,
      outline: 'none',
      textAlign: 'left',
      cursor: 'pointer',
    },
    // Abierto: borde marcado, como el panel activo. Foco de teclado: borde fino en el tinte, sin halo.
    [`${root} &[aria-expanded="true"]`]: { vars: { [fieldBorder]: vars.activeBorder } },
    [`${root} &[data-focus-visible]:not([data-disabled])`]: { vars: { [fieldBorder]: vars.fieldFocusBorder } },
    [`${root}[data-invalid] &:not([data-focus-visible])`]: { vars: { [fieldBorder]: vars.danger } },
    [`${root} &[data-disabled]`]: { cursor: 'default' },
  },
});

export const value = style({
  display: 'flex',
  flex: 1,
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  selectors: {
    '&[data-placeholder]': { color: vars.ink3 },
    [`${trigger}[data-disabled] &[data-placeholder]`]: { color: 'inherit' },
  },
});

export const label = style({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const chevron = style({
  color: vars.ink3,
  transitionProperty: 'transform',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${trigger}[aria-expanded="true"] &`]: { transform: 'rotate(180deg)' },
    [`${trigger}[data-disabled] &`]: { color: 'inherit' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** La lista mide al menos lo que el control del que nace. */
export const popover = style({ minWidth: 'var(--trigger-width)' });

export const list = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  maxHeight: 'inherit',
  margin: 0,
  padding: vars.insetMenu,
  overflow: 'auto',
  borderRadius: 'inherit',
  outline: 'none',
});

/** Opción: radio concéntrico con la lista (grupo − relleno). */
export const option = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  borderRadius: `calc(${vars.radiusGroup} - ${vars.insetMenu})`,
  outline: 'none',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  whiteSpace: 'nowrap',
  cursor: 'default',
  transitionProperty: 'background-color, box-shadow',
  transitionDuration: vars.durationPress,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered], &[data-focused]': { background: vars.fill, boxShadow: vars.stateRelief },
    '&[data-pressed]': { background: vars.fillPress, transition: 'none' },
    '&[data-disabled]': { background: 'transparent', color: vars.inkDisabled },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const meta = style({
  flex: 'none',
  color: vars.ink3,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  selectors: { [`${option}[data-disabled] &`]: { color: 'inherit' } },
});

/** Hueco del check: reservado en todas las opciones para que los datos de la derecha queden alineados. */
export const check = style({
  display: 'inline-flex',
  flex: 'none',
  width: vars.sizeIcon,
  height: vars.sizeIcon,
  color: vars.tint,
});
