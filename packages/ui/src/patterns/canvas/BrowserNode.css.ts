import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const sweepFrames = keyframes({
  'from': {
    transform: 'translateX(-100%)',
  },
  'to': {
    transform: 'translateX(250%)',
  },
});

/* Navegador: la página es contenido de fuera, así que va hundida (well) bajo la cabecera común. La foto
   llena el ancho y se recorta abajo; dormida, se apaga sin desaparecer, para que se reconozca. */
export const page = style({
  position: 'relative',
  flex: '1',
  minHeight: '0',
  overflow: 'hidden',
});

/** El sitio de la página viva: ocupa toda la página, sobre la foto. */
export const live = style({
  position: 'absolute',
  inset: '0',
  display: 'flex',
});

export const snapshot = style({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  objectPosition: 'top center',
  userSelect: 'none',
  transition: `opacity ${vars.durationControl} ${vars.easeOut}, filter ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${page}[data-asleep] ${snapshot}`, {
  filter: 'grayscale(1)',
  opacity: '0.28',
});

export const loading = style({
  position: 'absolute',
  top: '0',
  left: '0',
  zIndex: vars.zRaised,
  width: '40%',
  height: vars.space2,
  borderRadius: vars.radiusPill,
  background: vars.tint,
  animation: `${sweepFrames} ${vars.durationSweep} ${vars.easeInOut} infinite`,
  animationPlayState: vars.motionState,
});

export const age = style({
  position: 'absolute',
  right: vars.space8,
  bottom: vars.space8,
  padding: `${vars.space2} ${vars.space8}`,
  borderRadius: vars.radiusPill,
  background: vars.bgElevated,
  outline: `${vars.line} solid ${vars.border}`,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/* Levantando, dormida o fallida: lo dice en el centro, con su verbo. */
export const cover = style({
  position: 'absolute',
  inset: '0',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapRelated,
  padding: vars.insetPanel,
  color: vars.ink2,
  textAlign: 'center',
});

export const covertitle = style({
  margin: '0',
  color: vars.ink,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

export const coverdetail = style({
  maxWidth: vars.measureNarrow,
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  overflowWrap: 'anywhere',
});

export const coveractions = style({
  display: 'flex',
  gap: vars.space4,
});

globalStyle(`${page}[data-detail="mid"] ${covertitle}`, {
  fontSize: 'var(--ph-canvas-mid-title-size)',
  lineHeight: 'var(--ph-canvas-mid-title-line-height)',
});

globalStyle(`${page}[data-detail="far"] ${covertitle}`, {
  fontSize: 'var(--ph-canvas-far-title-size)',
  lineHeight: 'var(--ph-canvas-far-title-line-height)',
});

globalStyle(`${page}:not([data-detail="near"]) ${coverdetail}`, {
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
});

export const dim = style({
  flex: 'none',
  color: vars.ink3,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

/* ---------- Barra ---------- */
export const address = style({
  display: 'flex',
  flex: '1',
  alignItems: 'center',
  gap: vars.space6,
  minWidth: '0',
  height: vars.sizeControlSm,
  padding: `0 ${vars.space12}`,
  borderRadius: vars.radiusPill,
  background: vars.well,
  boxShadow: vars.wellShadow,
});

globalStyle(`${address}:focus-within`, {
  outline: `${vars.line} solid ${vars.fieldFocusBorder}`,
  outlineOffset: `calc(${vars.line} * -1)`,
});

export const addresstag = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const addressinput = style({
  flex: '1',
  minWidth: '0',
  padding: '0',
  border: '0',
  outline: 'none',
  background: 'none',
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  caretColor: vars.cursor,
});

globalStyle(`${addressinput}:focus`, {
  color: vars.ink,
});

globalStyle(`${addressinput}::selection`, {
  background: vars.selection,
});

/* ---------- Pie (media) ---------- */
export const route = style({
  display: 'inline-flex',
  alignItems: 'baseline',
  gap: vars.space12,
  minWidth: '0',
  overflow: 'hidden',
  whiteSpace: 'nowrap',
});

export const mono = style({
  overflow: 'hidden',
  fontFamily: vars.fontMono,
  textOverflow: 'ellipsis',
});

export const key = style({
  color: vars.ink,
});

/* ---------- Fila «Vista previa» (va en la sesión) ---------- */
export const row = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.space4} 0 ${vars.insetRow}`,
  borderRadius: vars.radiusControl,
  background: vars.surface,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const rowlabel = style({
  flex: 'none',
  color: vars.ink,
});

export const rowstate = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink,
});

globalStyle(`${rowstate}[data-tone="error"]`, {
  color: vars.danger,
});

export const rowhost = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink3,
  fontFamily: vars.fontMono,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

globalStyle(`${loading}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      width: '100%',
      animation: 'none',
      opacity: '0.6',
    },
  },
});

globalStyle(`${snapshot}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});
