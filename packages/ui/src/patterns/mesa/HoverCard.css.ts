import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/*
 * Tarjeta al pasar: nace del canto de su instrumento a la altura de su objetivo. Solo informa: el puntero
 * la atraviesa.
 */
export const root = style({
  width: vars.measureNarrow,
  pointerEvents: 'none',
});

export const body = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: vars.insetGroup,
});

export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const title = style({
  margin: 0,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  overflowWrap: 'anywhere',
});

export const subtitle = style({
  margin: 0,
  overflow: 'hidden',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

