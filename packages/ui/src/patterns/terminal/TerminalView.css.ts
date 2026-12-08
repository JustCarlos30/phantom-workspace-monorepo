import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* La terminal es contenido de fuera: va hundida (well) bajo una barra plana con dónde trabaja y sus controles. */
export const root = style({
  position: 'relative',
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  minWidth: '0',
  minHeight: '0',
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const bar = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  minHeight: vars.sizeRow,
  padding: `0 ${vars.insetRow} 0 ${vars.insetGroup}`,
  color: vars.ink2,
});

/** Dónde trabaja: rama del worktree propio o carpeta del proyecto. */
export const place = style({
  display: 'inline-flex',
  flex: '1',
  alignItems: 'center',
  gap: vars.space4,
  minWidth: '0',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const placetext = style({
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const meta = style({
  flex: 'none',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  fontVariantNumeric: 'tabular-nums',
});

export const type = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
});

export const well = style({
  position: 'relative',
  display: 'flex',
  flex: '1',
  minHeight: '0',
  background: vars.terminalBg,
  boxShadow: vars.wellShadow,
  color: vars.terminalInk,
});

/** El sitio de xterm. El relleno es del pozo: xterm mide su caja sin él. */
export const screen = style({
  flex: '1',
  minWidth: '0',
  minHeight: '0',
  margin: `${vars.insetRow} ${vars.insetGroup}`,
  overflow: 'hidden',
  cursor: 'text',
});

globalStyle(`${screen}[data-ready="false"]`, {
  visibility: 'hidden',
});

/* xterm trae su propio fondo; el del pozo manda para que el relleno no haga un marco de otro tono. */
globalStyle(`${screen} .xterm, ${screen} .xterm-viewport`, {
  background: 'transparent',
});

globalStyle(`${screen} .xterm`, {
  height: '100%',
});

/* El anillo de foco lo lleva el pozo: xterm enfoca un textarea invisible. */
globalStyle(`${well}:focus-within`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

export const veil = style({
  position: 'absolute',
  inset: '0',
  display: 'grid',
  placeItems: 'center',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  pointerEvents: 'none',
});

export const end = style({
  position: 'absolute',
  right: vars.insetGroup,
  bottom: vars.insetRow,
});

/** Lo que pasó con el proceso y qué puedes hacer: una línea plana bajo la pantalla. */
export const notice = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  minHeight: vars.sizeRow,
  padding: `${vars.space4} ${vars.insetRow} ${vars.space4} ${vars.insetGroup}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const noticetext = style({
  flex: '1',
  minWidth: '0',
  margin: '0',
});

globalStyle(`${notice}[data-tone="danger"] ${noticetext}`, {
  color: vars.ink,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

/** Vista cerrada: el mismo hueco hundido, con una frase y su acción. */
export const closed = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapStack,
  minHeight: '0',
  padding: vars.insetPanel,
  borderTop: `${vars.line} solid ${vars.border}`,
  background: vars.terminalBg,
  boxShadow: vars.wellShadow,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'center',
});

export const closedtext = style({
  maxWidth: '36ch',
  margin: '0',
});
