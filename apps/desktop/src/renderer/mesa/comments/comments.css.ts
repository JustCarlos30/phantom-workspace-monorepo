import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/**
 * La capa de comentarios: cubre la mesa por encima del lienzo y por debajo de los instrumentos. No recibe el
 * puntero; sus pins y su panel, sí. La cámara llega en `--cm-x`, `--cm-y` y `--cm-z`, escritas por fotograma:
 * cada ancla se coloca sola con `transform`, sin renders de React al mover el lienzo.
 */
export const layer = style({
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  pointerEvents: 'none',
  vars: { '--cm-x': '0px', '--cm-y': '0px', '--cm-z': '1' },
});

/** La caja de un nodo en pantalla (o un punto, con lado 0): dentro van sus pins, en fracción de la caja. */
export const anchor = style({
  position: 'absolute',
  top: 0,
  left: 0,
  width: 'calc(var(--cm-w, 0) * var(--cm-z) * 1px)',
  height: 'calc(var(--cm-h, 0) * var(--cm-z) * 1px)',
  transform: 'translate(calc(var(--cm-x) + var(--cm-px) * var(--cm-z) * 1px), calc(var(--cm-y) + var(--cm-py) * var(--cm-z) * 1px))',
  pointerEvents: 'none',
});

/** El pin que aún no se guardó: marca dónde irá mientras se escribe. */
export const draft = style({
  position: 'absolute',
  top: 0,
  left: 0,
  width: vars.sizeControlXs,
  height: vars.sizeControlXs,
  border: `${vars.line} solid ${vars.borderStrong}`,
  borderRadius: `${vars.radiusPill} ${vars.radiusPill} ${vars.radiusPill} ${vars.space2}`,
  background: vars.bgElevated,
  boxShadow: vars.shadowRaised,
  transform: 'translateY(-100%)',
});

/** El panel del hilo: junto al pin, a la derecha y hacia abajo. */
export const panel = style({
  position: 'absolute',
  top: vars.space4,
  left: vars.space12,
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  width: vars.widthPopover,
  maxHeight: '60vh',
  overflowX: 'hidden',
  padding: vars.insetRow,
  overflow: 'auto',
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusPanel,
  background: vars.bgElevated,
  boxShadow: vars.shadowRaised,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  pointerEvents: 'auto',
  userSelect: 'text',
});

export const panelHead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space4,
  paddingInline: vars.space8,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const grow = style({ flex: 1, minWidth: 0 });

export const messages = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  margin: 0,
  padding: `0 ${vars.space8}`,
  listStyle: 'none',
});

export const message = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space2,
});

export const messageMeta = style({
  display: 'flex',
  gap: vars.space8,
  color: vars.ink3,
  font: vars.typeMicro,
});

export const messageText = style({
  margin: 0,
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
});

globalStyle(`${message}[data-kind="assign"] ${messageText}`, {
  color: vars.ink2,
});

export const note = style({
  margin: 0,
  paddingInline: vars.space8,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const row = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.space4,
  paddingInline: vars.space4,
});

export const form = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});
