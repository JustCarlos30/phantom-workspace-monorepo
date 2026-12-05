import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const riseFrames = keyframes({
  'from': {
    opacity: '0',
    transform: `translateY(${vars.space24})`,
  },
});

/* Objetos del lienzo: la misma caja que la sesión (plano opaco con sombra de contacto, radio de panel)
   y la misma cabecera. El texto de mid y far va en unidades del plano (src/tokens/canvas.ts). El cuerpo es
   hundido (well) para lo que viene de fuera, página o imagen, y opaco (surface) para lo escrito: la nota. */
export const node = style({
  vars: { '--text-size': 'inherit', '--text-line': 'inherit', '--mark-size': vars.sizeDot },
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
  border: 'var(--ph-canvas-line-width) solid transparent',
  borderRadius: vars.radiusPanel,
  outline: 'none',
  background: vars.surface,
  boxShadow: vars.nodeMaterial,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  contain: 'layout paint style',
});

globalStyle(`${node}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${node}[data-selected]`, {
  borderColor: vars.tint,
});

globalStyle(`${node}[data-detail="mid"]`, {
  vars: { '--text-size': 'var(--ph-canvas-mid-text-size)', '--text-line': 'var(--ph-canvas-mid-text-line-height)', '--mark-size': 'var(--ph-canvas-mid-mark)' },
});

globalStyle(`${node}[data-detail="far"]`, {
  vars: { '--text-size': 'var(--ph-canvas-far-support-size)', '--text-line': 'var(--ph-canvas-far-support-line-height)', '--mark-size': 'var(--ph-canvas-far-mark)' },
});

/* ---------- Cabecera: NodeHead; aquí solo el conteo de lejos ---------- */
export const count = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink2,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  fontVariantNumeric: 'tabular-nums',
});

