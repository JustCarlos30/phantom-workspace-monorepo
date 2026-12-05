import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const breatheFrames = keyframes({
  '50%': {
    opacity: '0.45',
  },
});

/* * El árbol de una sesión. Vive en el hueco de la franja de plan de SessionNode y habla su idioma: filas de
 * una línea, rótulos pequeños, estado con punto o icono más palabra. Lo propio es el raíl: una línea fina por
 * nivel que une cada hijo con su padre, como en el Finder; el de un hijo que trabaja se enciende. */
export const tree = style({
  vars: { '--indent': vars.space24 },
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  minHeight: '0',
  borderTop: `${vars.line} solid ${vars.border}`,
});

/* Abierto, el árbol gana sitio al hilo sin comérselo. */
globalStyle(`${tree}[data-expanded]`, {
  flex: '0 1 auto',
  maxHeight: '45%',
});

/* ---------- La línea de arriba ---------- */
/* La fila «Vista previa», fija bajo la cabecera del árbol, abierto o plegado. */
export const preview = style({
  padding: `0 ${vars.insetRow} ${vars.space4}`,
});

export const head = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  width: '100%',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.insetGroup}`,
  border: '0',
  outline: 'none',
  background: 'none',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'start',
  cursor: 'pointer',
});

globalStyle(`${head}[data-hovered]`, {
  background: vars.fill,
});

globalStyle(`${head}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

globalStyle(`${head}[data-disabled]`, {
  cursor: 'default',
});

export const headline = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const summary = style({
  flex: 'none',
  color: vars.ink3,
  whiteSpace: 'nowrap',
});

globalStyle(`${summary}[data-waiting]`, {
  color: vars.sysYellowText,
});

export const headchevron = style({
  flex: 'none',
  color: vars.ink3,
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${tree}[data-expanded] ${headchevron}`, {
  transform: 'rotate(90deg)',
});

/* ---------- El cuerpo ---------- */
export const panel = style({
  display: 'flex',
  flex: '0 1 auto',
  flexDirection: 'column',
  minHeight: '0',
});

globalStyle(`${panel}[hidden]`, {
  display: 'none',
});

export const scroll = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minHeight: '0',
  padding: `0 ${vars.insetGroup} ${vars.insetRow}`,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  scrollbarWidth: 'thin',
});

export const label = style({
  margin: '0',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textTransform: 'uppercase',
});

export const count = style({});

export const meta = style({});

export const at = style({});

globalStyle(`${count}, ${meta}, ${at}`, {
  flex: 'none',
  color: vars.ink3,
  font: vars.typeMicro,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: vars.trackingMicro,
  whiteSpace: 'nowrap',
});

export const strong = style({
  color: vars.ink,
});

export const mono = style({
  minWidth: '0',
  overflow: 'hidden',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const icon = style({
  flex: 'none',
  color: vars.ink3,
});

export const check = style({
  flex: 'none',
  color: vars.ink2,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

export const warn = style({
  flex: 'none',
  color: vars.attention,
});

export const dot = style({
  flex: 'none',
});

export const fill = style({
  flex: '1',
});

/* ---------- Origen ---------- */
export const origin = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  width: '100%',
  minHeight: vars.sizeRow,
  margin: '0',
  padding: `0 ${vars.space8}`,
  border: '0',
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'none',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'start',
});

/* Solo el encargo lleva a algún sitio: entonces es un botón en relleno. */
globalStyle(`${origin}[data-press]`, {
  background: vars.fill,
  cursor: 'pointer',
});

globalStyle(`${origin}[data-hovered]`, {
  background: vars.fillHover,
});

globalStyle(`${origin}[data-pressed]`, {
  background: vars.fillPress,
});

globalStyle(`${origin}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${origin} ${meta}`, {
  color: vars.ink2,
});

export const originwho = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- Grupos ---------- */
export const group = style({});

export const section = style({});

globalStyle(`${group}, ${section}`, {
  display: 'flex',
  flexDirection: 'column',
  minWidth: '0',
});

export const grouphead = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: '0',
  padding: `${vars.space8} 0 ${vars.space4}`,
});

export const plan = style({
  flex: '0 1 auto',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const branches = style({
  display: 'flex',
  flexDirection: 'column',
  outline: 'none',
});

/* Entre grupos, aire; dentro, las filas se tocan para que el raíl no se corte. */
globalStyle(`${section} + ${section} ${grouphead}`, {
  paddingTop: vars.gapRelated,
});

/* ---------- Filas ---------- */
export const item = style({});

export const phase = style({});

globalStyle(`${item}, ${phase}`, {
  position: 'relative',
  borderRadius: vars.radiusControl,
  outline: 'none',
  color: vars.ink2,
  cursor: 'default',
});

globalStyle(`${item}[data-hovered]:not([data-leaf]), ${phase}[data-hovered]`, {
  background: vars.fill,
});

globalStyle(`${item}[data-focus-visible], ${phase}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

globalStyle(`${item}[data-href], ${item}[data-has-action]`, {
  cursor: 'pointer',
});

export const row = style({
  vars: { '--pad': 'calc((var(--level) - 1) * var(--indent))' },
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minWidth: '0',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.space4} 0 calc(var(--pad) + ${vars.space4})`,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/* Las líneas de detalle son más bajas: se leen, no se eligen. */
globalStyle(`${item}[data-leaf] ${row}`, {
  minHeight: vars.space24,
});

/* El raíl: la línea que une un hijo con su padre, a la altura del chevron del padre. */
export const rail = style({
  position: 'absolute',
  top: '0',
  bottom: '0',
  left: `calc(var(--pad) - var(--indent) + ${vars.space12})`,
  width: vars.line,
  background: vars.borderStrong,
});

globalStyle(`${rail}[data-live]`, {
  background: vars.working,
  animation: `${breatheFrames} ${vars.durationPulse} ${vars.easeInOut} infinite`,
  animationPlayState: vars.motionState,
});

export const chevron = style({});

export const chevronspace = style({});

globalStyle(`${chevron}, ${chevronspace}`, {
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  width: vars.space16,
  height: vars.space16,
});

globalStyle(`${chevron}`, {
  padding: '0',
  border: '0',
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'none',
  color: vars.ink3,
  cursor: 'pointer',
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${chevron}[data-hovered]`, {
  color: vars.ink,
});

globalStyle(`${chevron}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${item}[data-expanded] ${chevron}`, {
  transform: 'rotate(90deg)',
});

export const title = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const state = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink2,
  whiteSpace: 'nowrap',
});

