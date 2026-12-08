import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Tres keyframes iguales: lo que importa es que el nombre cambie con la banda. */
const bandInFar = keyframes({ from: { opacity: 0 } });
const bandInMid = keyframes({ from: { opacity: 0 } });
const bandInNear = keyframes({ from: { opacity: 0 } });

/* El lienzo ocupa el fondo: color del tema más el ambiente del proyecto. */
export const root = style({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: '40rem',
  backgroundColor: vars.canvas,
  backgroundImage: vars.canvasAmbient,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
});

/* Barra sobre el lienzo: vidrio que recoge el ambiente. */
export const header = style({
  display: 'flex',
  flex: 'none',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapGroup,
  padding: `${vars.space8} ${vars.insetGroup}`,
  borderBottom: `var(--ph-canvas-line-width) solid ${vars.border}`,
  background: vars.glassBg,
  boxShadow: vars.glassHighlight,
  backdropFilter: `blur(${vars.glassBlur}) saturate(${vars.glassSaturate})`,
});

export const name = style({
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

export const counts = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.gapRelated,
  margin: '0',
  padding: '0',
  listStyle: 'none',
});

export const count = style({
  display: 'inline-flex',
  color: vars.ink2,
});

export const controls = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space4,
  marginLeft: 'auto',
});

export const zoom = style({
  minWidth: vars.sizeControlLg,
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textAlign: 'center',
});

export const viewport = style({
  position: 'relative',
  flex: '1',
  overflow: 'hidden',
  outline: 'none',
  cursor: 'grab',
  touchAction: 'none',
  userSelect: 'none',
});

globalStyle(`${viewport}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

globalStyle(`${viewport}[data-panning]`, {
  cursor: 'grabbing',
});

export const hint = style({
  position: 'absolute',
  width: 'var(--ph-canvas-line-width)',
  height: 'var(--ph-canvas-line-width)',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

export const plane = style({
  position: 'absolute',
  top: '0',
  left: '0',
  transformOrigin: '0 0',
});

export const column = style({
  position: 'absolute',
  color: 'var(--ph-canvas-column-color)',
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  whiteSpace: 'nowrap',
});

globalStyle(`${plane}[data-detail="far"] ${column}`, {
  fontSize: 'var(--ph-canvas-far-title-size)',
  lineHeight: 'var(--ph-canvas-far-title-line-height)',
});

/* Fundido al cambiar de banda sin remontar los nodos: cada banda tiene su propio nombre de animación, así
   cambiar `data-detail` en el plano la reinicia en el contenedor. Con movimiento reducido (sistema o prop), nada. */
export const nodes = style({});

for (const [detail, frames] of [['far', bandInFar], ['mid', bandInMid], ['near', bandInNear]] as const) {
  globalStyle(`${viewport}:not([data-reduced]) ${plane}[data-detail="${detail}"] ${nodes}`, {
    '@media': {
      '(prefers-reduced-motion: no-preference)': {
        animation: `${frames} var(--ph-canvas-motion-band) ${vars.easeOut}`,
      },
    },
  });
}

export const svg = style({
  position: 'absolute',
  top: '0',
  left: '0',
  overflow: 'visible',
  pointerEvents: 'none',
});

export const region = style({
  fill: 'var(--ph-canvas-region-fill)',
  stroke: 'var(--ph-canvas-region-stroke)',
  strokeWidth: 'var(--ph-canvas-line-width)',
});

export const edge = style({
  fill: 'none',
  stroke: 'var(--ph-canvas-edge-color)',
  strokeLinecap: 'round',
  strokeWidth: 'var(--ph-canvas-edge-width)',
});

export const arrow = style({
  fill: 'var(--ph-canvas-edge-color)',
});

export const regionlabel = style({
  position: 'absolute',
  display: 'flex',
  alignItems: 'center',
  gap: vars.space8,
  padding: `${vars.space12} ${vars.space24}`,
  whiteSpace: 'nowrap',
});

export const regiontitle = style({
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

export const regionstatus = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${plane}[data-detail="far"] ${regiontitle}`, {
  fontSize: 'var(--ph-canvas-far-title-size)',
  lineHeight: 'var(--ph-canvas-far-title-line-height)',
});

globalStyle(`${plane}[data-detail="far"] ${regionstatus}`, {
  fontSize: 'var(--ph-canvas-far-support-size)',
  lineHeight: 'var(--ph-canvas-far-support-line-height)',
});

export const item = style({
  position: 'absolute',
  cursor: 'default',
});

globalStyle(`${viewport}[data-hand] ${item}`, {
  cursor: 'grab',
});

globalStyle(`${viewport}[data-panning] ${item}`, {
  cursor: 'grabbing',
});

/* Varios seleccionados: cada uno lleva el anillo del conjunto. Uno solo lo marca su propio nodo. */
globalStyle(`${item}[data-picked]`, {
  borderRadius: vars.radiusGroup,
  outline: `${vars.focusRingWidth} solid ${vars.tint}`,
  outlineOffset: vars.focusRingOffset,
});

/* El conjunto que se arrastra pasa por delante de sus vecinos. */
globalStyle(`${item}[data-moving]`, {
  zIndex: vars.zRaised,
  willChange: 'transform',
});

/** El marco de selección, en px de pantalla sobre el viewport: se coloca con `transform` y su tamaño. */
export const marquee = style({
  position: 'absolute',
  top: '0',
  left: '0',
  zIndex: vars.zRaised,
  border: `var(--ph-canvas-line-width) solid ${vars.tint}`,
  borderRadius: vars.radiusMark,
  background: vars.tintSoft,
  opacity: 0.6,
  pointerEvents: 'none',
});

globalStyle(`${marquee}[hidden]`, {
  display: 'none',
});

/* Herramienta Comentario: el puntero apunta dónde irá el pin, también sobre los nodos. */
globalStyle(`${viewport}[data-tool="comment"], ${viewport}[data-tool="comment"] ${item}`, {
  cursor: 'crosshair',
});

/* Lienzo vacío: Titi te recibe en el centro, sobre el ambiente del proyecto. */
export const empty = style({
  position: 'absolute',
  inset: '0',
  zIndex: vars.zRaised,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapGroup,
  padding: vars.insetWindow,
  textAlign: 'center',
  cursor: 'default',
  pointerEvents: 'none',
  userSelect: 'text',
});

export const emptyCopy = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: vars.gapInline,
  maxWidth: vars.measure,
});

export const emptyTitle = style({
  margin: '0',
  color: vars.ink,
  font: vars.typeTitle,
  letterSpacing: vars.trackingTitle,
  textWrap: 'balance',
});

export const emptyText = style({
  margin: '0',
  color: vars.ink2,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  textWrap: 'pretty',
});

export const emptyActions = style({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: vars.gapInline,
  pointerEvents: 'auto',
});

globalStyle(`${header}[hidden]`, {
  display: 'none',
});