export const dimicon = style({
  flex: 'none',
  color: vars.ink2,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

export const ink2 = style({
  color: vars.ink2,
});

/* ---------- Chip «de <sesión>» ---------- */
/* Dato secundario: canto fino, sin relleno; el color va solo en el punto del estado de su sesión. */
export const owner = style({
  display: 'inline-flex',
  flex: '0 1 auto',
  alignItems: 'center',
  gap: vars.space6,
  minWidth: '0',
  maxWidth: '100%',
  boxSizing: 'border-box',
  height: vars.sizeControlXs,
  padding: `0 ${vars.space8}`,
  border: `${vars.line} solid ${vars.borderStrong}`,
  borderRadius: vars.radiusPill,
  outline: 'none',
  background: 'none',
  color: vars.ink2,
  font: 'inherit',
  letterSpacing: 'inherit',
  whiteSpace: 'nowrap',
});

globalStyle(`button${owner}`, {
  cursor: 'pointer',
  transition: `background-color ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${owner}[data-hovered]`, {
  background: vars.fillHover,
  color: vars.ink,
});

globalStyle(`${owner}[data-pressed]`, {
  background: vars.fillPress,
});

globalStyle(`${owner}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${node}:not([data-detail="near"]) ${owner}`, {
  height: 'auto',
  padding: `${vars.space4} ${vars.space12}`,
});

export const ownerdot = style({
  flex: 'none',
  width: 'var(--mark-size)',
  height: 'var(--mark-size)',
});

export const ownerof = style({
  flex: 'none',
  color: vars.ink3,
});

export const ownername = style({
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink,
  textOverflow: 'ellipsis',
});

/* ---------- Barra (cerca) y cuerpo ---------- */
export const toolbar = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  padding: `0 ${vars.insetRow} ${vars.insetRow}`,
});

export const body = style({
  position: 'relative',
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  minHeight: '0',
});

globalStyle(`${body}[data-plane="well"]`, {
  margin: `0 ${vars.insetRow} ${vars.insetRow}`,
  overflow: 'hidden',
  borderRadius: `calc(${vars.radiusPanel} - ${vars.insetRow})`,
  background: vars.well,
  boxShadow: vars.wellShadow,
});

globalStyle(`${node}:not([data-detail="near"]) ${body}[data-plane="well"]`, {
  margin: `0 ${vars.insetGroup} ${vars.insetGroup}`,
});

globalStyle(`${body}[data-plane="surface"]`, {
  borderTop: `${vars.line} solid ${vars.border}`,
});

/* ---------- Pie (mid y far) ---------- */
export const foot = style({
  display: 'flex',
  flex: 'none',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space12} ${vars.space20}`,
  padding: `0 ${vars.insetPanel} ${vars.insetPanel}`,
  color: vars.ink2,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
});

export const footmeta = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space8,
});

/* Botón a la escala del plano: en mid y far un control normal queda demasiado pequeño. */
export const act = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 'var(--ph-canvas-mid-control)',
  padding: `0 ${vars.space20}`,
  border: '0',
  borderRadius: vars.radiusGroup,
  outline: 'none',
  background: vars.fillPress,
  boxShadow: vars.controlHighlight,
  color: vars.ink,
  font: 'inherit',
  letterSpacing: 'inherit',
  cursor: 'pointer',
});

globalStyle(`${act}[data-quiet]`, {
  background: 'none',
  boxShadow: 'none',
  color: vars.ink2,
});

globalStyle(`${act}[data-hovered]`, {
  background: vars.fillHover,
  color: vars.ink,
});

globalStyle(`${act}[data-pressed]`, {
  background: vars.fill,
});

globalStyle(`${act}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${node}[data-detail="far"] ${act}`, {
  minHeight: 'var(--ph-canvas-far-control)',
  padding: `0 ${vars.space24}`,
});

/* ---------- Comentarios ---------- */
/* Los hilos se despliegan abajo, sobre el cuerpo: el contenido no se encoge al abrirlos. */
export const drawer = style({
  position: 'absolute',
  right: '0',
  bottom: '0',
  left: '0',
  zIndex: vars.zRaised,
  maxHeight: '55%',
  overflow: 'auto',
  borderTop: `${vars.line} solid ${vars.border}`,
  borderRadius: `0 0 ${vars.radiusPanel} ${vars.radiusPanel}`,
  background: vars.bgElevated,
  animation: `${riseFrames} ${vars.durationFloat} ${vars.easeSpring} both`,
});

export const threads = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  padding: vars.insetRow,
});

export const threadlist = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space2,
  margin: '0',
  padding: '0',
  listStyle: 'none',
});

export const thread = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.gapRelated,
  padding: vars.space8,
  borderRadius: `calc(${vars.radiusPanel} - ${vars.insetRow})`,
});

globalStyle(`${thread}[data-active]`, {
  background: vars.selection,
});

export const threadmain = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  gap: vars.space2,
  minWidth: '0',
});

export const threadtext = style({
  display: '-webkit-box',
  margin: '0',
  overflow: 'hidden',
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
});

globalStyle(`${thread}[data-stage="resolved"] ${threadtext}`, {
  color: vars.ink3,
});

export const threadmeta = style({});

export const threadoutcome = style({});

globalStyle(`${threadmeta}, ${threadoutcome}`, {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space4} ${vars.space8}`,
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${threadoutcome}`, {
  gap: vars.space6,
});

export const outcome = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink,
});

globalStyle(`${outcome}[data-tone="attention"]`, {
  color: vars.sysYellowText,
});

globalStyle(`${outcome}[data-tone="error"]`, {
  color: vars.danger,
});

export const threadactions = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
});

export const threadsempty = style({
  margin: '0',
  padding: vars.space8,
  color: vars.ink2,
  font: vars.typeSupport,
});

export const threadsmore = style({
  alignSelf: 'flex-start',
});

/* El número del hilo: el mismo en la lista y en el pin. Abierto en tinta; encargado, solo el canto. */
export const pinmark = style({});

export const pin = style({});

globalStyle(`${pinmark}, ${pin}`, {
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  minWidth: vars.sizeControlXs,
  height: vars.sizeControlXs,
  padding: `0 ${vars.space4}`,
  border: `${vars.line} solid transparent`,
  borderRadius: `${vars.radiusPill} ${vars.radiusPill} ${vars.radiusPill} ${vars.space2}`,
  background: vars.action,
  color: vars.onAction,
  font: vars.typeMicro,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '0',
});

globalStyle(`${pinmark}[data-stage="assigned"], ${pin}[data-stage="assigned"]`, {
  borderColor: vars.borderStrong,
  background: vars.bgElevated,
  color: vars.ink,
});

globalStyle(`${pinmark}[data-stage="resolved"]`, {
  background: vars.fill,
  color: vars.ink3,
});

export const pins = style({
  position: 'absolute',
  inset: '0',
  pointerEvents: 'none',
});

/* Clavado por la punta: la esquina recta del pin señala el sitio. */
globalStyle(`${pin}`, {
  position: 'absolute',
  outline: 'none',
  boxShadow: vars.shadowRaised,
  cursor: 'pointer',
  transform: 'translateY(-100%)',
  pointerEvents: 'auto',
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${pin}[data-hovered], ${pin}[data-active]`, {
  transform: `translateY(-100%) scale(${vars.scaleGrab})`,
});

globalStyle(`${pin}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${drawer}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
  },
});

globalStyle(`${pin}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});

/* ---------- Preguntar ---------- */
export const ask = style({
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `0 ${vars.insetRow} ${vars.insetRow}`,
});

export const askrow = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space6,
  minWidth: '0',
  height: vars.sizeControlSm,
  padding: `0 ${vars.space2} 0 ${vars.space12}`,
  borderRadius: vars.radiusPill,
  background: vars.well,
  boxShadow: vars.wellShadow,
});

globalStyle(`${askrow}:focus-within`, {
  outline: `${vars.line} solid ${vars.fieldFocusBorder}`,
  outlineOffset: `calc(${vars.line} * -1)`,
});

export const askfield = style({
  display: 'flex',
  flex: '1',
  minWidth: '0',
});

export const askinput = style({
  flex: '1',
  minWidth: '0',
  padding: '0',
  border: '0',
  outline: 'none',
  background: 'none',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  caretColor: vars.cursor,
});

globalStyle(`${askinput}::placeholder`, {
  color: vars.ink3,
});

export const askhint = style({
  margin: '0',
  padding: `0 ${vars.space12}`,
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});
