import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Imagen: va hundida (well), entera y sin recortar; el «por qué» debajo, como pie de foto editable. */
export const figure = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  minHeight: '0',
  margin: '0',
});

export const frame = style({
  position: 'relative',
  display: 'flex',
  flex: '1',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '0',
});

export const img = style({
  display: 'block',
  maxWidth: '100%',
  maxHeight: '100%',
  width: 'auto',
  height: 'auto',
  objectFit: 'contain',
  userSelect: 'none',
});

/* Lejos, la imagen es lo que se reconoce: llena la caja. */
globalStyle(`${figure}:not([data-detail="near"]) ${img}`, {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  objectPosition: 'top center',
});

export const caption = style({
  flex: 'none',
  padding: `${vars.space4} ${vars.space8} ${vars.space8}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  background: vars.surface,
});

export const why = style({
  display: 'flex',
});

export const whyinput = style({
  flex: '1',
  minWidth: '0',
  height: vars.sizeControlSm,
  padding: `0 ${vars.space8}`,
  border: '0',
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'none',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  caretColor: vars.cursor,
});

globalStyle(`${whyinput}::placeholder`, {
  color: vars.ink3,
});

globalStyle(`${whyinput}[data-hovered]`, {
  background: vars.fill,
});

globalStyle(`${whyinput}[data-focused]`, {
  background: vars.well,
  boxShadow: vars.wellShadow,
});

export const whyfar = style({
  display: '-webkit-box',
  overflow: 'hidden',
  color: vars.ink,
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
});
