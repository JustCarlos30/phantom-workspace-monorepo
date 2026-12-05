import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Nodo: plano sobre el lienzo (surface + sombra de contacto); lo que flota encima es más claro. El borde transparente conserva la caja que mide layout.ts. */
export const node = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  boxSizing: 'border-box',
  width: '100%',
  height: '100%',
  padding: vars.space12,
  overflow: 'hidden',
  border: 'var(--ph-canvas-line-width) solid transparent',
  borderRadius: vars.radiusGroup,
  outline: 'none',
  background: vars.surface,
  boxShadow: vars.nodeMaterial,
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  contain: 'layout paint style',
});

globalStyle(`${node}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

export const head = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space8,
  minWidth: '0',
});

export const title = style({
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

globalStyle(`${node}[data-detail="near"] ${title}`, {
  overflowWrap: 'anywhere',
  whiteSpace: 'normal',
});

/* Marca de estado: el punto del sistema o, si está completada, un check neutro. */
export const done = style({
  color: vars.ink2,
});

export const line = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space8,
  minHeight: vars.space20,
  color: vars.ink2,
  whiteSpace: 'nowrap',
});

export const word = style({
  color: vars.ink2,
  font: vars.typeControl,
  fontSize: 'inherit',
  lineHeight: 'inherit',
});

/* El color de estado va solo en el punto y en la palabra, con el tono de texto accesible. */
globalStyle(`${word}[data-status="review"]`, {
  color: vars.sysYellowText,
});

globalStyle(`${word}[data-status="blocked"]`, {
  color: vars.danger,
});

export const summary = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  marginLeft: 'auto',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const summaryicon = style({});

globalStyle(`${summary}[data-failed] ${summaryicon}`, {
  color: vars.danger,
});

export const meta = style({
  overflow: 'hidden',
  color: vars.ink2,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const budget = style({});

globalStyle(`${budget} ${meta}`, {
  flex: 'none',
});

export const mono = style({
  fontFamily: vars.fontMono,
});

globalStyle(`${budget}`, {
  display: 'flex',
  alignItems: 'center',
  gap: vars.space8,
});

export const track = style({
  flex: '1',
  height: vars.space4,
  overflow: 'hidden',
  borderRadius: vars.radiusPill,
  background: vars.fill,
});

export const fill = style({
  height: '100%',
  borderRadius: vars.radiusPill,
  background: vars.ink3,
});

export const reason = style({
  margin: '0',
  color: vars.ink,
});

export const label = style({
  margin: '0',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textTransform: 'uppercase',
});

export const list = style({
  margin: '0',
  padding: '0',
  listStyle: 'none',
});

export const path = style({
  overflow: 'hidden',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const check = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space8,
  minHeight: vars.space20,
});

export const glyph = style({
  color: vars.ink3,
});

globalStyle(`${glyph}[data-state="running"]`, {
  color: vars.ink2,
});

globalStyle(`${glyph}[data-state="passed"]`, {
  color: vars.success,
});

globalStyle(`${glyph}[data-state="failed"]`, {
  color: vars.danger,
});

/* Detalle far: versión mínima con texto en unidades del plano (≥ micro desde z = 0.5). */
globalStyle(`${node}[data-detail="far"] ${title}`, {
  fontSize: 'var(--ph-canvas-far-title-size)',
  lineHeight: 'var(--ph-canvas-far-title-line-height)',
});

globalStyle(`${node}[data-detail="far"] ${line}, ${node}[data-detail="far"] ${summary}`, {
  fontSize: 'var(--ph-canvas-far-support-size)',
  lineHeight: 'var(--ph-canvas-far-support-line-height)',
});

/* Punto ampliado para far, también en el título de una card coordinada. */
export const mark = style({});

globalStyle(`${mark}[data-size="lg"]`, {
  width: vars.space16,
  height: vars.space16,
});

/* En revisión o bloqueada: el mismo acento y halo que una sesión que te necesita. */
globalStyle(`${node}[data-status="review"]`, { boxShadow: vars.nodeNeeds });
globalStyle(`${node}[data-status="blocked"]`, { boxShadow: vars.nodeFailed });
