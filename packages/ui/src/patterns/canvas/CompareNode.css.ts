import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Comparar: una rejilla de vistas hundidas, todas a la misma ruta. «En vivo» es la referencia y se
   distingue por su etiqueta, no por el color. */
export const bar = style({
  display: 'flex',
  flex: '1',
  alignItems: 'center',
  gap: vars.gapGroup,
});

export const route = style({
  display: 'flex',
  flex: '1',
  minWidth: '0',
});

export const routeinput = style({
  flex: '1',
  minWidth: '0',
  height: vars.sizeControlSm,
  padding: `0 ${vars.space12}`,
  border: '0',
  borderRadius: vars.radiusPill,
  outline: 'none',
  background: vars.well,
  boxShadow: vars.wellShadow,
  color: vars.ink,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  caretColor: vars.cursor,
});

globalStyle(`${routeinput}[data-disabled]`, {
  color: vars.ink3,
});

globalStyle(`${routeinput}[data-focused]`, {
  outline: `${vars.line} solid ${vars.fieldFocusBorder}`,
  outlineOffset: `calc(${vars.line} * -1)`,
});

export const grid = style({
  display: 'grid',
  flex: '1',
  gridTemplateColumns: '1fr 1fr',
  gridAutoRows: '1fr',
  gap: vars.space8,
  minHeight: '0',
  margin: '0',
  padding: vars.space8,
  listStyle: 'none',
});

globalStyle(`${grid}[data-count="1"]`, {
  gridTemplateColumns: '1fr',
});

globalStyle(`${grid}:not([data-detail="near"])`, {
  gap: vars.space12,
  padding: vars.space12,
});

export const tile = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: '0',
  minHeight: '0',
  overflow: 'hidden',
  borderRadius: `calc(${vars.radiusPanel} - ${vars.insetRow})`,
  background: vars.surface,
});

export const tilehead = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
  minHeight: vars.sizeControlSm,
  padding: `${vars.space4} ${vars.space4} ${vars.space4} ${vars.space8}`,
  color: vars.ink2,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

export const livetag = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink,
});

export const tilestate = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
});

export const tileactions = style({
  display: 'inline-flex',
  flex: 'none',
  marginLeft: 'auto',
});

export const tilepage = style({
  position: 'relative',
  flex: '1',
  minHeight: '0',
  overflow: 'hidden',
  background: vars.well,
});

export const snapshot = style({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  objectPosition: 'top center',
});

globalStyle(`${tilepage}[data-asleep] ${snapshot}`, {
  filter: 'grayscale(1)',
  opacity: '0.28',
});

export const tilecover = style({
  position: 'absolute',
  inset: '0',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: vars.space12,
});

export const tilenote = style({
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  textAlign: 'center',
});

export const bad = style({
  color: vars.danger,
});
