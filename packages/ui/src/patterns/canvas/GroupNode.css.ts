import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const unfoldFrames = keyframes({
  'from': {
    opacity: '0',
    transform: `scale(${vars.scaleIn})`,
  },
});

const foldFrames = keyframes({
  'from': {
    opacity: '0',
    transform: `scale(${vars.scaleIn})`,
    transformOrigin: 'top left',
  },
});

/* Nodo de grupo: la misión dibujada. El tono es identidad, no estado: va en el canto, en un velo del
   relleno y en la muestra junto al título. El estado de lo que hay dentro va, como siempre, en punto y
   palabra. La cabecera copia la anatomía de SessionNode y escala en mid y far con unidades del plano. */
export const group = style({
  vars: { '--tone': vars.ink3, '--swatch': 'var(--ph-canvas-group-swatch)', '--title-size': 'inherit', '--title-line': 'inherit', '--text-size': 'inherit', '--text-line': 'inherit', '--mark-size': vars.sizeDot, '--edge': 'color-mix(in oklab, var(--tone) var(--ph-canvas-group-stroke-share), transparent)' },
  position: 'relative',
  boxSizing: 'border-box',
  width: '100%',
  height: '100%',
  border: 'var(--ph-canvas-group-stroke-width) solid var(--edge)',
  borderRadius: vars.radiusWindow,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
});

globalStyle(`${group}[data-tone="red"]`, {
  vars: { '--tone': vars.sysRed },
});

globalStyle(`${group}[data-tone="orange"]`, {
  vars: { '--tone': vars.sysOrange },
});

globalStyle(`${group}[data-tone="yellow"]`, {
  vars: { '--tone': vars.sysYellow },
});

globalStyle(`${group}[data-tone="green"]`, {
  vars: { '--tone': vars.sysGreen },
});

globalStyle(`${group}[data-tone="cyan"]`, {
  vars: { '--tone': vars.sysCyan },
});

globalStyle(`${group}[data-tone="blue"]`, {
  vars: { '--tone': vars.sysBlue },
});

globalStyle(`${group}[data-tone="purple"]`, {
  vars: { '--tone': vars.sysPurple },
});

globalStyle(`${group}[data-tone="pink"]`, {
  vars: { '--tone': vars.sysPink },
});

globalStyle(`${group}[data-detail="mid"]`, {
  vars: { '--swatch': 'var(--ph-canvas-group-mid-swatch)', '--title-size': 'var(--ph-canvas-group-mid-title-size)', '--title-line': 'var(--ph-canvas-group-mid-title-line-height)', '--text-size': 'var(--ph-canvas-group-mid-text-size)', '--text-line': 'var(--ph-canvas-group-mid-text-line-height)', '--mark-size': 'var(--ph-canvas-mid-mark)' },
});

globalStyle(`${group}[data-detail="far"]`, {
  vars: { '--swatch': 'var(--ph-canvas-group-far-swatch)', '--title-size': 'var(--ph-canvas-group-far-title-size)', '--title-line': 'var(--ph-canvas-group-far-title-line-height)', '--text-size': 'var(--ph-canvas-group-far-text-size)', '--text-line': 'var(--ph-canvas-group-far-text-line-height)', '--mark-size': 'var(--ph-canvas-far-mark)' },
});

/* Elegido como destino de Phantom: el canto toma el color del proyecto, como en la sesión. */
globalStyle(`${group}[data-selected]`, {
  vars: { '--edge': vars.tint },
});

/* ---------- Marco ---------- */
/* Calma en lo grande: un velo del tono, el lienzo se sigue viendo debajo. */
export const frame = style({
  background: 'color-mix(in oklab, var(--tone) var(--ph-canvas-group-fill-share), transparent)',
});

/* Desplegar: el marco crece desde el chip, de arriba a la izquierda hacia fuera. Solo transform y opacity
   (ENGINE §3): animar clip-path repinta el marco entero en cada fotograma. */
