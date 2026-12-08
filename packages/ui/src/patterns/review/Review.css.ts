/**
 * Hoja de revisión. Opaca: es contenido (código), no vidrio. Nace del nodo sobre la mesa atenuada; el
 * código va en el plano hundido y el diff sigue la regla 1: color fuerte en lo pequeño (canto, signo y
 * palabra cambiada), la línea apenas teñida.
 *
 * Sin animaciones infinitas: solo la entrada del velo (`veilIn`) y transiciones cortas.
 */
import { createVar, globalStyle, style, type StyleRule } from '@vanilla-extract/css';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Ancho de una columna de números de línea. */
const num = createVar();
/** Grosor del canto de color del signo. */
const edge = createVar();

const focusRing = `${vars.focusRingWidth} solid ${vars.focusRing}`;
const insetRing = `calc(${vars.focusRingWidth} * -1)`;
const reducedMotion = '(prefers-reduced-motion: reduce)';

/* ---------- Velo y hoja ---------- */

export const overlay = style({
  position: 'fixed',
  inset: 0,
  display: 'flex',
  boxSizing: 'border-box',
  padding: vars.insetWindow,
  background: vars.bgScrim,
  zIndex: vars.zScrim,
  selectors: {
    '&[data-entering]': { animation: `${veilIn} ${vars.durationFloat} ${vars.easeOut}` },
  },
  '@media': {
    [reducedMotion]: { selectors: { '&[data-entering]': { animation: 'none' } } },
  },
});

/** Las medidas del diff. Las fija la hoja; `diffScope` las da a quien pinta `DiffFile` fuera de ella. */
const diffVars = {
  [num]: `calc(${vars.space32} + ${vars.space4})`,
  [edge]: vars.space2,
};

/** Ámbito para pintar `DiffFile` fuera de la hoja de revisión (el historial Git). */
export const diffScope = style({ vars: diffVars });

export const sheet = style({
  vars: diffVars,
  display: 'flex',
  flex: 1,
  minWidth: 0,
  minHeight: 0,
  overflow: 'hidden',
  borderRadius: vars.radiusWindow,
  outline: 'none',
  background: vars.surface,
  boxShadow: vars.shadowFloat,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  zIndex: vars.zModal,
});

export const dialog = style({
  display: 'grid',
  flex: 1,
  gridTemplateRows: 'auto minmax(0, 1fr) auto',
  minWidth: 0,
  outline: 'none',
});

/* ---------- Cabecera: la misma del nodo, con el avance de la revisión ---------- */

export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.insetRow}`,
  borderBottom: `${vars.line} solid ${vars.border}`,
});

export const titleline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  minHeight: vars.sizeControlSm,
});

export const brand = style({ flex: 'none', color: vars.ink2 });

export const title = style({
  minWidth: 0,
  margin: 0,
  overflow: 'hidden',
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const branch = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'nowrap',
});

export const base = style({ color: vars.ink3 });

export const tools = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  marginLeft: 'auto',
});

export const stateline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const state = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-tone="attention"]': { color: vars.sysYellowText },
    '&[data-tone="error"]': { color: vars.danger },
  },
});

export const reason = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const progress = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  marginLeft: 'auto',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});

export const progressbar = style({ width: vars.measureMeta });

export const add = style({ color: vars.diffAdd });

export const del = style({ color: vars.diffDel });

/* ---------- Cuerpo: índice y código ---------- */

export const body = style({
  display: 'grid',
  gridTemplateColumns: `${vars.widthSidebar} minmax(0, 1fr)`,
  minHeight: 0,
});

export const index = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapGroup,
  minHeight: 0,
  padding: vars.insetSidebar,
  overflow: 'auto',
  borderRight: `${vars.line} solid ${vars.border}`,
  scrollbarWidth: 'thin',
});

export const goal = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `${vars.space4} ${vars.insetRow} 0`,
});

export const label = style({
  margin: 0,
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const goaltext = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const group = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

/* Secciones de Finder: rótulo pequeño, cuenta al final y el chevron solo en hover o cerrada. */
export const grouphead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space6,
  minHeight: vars.sizeControlXs,
  padding: `0 ${vars.insetRow}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'transparent',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textAlign: 'left',
  cursor: 'default',
  selectors: {
    '&[data-focus-visible]': { outline: focusRing },
    [`${group}[data-risk] &`]: { color: vars.sysYellowText },
  },
});

