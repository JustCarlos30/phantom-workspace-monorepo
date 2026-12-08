/**
 * El campo de Phantom: en relleno, como el campo de una barra (Field variant="fill"). Dentro de lo que
 * flota no se abre un pozo: el relleno es translúcido (data-sheet) y deja ver el material.
 */
import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const shadow = createVar();
const itemRadius = createVar();

export const root = style({
  vars: { [shadow]: vars.sheetRelief },
  display: 'flex',
  flex: '1 1 auto',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minWidth: vars.widthPopover,
  height: vars.sizeControl,
  padding: `0 ${vars.space6} 0 ${vars.insetControl}`,
  borderRadius: vars.radiusPill,
  background: vars.fill,
  boxShadow: shadow,
  selectors: {
    '&:focus-within': {
      vars: { [shadow]: `${vars.sheetRelief}, 0 0 0 ${vars.focusRingWidth} ${vars.focusRing}` },
    },
  },
});

/** Destino: a quién va lo que escribes. En tinta suave, sin color: no es un estado. */
export const target = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  maxWidth: vars.measureBranch,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const targetLabel = style({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** El botón de enviar, un tamaño menor que el campo: deja el mismo aire arriba, abajo y a la derecha. */
export const send = style({
  vars: { [vars.sizeControlSm]: vars.sizeControlXs },
  display: 'inline-flex',
  flex: 'none',
});

export const combo = style({
  display: 'flex',
  flex: '1 1 auto',
  minWidth: 0,
});

export const input = style({
  flex: '1 1 auto',
  minWidth: 0,
  padding: 0,
  border: 0,
  outline: 'none',
  background: 'transparent',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  selectors: {
    '&::placeholder': { color: vars.ink3 },
  },
});

/** Los comandos de `/` salen hacia arriba, en vidrio. */
export const list = style({
  vars: { [itemRadius]: `calc(${vars.radiusGroup} - ${vars.insetMenu})` },
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  minWidth: vars.widthMenu,
  maxHeight: 'inherit',
  padding: vars.insetMenu,
  overflow: 'auto',
  outline: 'none',
});

export const item = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  borderRadius: itemRadius,
  outline: 'none',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  cursor: 'default',
  selectors: {
    '&[data-focused]': { background: vars.sheetHover },
    '&[data-pressed]': { background: vars.sheetPress },
  },
});

export const itemLabel = style({ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });

/** Lo que distingue una sugerencia de otra con el mismo nombre, y su clase. */
export const itemDetail = style({ color: vars.ink3, font: vars.typeSupport, whiteSpace: 'nowrap' });