globalStyle(`${state}[data-tone="attention"]`, {
  color: vars.sysYellowText,
});

globalStyle(`${state}[data-tone="error"]`, {
  color: vars.danger,
});

/* El menú de la rama aparece al pasar o con foco: el reposo es solo la línea. */
export const more = style({
  flex: 'none',
  opacity: '0',
  transition: `opacity ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${item}[data-hovered] ${more}, ${item}:focus-within ${more}, ${phase}[data-hovered] ${more}, ${phase}:focus-within ${more}, ${more}[aria-expanded="true"]`, {
  opacity: '1',
});

globalStyle(`${more}`, {
  '@media': {
    '(hover: none)': {
      opacity: '1',
    },
  },
});

/* ---------- Detalle ---------- */
export const key = style({
  flex: 'none',
  color: vars.ink,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const detail = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink2,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const quiet = style({
  flex: 'none',
  color: vars.ink3,
});

globalStyle(`${quiet}[data-tone="error"]`, {
  color: vars.danger,
});

export const said = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink2,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const command = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const facts = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const meter = style({
  flex: '1',
  minWidth: vars.space48,
});

/* El bloqueo dice qué pasó y cómo se sale, en dos líneas: es lo único que no cabe en una. */
export const blocker = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  gap: vars.space2,
  minWidth: '0',
  padding: `${vars.space4} 0`,
});

export const blockerhead = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.gapInline,
  minWidth: '0',
});

globalStyle(`${blockerhead} ${detail}`, {
  display: '-webkit-box',
  whiteSpace: 'normal',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
});

export const remedy = style({
  paddingLeft: `calc(${vars.sizeIconSm} + ${vars.gapInline})`,
  color: vars.ink3,
});

/* ---------- Fases ---------- */
export const phases = style({
  display: 'flex',
  flexDirection: 'column',
  outline: 'none',
});

globalStyle(`${phase}`, {
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.space4}`,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${phase}[data-dragging]`, {
  opacity: '0.4',
});

globalStyle(`${phase}[data-status="done"] ${title}`, {
  color: vars.ink2,
});

export const ordinal = style({
  flex: 'none',
  minWidth: vars.space12,
  color: vars.ink3,
  font: vars.typeMicro,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: vars.trackingMicro,
  textAlign: 'end',
});

/* El asa: seis puntos dibujados con dos gradientes de la tinta; aparece al pasar, como el menú. */
export const grip = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  width: vars.space12,
  height: vars.space24,
  padding: '0',
  border: '0',
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'none',
  color: vars.ink3,
  opacity: '0',
  cursor: 'grab',
  transition: `opacity ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`${phase}[data-hovered] ${grip}, ${phase}:focus-within ${grip}, ${grip}[data-focus-visible]`, {
  opacity: '1',
});

globalStyle(`${grip}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${grip}`, {
  '@media': {
    '(hover: none)': {
      opacity: '1',
    },
  },
});

export const gripdots = style({
  width: vars.space6,
  height: vars.space12,
  backgroundImage: `radial-gradient(circle, currentcolor ${vars.line}, transparent calc(${vars.line} * 1.5))`,
  backgroundSize: `${vars.space4} ${vars.space4}`,
});

/* Dónde cae lo que arrastras: una línea en el color del proyecto, como la selección. */
export const drop = style({
  height: vars.line,
  margin: `calc(${vars.line} * -1) 0`,
  outline: 'none',
});

globalStyle(`${drop}[data-drop-target]`, {
  background: vars.tint,
});

globalStyle(`${rail}[data-live]`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
  },
});

globalStyle(`${headchevron}, ${chevron}, ${more}, ${grip}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});