globalStyle(`${frame}[data-reveal="unfold"]`, {
  transformOrigin: 'top left',
  animation: `${unfoldFrames} ${vars.durationFloat} ${vars.easeOut} both`,
});

/* ---------- Chip ---------- */
/* Plegado es contenido que se toca: opaco y con sombra de contacto, como un nodo. Mismo canto de tono. */
export const chip = style({
  display: 'flex',
  alignItems: 'center',
  borderRadius: vars.radiusPanel,
  background: vars.surface,
  boxShadow: vars.shadowRaised,
});

globalStyle(`${chip}[data-reveal="fold"]`, {
  animation: `${foldFrames} ${vars.durationFloat} ${vars.easeSpring} both`,
});

/* ---------- Cabecera ---------- */
export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  boxSizing: 'border-box',
  maxWidth: 'min(100%, 44rem)',
  padding: `${vars.insetGroup} ${vars.insetGroup} ${vars.insetRow}`,
  borderRadius: vars.radiusWindow,
  outline: 'none',
  cursor: 'default',
});

globalStyle(`${head}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingOffset} * -1)`,
});

globalStyle(`${chip} ${head}`, {
  flex: '1',
  maxWidth: '100%',
  borderRadius: vars.radiusPanel,
});

globalStyle(`${group}[data-detail="mid"] ${head}, ${group}[data-detail="far"] ${head}`, {
  gap: vars.space8,
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.space8}`,
});

globalStyle(`${group}${chip} ${head}`, {
  padding: vars.insetGroup,
});

export const titleline = style({
  display: 'flex',
  alignItems: 'center',
  gap: 'calc(var(--swatch) * 0.6)',
  minWidth: '0',
  minHeight: vars.sizeControlSm,
});

export const swatch = style({
  flex: 'none',
  width: 'var(--swatch)',
  height: 'var(--swatch)',
  borderRadius: 'calc(var(--swatch) / 4)',
  background: 'var(--tone)',
});

export const title = style({
  flex: '1',
  minWidth: '0',
  margin: '0',
  overflow: 'hidden',
  font: vars.typeHeadline,
  fontSize: 'var(--title-size)',
  lineHeight: 'var(--title-line)',
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const tools = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space2,
});

export const rename = style({
  flex: '1',
  minWidth: '0',
});

export const renameinput = style({
  boxSizing: 'border-box',
  width: '100%',
  height: vars.sizeControlSm,
  padding: `0 ${vars.space8}`,
  border: `${vars.line} solid ${vars.borderStrong}`,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: vars.well,
  color: vars.ink,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

globalStyle(`${renameinput}:focus-visible`, {
  borderColor: vars.focusRing,
});

export const stateline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

export const state = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  whiteSpace: 'nowrap',
});

globalStyle(`${state}[data-tone="attention"]`, {
  color: vars.sysYellowText,
});

globalStyle(`${state}[data-tone="error"]`, {
  color: vars.danger,
});

export const mark = style({
  width: 'var(--mark-size)',
  height: 'var(--mark-size)',
});

export const bad = style({
  color: vars.danger,
});

export const contents = style({
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

globalStyle(`${state} + ${contents}::before`, {
  marginRight: vars.gapInline,
  content: '"·"',
});

export const next = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: '0',
  margin: '0',
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

export const nextlabel = style({
  flex: 'none',
  color: vars.ink2,
});

export const nexttext = style({
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- Vacío ---------- */
export const empty = style({
  position: 'absolute',
  inset: 'var(--ph-canvas-group-head-height) 0 0',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.space8,
  padding: vars.insetPanel,
  color: vars.ink2,
  textAlign: 'center',
  pointerEvents: 'none',
});

export const emptyicon = style({
  color: vars.ink3,
});

export const emptytext = style({
  maxWidth: '32ch',
  margin: '0',
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

/* «Preguntar» bajo la cabecera: ancho para escribir aunque el título sea corto. */
export const ask = style({
  width: 'min(100%, 28rem)',
  minWidth: 'min(100%, 24rem)',
  padding: `${vars.space4} 0 0`,
});
