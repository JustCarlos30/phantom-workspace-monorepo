/**
 * Hoja «Contexto». Opaca, como la de revisión: es una lista entera que se lee, no algo que flota. A la
 * izquierda los proyectos; a la derecha lo que sabe el elegido. El color solo en puntos y en la palabra de
 * estado.
 */
import { globalStyle, style } from '@vanilla-extract/css';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/* ---------- Velo y hoja ---------- */

export const overlay = style({
  position: 'fixed',
  inset: 0,
  display: 'flex',
  justifyContent: 'center',
  boxSizing: 'border-box',
  padding: vars.insetWindow,
  background: vars.bgScrim,
  zIndex: vars.zScrim,
  selectors: {
    '&[data-entering]': { animation: `${veilIn} ${vars.durationFloat} ${vars.easeOut}` },
  },
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      selectors: { '&[data-entering]': { animation: 'none' } },
    },
  },
});

export const sheet = style({
  display: 'flex',
  flex: 1,
  maxWidth: `calc(${vars.widthSidebar} + 2 * ${vars.widthDialog})`,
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
  gridTemplateColumns: `${vars.widthSidebar} minmax(0, 1fr)`,
  minWidth: 0,
  outline: 'none',
});

/* ---------- Proyectos ---------- */

export const nav = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minHeight: 0,
  padding: vars.insetSidebar,
  overflowY: 'auto',
  borderRight: `${vars.line} solid ${vars.border}`,
  scrollbarWidth: 'none',
});

export const navtitle = style({
  margin: 0,
  padding: `${vars.space4} ${vars.insetRow}`,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

export const project = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

export const ellipsis = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- Principal ---------- */

export const main = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
});

export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.space8}`,
});

export const titleline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  minHeight: vars.sizeControlSm,
});

export const title = style({
  flex: 1,
  minWidth: 0,
  margin: 0,
  overflow: 'hidden',
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const close = style({ flex: 'none' });

export const summary = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const tabs = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  minHeight: 0,
});

export const tablist = style({ padding: `0 ${vars.insetPanel}` });

export const panel = style({
  flex: 1,
  minHeight: 0,
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.insetPanel}`,
  overflowY: 'auto',
});

export const stack = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapSection,
  maxWidth: `calc(2 * ${vars.widthDialog})`,
});

/* ---------- Bloques ---------- */

export const block = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
});

export const blocktitle = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.gapInline,
  margin: 0,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const hint = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.space4,
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Cifra y meta comparten la letra pequeña tabular. */
const micro = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  fontVariantNumeric: 'tabular-nums',
});

export const count = style([micro]);
export const meta = style([micro]);

export const mono = style({
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
  overflowWrap: 'anywhere',
});

export const muted = style({ color: vars.ink2 });

export const flag = style({ color: vars.alertWarningInk });

export const state = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
});

/* ---------- Filtros por tipo ---------- */

export const filters = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.space4,
});

globalStyle(`${filters} ${count}`, { marginInlineStart: vars.space4 });

/* ---------- Tarjetas: propuestas y documentos ---------- */

export const cards = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const card = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space6,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
});

export const cardhead = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapInline,
});

globalStyle(`${cardhead} > ${meta}`, { marginInlineStart: 'auto' });

export const kind = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const cardtitle = style({
  margin: 0,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const support = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const cardactions = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: vars.gapInline,
});

globalStyle(`${cardactions} > ${meta}`, { marginInlineEnd: 'auto' });

export const tag = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/* ---------- Ficha de una memoria ---------- */

export const rowmeta = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  // El meta de Disclosure va en ink-3, que no llega a 4,5:1 sobre el relleno de hover.
  color: vars.ink2,
});

export const facts = style({
  display: 'grid',
  gridTemplateColumns: 'max-content minmax(0, 1fr)',
  gap: `${vars.space4} ${vars.gapGroup}`,
  margin: 0,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${facts} dt`, { color: vars.ink2 });

globalStyle(`${facts} dd`, { margin: 0, minWidth: 0 });

/** Listas sin viñetas, en columna. */
const list = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const plain = style([list]);
export const history = style([list]);

/* ---------- Skills ---------- */

export const table = style({
  display: 'flex',
  flexDirection: 'column',
  margin: 0,
  padding: 0,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  listStyle: 'none',
});

export const skill = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: `${vars.space2} ${vars.gapGroup}`,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
});

globalStyle(`${skill} + ${skill}`, { borderTop: `${vars.line} solid ${vars.border}` });

export const skillname = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: 0,
});

export const skillmeta = style({
  display: 'flex',
  gridRow: 'span 2',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: vars.space2,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${skill} > ${support}`, { gridColumn: 1 });

export const actions = style({
  display: 'flex',
  flexWrap: 'wrap',
  gridColumn: '1 / -1',
  gap: vars.space4,
  margin: 0,
});

export const action = style({
  padding: `0 ${vars.space4}`,
  borderRadius: vars.radiusMark,
  background: vars.fill,
  color: vars.ink2,
  font: vars.typeMicro,
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
});

export const conflict = style({
  display: 'inline-flex',
  gridColumn: '1 / -1',
  alignItems: 'center',
  gap: vars.space6,
  margin: 0,
  color: vars.alertWarningInk,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/** El texto de una memoria: se lee entero, con sus saltos. */
export const body = style({
  margin: `0 0 ${vars.gapRelated}`,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

/** Corregir o retirar una memoria: el formulario se abre dentro de su entrada. */
export const editor = style({
  display: 'grid',
  gap: vars.gapRelated,
  marginBlockStart: vars.gapGroup,
});

/** El aviso de una parte que no se pudo leer, sobre su pestaña. */
export const problem = style({
  marginBlockEnd: vars.gapSection,
  maxWidth: `calc(2 * ${vars.widthDialog})`,
});