export const grouptitle = style({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const riskicon = style({ flex: 'none' });

export const groupdone = style({ flex: 'none', color: vars.ink3 });

export const groupcount = style({ fontVariantNumeric: 'tabular-nums' });

export const groupchevron = style({
  flex: 'none',
  opacity: 0,
  transform: 'rotate(90deg)',
  transition: `opacity ${vars.durationControl} ${vars.easeOut}, transform ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${grouphead}[aria-expanded="false"] &`]: { opacity: 1, transform: 'none' },
    [`${grouphead}[data-hovered] &, ${grouphead}[data-focus-visible] &`]: { opacity: 1 },
  },
  '@media': { [reducedMotion]: { transition: 'none' } },
});

export const list = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

/* Una línea, un dato: visto, nombre (y su carpeta apagada) y a la derecha las cuentas o el riesgo. */
export const filerow = style({
  display: 'grid',
  gridTemplateColumns: `${vars.sizeIcon} minmax(0, 1fr) auto`,
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  width: '100%',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'transparent',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'left',
  cursor: 'default',
  selectors: {
    '&[data-hovered]': { background: vars.sheetHover },
    '&[data-active]': { background: vars.selection },
    '&[data-focus-visible]': { outline: focusRing, outlineOffset: insetRing },
  },
});

export const seenmark = style({
  display: 'grid',
  placeItems: 'center',
  color: vars.ink2,
});

export const ring = style({
  boxSizing: 'border-box',
  width: vars.sizeDot,
  height: vars.sizeDot,
  border: `${vars.line} solid ${vars.ink3}`,
  borderRadius: vars.radiusPill,
});

export const rowname = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.space6,
  minWidth: 0,
  overflow: 'hidden',
  whiteSpace: 'nowrap',
});

export const rowfile = style({
  flex: 'none',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  selectors: {
    [`${filerow}[data-viewed] &`]: { color: vars.ink2 },
    [`${filerow}[data-discarded] &`]: { color: vars.ink3, textDecoration: 'line-through' },
  },
});

export const rowdir = style({
  minWidth: 0,
  overflow: 'hidden',
  color: vars.ink3,
  font: vars.typeMicro,
  textOverflow: 'ellipsis',
});

export const rowcounts = style({
  display: 'inline-flex',
  gap: vars.space4,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  fontVariantNumeric: 'tabular-nums',
});

export const rowrisk = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-tone="attention"]': { color: vars.sysYellowText },
    '&[data-tone="error"]': { color: vars.danger },
  },
});

export const rownotes = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space2,
  color: vars.tint,
  font: vars.typeMicro,
});

/* El código: plano hundido. Los archivos se separan por su cabecera fija, sin cajas. */
export const code = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapGroup,
  minWidth: 0,
  minHeight: 0,
  padding: `0 ${vars.insetPanel}`,
  overflow: 'auto',
  background: vars.well,
  boxShadow: vars.wellShadow,
  scrollbarWidth: 'thin',
});

export const end = style({
  margin: 0,
  padding: `0 0 ${vars.insetWindow}`,
  color: vars.ink3,
  font: vars.typeSupport,
  textAlign: 'center',
});

/* ---------- Un archivo ---------- */

export const file = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
});

export const filehead = style({
  position: 'sticky',
  top: 0,
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minHeight: vars.sizeControl,
  padding: `${vars.space6} 0`,
  borderBottom: `${vars.line} solid ${vars.border}`,
  background: vars.well,
  zIndex: vars.zSticky,
});

export const fold = style({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: vars.sizeControlXs,
  height: vars.sizeControlXs,
  padding: 0,
  border: 0,
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'transparent',
  color: vars.ink3,
  cursor: 'default',
  selectors: {
    '&[data-hovered]': { background: vars.sheetHover, color: vars.ink },
    '&[data-focus-visible]': { outline: focusRing },
  },
});

