import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Nota: lo escrito va opaco (surface), sin hundir. Se lee como texto, no como tarjeta: medida corta,
   ritmo de párrafo y tareas con su casilla. En mid y far el texto va en unidades del plano. */
export const bar = style({
  display: 'flex',
  flex: '1',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.gapInline,
  paddingLeft: vars.space4,
});

export const tasks = style({
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  fontVariantNumeric: 'tabular-nums',
});

export const read = style({
  flex: '1',
  minHeight: '0',
  padding: `${vars.insetRow} ${vars.insetGroup} ${vars.insetGroup}`,
  overflow: 'auto',
  outline: 'none',
  overscrollBehavior: 'contain',
});

globalStyle(`${read}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

globalStyle(`${read}:not([data-detail="near"])`, {
  padding: `${vars.insetRow} ${vars.insetPanel}`,
  overflow: 'hidden',
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
});

export const md = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  maxWidth: vars.measure,
  color: vars.ink,
});

globalStyle(`${md} > *`, {
  margin: '0',
});

globalStyle(`${md} h4, ${md} h5, ${md} h6`, {
  marginTop: vars.space8,
  font: vars.typeTitle,
  letterSpacing: vars.trackingTitle,
});

globalStyle(`${md} h5, ${md} h6`, {
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

globalStyle(`${read}:not([data-detail="near"]) ${md} h4, ${read}:not([data-detail="near"]) ${md} h5, ${read}:not([data-detail="near"]) ${md} h6`, {
  fontSize: 'inherit',
  lineHeight: 'inherit',
});

globalStyle(`${md} ul, ${md} ol`, {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  paddingLeft: vars.space20,
});

globalStyle(`${md} ul[data-tasks]`, {
  paddingLeft: '0',
  listStyle: 'none',
});

globalStyle(`${md} li[data-done]`, {
  color: vars.ink2,
});

/* La casilla de la tarea: canto fino; hecha, la tinta la llena y el texto se apaga. */
globalStyle(`${md} li > [role="img"]`, {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  width: '1em',
  height: '1em',
  border: `${vars.line} solid ${vars.borderStrong}`,
  borderRadius: vars.radiusMark,
  verticalAlign: '-0.12em',
});

globalStyle(`${md} li > [role="img"][data-done]`, {
  borderColor: 'transparent',
  background: vars.fillPress,
  color: vars.ink2,
});

globalStyle(`${md} li > [role="img"] svg`, {
  width: '0.8em',
  height: '0.8em',
});

globalStyle(`${md} blockquote`, {
  paddingLeft: vars.space12,
  borderLeft: `${vars.line} solid ${vars.borderStrong}`,
  color: vars.ink2,
});

globalStyle(`${md} code`, {
  padding: `0 ${vars.space4}`,
  borderRadius: vars.radiusMark,
  background: vars.fill,
  fontFamily: vars.fontMono,
});

globalStyle(`${md} pre`, {
  padding: `${vars.space8} ${vars.insetRow}`,
  overflow: 'auto',
  borderRadius: vars.radiusControl,
  background: vars.well,
  boxShadow: vars.wellShadow,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'pre-wrap',
});

globalStyle(`${md} a`, {
  color: vars.link,
  textDecorationThickness: vars.line,
  textUnderlineOffset: '0.2em',
});

/* ---------- Editar ---------- */
export const editor = style({
  display: 'flex',
  flex: '1',
  minHeight: '0',
});

export const textarea = style({
  flex: '1',
  minHeight: '0',
  padding: `${vars.insetRow} ${vars.insetGroup} ${vars.insetGroup}`,
  border: '0',
  outline: 'none',
  resize: 'none',
  background: 'none',
  color: vars.ink,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  caretColor: vars.cursor,
});

globalStyle(`${textarea}::selection`, {
  background: vars.selection,
});

/* Respuesta de «Preguntar» mientras llega o si falló. */
export const asking = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: vars.gapRelated,
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const askingline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${read}:not([data-detail="near"]) ${asking}, ${read}:not([data-detail="near"]) ${askingline}`, {
  font: 'inherit',
});

export const askreason = style({
  margin: '0',
  color: vars.danger,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  overflowWrap: 'anywhere',
});