export const foldicon = style({
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${filehead}[data-open] &`]: { transform: 'rotate(90deg)' },
  },
  '@media': { [reducedMotion]: { transition: 'none' } },
});

export const path = style({
  display: 'flex',
  alignItems: 'baseline',
  minWidth: 0,
  overflow: 'hidden',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'nowrap',
});

export const dir = style({
  minWidth: 0,
  overflow: 'hidden',
  color: vars.ink3,
  textOverflow: 'ellipsis',
});

export const name = style({ flex: 'none', color: vars.ink });

globalStyle(`${file}[data-discarded] ${path}`, { color: vars.ink3, textDecoration: 'line-through' });

export const flags = style({
  display: 'inline-flex',
  flex: 'none',
  gap: vars.gapRelated,
});

export const flag = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-tone="attention"]': { color: vars.sysYellowText },
    '&[data-tone="error"]': { color: vars.danger },
  },
});

export const counts = style({
  display: 'inline-flex',
  flex: 'none',
  gap: vars.space6,
  marginLeft: 'auto',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  fontVariantNumeric: 'tabular-nums',
});

export const seen = style({ flex: 'none' });

export const discarded = style({
  margin: 0,
  padding: `${vars.space8} ${vars.insetRow}`,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const filebody = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  paddingTop: vars.space8,
});

/* ---------- Un trozo: por qué (el paso), dónde y sus líneas ---------- */

export const hunk = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});

export const gap = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space6,
  boxSizing: 'border-box',
  width: '100%',
  minHeight: vars.sizeControlXs,
  padding: `0 ${vars.space8}`,
  border: 0,
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'transparent',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'left',
  cursor: 'default',
  selectors: {
    '&[data-hovered]': { background: vars.sheetHover, color: vars.ink2 },
    '&[data-focus-visible]': { outline: focusRing },
  },
});

export const hunkhead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  minHeight: vars.sizeControlSm,
});

export const why = style({
  display: 'flex',
  flex: 1,
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: 0,
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const whystep = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  alignSelf: 'center',
  color: vars.ink3,
});

export const whysaid = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const where = style({
  flex: 'none',
  color: vars.ink3,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'nowrap',
});

/* Descartar un bloque aparece al pasar por él o al llegar con el teclado. */
export const hunkdiscard = style({
  flex: 'none',
  opacity: 0,
  transition: `opacity ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${hunk}:hover &, ${hunk}:focus-within &`]: { opacity: 1 },
  },
  '@media': { [reducedMotion]: { transition: 'none' } },
});

export const rows = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  overflow: 'hidden',
  borderRadius: vars.radiusControl,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const row = style({
  display: 'grid',
  gridTemplateColumns: `calc(${num} * 2) ${vars.space16} minmax(0, 1fr)`,
  minWidth: 0,
  selectors: {
    '&[data-split]': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' },
  },
});

export const side = style({
  display: 'grid',
  gridTemplateColumns: `${num} ${vars.space16} minmax(0, 1fr)`,
  minWidth: 0,
});

globalStyle(`${side} + ${side}`, { borderLeft: `${vars.line} solid ${vars.border}` });

export const text = style({
  minWidth: 0,
  paddingRight: vars.space8,
  color: vars.ink,
  font: 'inherit',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

/* La línea apenas teñida; lo borrado, atenuado y sin sintaxis. */
globalStyle(`${row}[data-kind="add"], ${side}[data-kind="add"]`, { background: vars.diffAddLine });
globalStyle(`${row}[data-kind="del"], ${side}[data-kind="del"]`, { background: vars.diffDelLine });
globalStyle(`${row}[data-kind="del"] ${text}, ${side}[data-kind="del"] ${text}`, { color: vars.ink2 });
globalStyle(`${row}[data-selected], ${row}[data-selected] ${side}`, { background: vars.selection });
globalStyle(`${row}[data-gap]`, { color: vars.ink2 });

/* El margen de números: donde se eligen líneas para comentarlas. */
export const gutter = style({
  display: 'grid',
  gridAutoColumns: num,
  gridAutoFlow: 'column',
  boxSizing: 'border-box',
  margin: 0,
  padding: `0 ${vars.space8} 0 0`,
  border: 0,
  outline: 'none',
  background: 'transparent',
  color: vars.ink3,
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  userSelect: 'none',
  cursor: 'default',
});

globalStyle(`${gutter} > span`, { paddingRight: vars.space8 });
globalStyle(`button${gutter}[data-hovered]`, { background: vars.sheetHover, color: vars.ink });
globalStyle(`button${gutter}[data-focus-visible]`, { outline: focusRing, outlineOffset: insetRing });
globalStyle(`${row}[data-selected] ${gutter}`, { color: vars.tint });

/* El signo lleva el canto: color fuerte en lo pequeño. */
export const sign = style({
  position: 'relative',
  color: vars.ink3,
  textAlign: 'center',
  userSelect: 'none',
});

globalStyle(`${row}[data-kind="add"] ${sign}, ${side}[data-kind="add"] ${sign}`, { color: vars.diffAdd });
globalStyle(`${row}[data-kind="del"] ${sign}, ${side}[data-kind="del"] ${sign}`, { color: vars.diffDel });
globalStyle(
  [
    `${row}[data-kind="add"] ${sign}::before`,
    `${row}[data-kind="del"] ${sign}::before`,
    `${side}[data-kind="add"] ${sign}::before`,
    `${side}[data-kind="del"] ${sign}::before`,
  ].join(', '),
  {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: edge,
    background: vars.diffAddEdge,
    content: '""',
  },
);
globalStyle(`${row}[data-kind="del"] ${sign}::before, ${side}[data-kind="del"] ${sign}::before`, {
  background: vars.diffDelEdge,
});

/* Archivo entero nuevo o borrado: se lee como código, sin lavado; el canto corrido dice qué es. */
globalStyle(`${filebody}[data-whole] ${row}`, { background: 'transparent' });
globalStyle(`${filebody}[data-whole="deleted"] ${text}`, { color: vars.ink2 });

/* La palabra que cambió: más del mismo tono, marcada de una vez. */
export const word = style({
  borderRadius: vars.radiusMark,
  background: vars.diffAddWord,
  color: 'inherit',
  selectors: {
    '&[data-kind="del"]': { background: vars.diffDelWord },
  },
});

globalStyle(`${text} [data-syntax="keyword"]`, { color: vars.syntaxKeyword });
globalStyle(`${text} [data-syntax="string"]`, { color: vars.syntaxString });
globalStyle(`${text} [data-syntax="number"]`, { color: vars.syntaxNumber });
globalStyle(`${text} [data-syntax="function"]`, { color: vars.syntaxFunction });
globalStyle(`${text} [data-syntax="type"]`, { color: vars.syntaxType });
globalStyle(`${text} [data-syntax="comment"]`, { color: vars.syntaxComment });

/* ---------- Comentarios: lo que le pides a la sesión, junto a la línea ---------- */

/** Caja de comentario: la misma para el comentario hecho y para el que se escribe. */
const commentBox: StyleRule = {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space6,
  margin: `${vars.space6} ${vars.space8} ${vars.space8} calc(${num} * 2 + ${vars.space16})`,
  padding: vars.insetRow,
  borderRadius: vars.radiusGroup,
  background: vars.surface,
  boxShadow: vars.shadowRaised,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  whiteSpace: 'normal',
};

export const comment = style(commentBox);

export const composer = style(commentBox);

export const commenthead = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
});

export const commentwho = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/* La acción no estira la cabecera: se come su propio aire hacia fuera. */
export const commentremove = style({
  margin: `calc(${vars.space4} * -1) calc(${vars.space6} * -1) calc(${vars.space4} * -1) 0`,
});

export const commenttext = style({ margin: 0, color: vars.ink });

export const composerbar = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: vars.gapInline,
});

export const hint = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
  marginRight: 'auto',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/* ---------- Franja de decisión ---------- */

export const dock = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapGroup,
  padding: `${vars.insetRow} ${vars.insetPanel}`,
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const proof = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapRelated,
  minWidth: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const check = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-state="failed"]': { color: vars.danger },
  },
});

export const integration = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-tone="error"]': { color: vars.danger },
  },
});

export const verdict = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  marginLeft: 'auto',
});

export const note = style({
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: {
    // La nota recibe el foco para leerse, no para operarla: sin anillo.
    '&:focus': { outline: 'none' },
  },
});

export const warn = style({
  color: vars.sysYellowText,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});
