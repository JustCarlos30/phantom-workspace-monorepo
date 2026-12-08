/**
 * Hoja «Historial». A la izquierda, los commits con su grafo; a la derecha, el commit elegido y sus
 * archivos, cuyo diff va en el plano hundido como en la revisión. El grafo es neutro: solo la línea de la
 * rama del proyecto lleva su color. El armazón es el común de las hojas (`internal/sheet.css`).
 */
import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/** Carriles del grafo en la lista: lo fija la hoja según lo leído. */
export const lanes = createVar();
/** Carril de un commit: coloca su punto. */
export const lane = createVar();

const laneWidth = vars.space12;
const focusRing = `${vars.focusRingWidth} solid ${vars.focusRing}`;
const insetRing = `calc(${vars.focusRingWidth} * -1)`;

export const dialog = style({
  display: 'grid',
  flex: 1,
  gridTemplateColumns: `minmax(${vars.widthNav}, 2fr) minmax(0, 3fr)`,
  minWidth: 0,
  outline: 'none',
});

/* ---------- Lista de commits ---------- */

export const side = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
  borderRight: `${vars.line} solid ${vars.border}`,
});

export const sidehead = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: `${vars.insetGroup} ${vars.insetGroup} ${vars.space8}`,
});

export const filter = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

export const branch = style({ flex: 1, minWidth: 0 });

export const list = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  minHeight: 0,
  padding: `0 ${vars.insetMenu} ${vars.insetMenu}`,
  overflowY: 'auto',
  outline: 'none',
  scrollbarWidth: 'thin',
});

export const row = style({
  display: 'grid',
  flex: 'none',
  gridTemplateColumns: `calc(${lanes} * ${laneWidth}) minmax(0, 1fr) auto`,
  alignItems: 'center',
  gap: vars.gapInline,
  height: vars.sizeRowComfortable,
  padding: `0 ${vars.insetRow} 0 ${vars.space4}`,
  borderRadius: vars.radiusControl,
  outline: 'none',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  cursor: 'default',
  selectors: {
    '&[data-hovered]': { background: vars.sheetHover },
    '&[data-selected]': { background: vars.selection },
    '&[data-focus-visible]': { outline: focusRing, outlineOffset: insetRing },
  },
});

/* El grafo de una fila: líneas estiradas a su alto, y el punto del commit encima. */
export const graph = style({
  position: 'relative',
  alignSelf: 'stretch',
  minWidth: 0,
  overflow: 'hidden',
});

export const wires = style({
  display: 'block',
  width: '100%',
  height: '100%',
  fill: 'none',
  stroke: vars.borderStrong,
  strokeWidth: vars.canvasEdgeWidth,
});

export const mainwire = style({ stroke: vars.tint });

export const dot = style({
  position: 'absolute',
  top: '50%',
  left: `calc((${lane} + 0.5) * ${laneWidth})`,
  boxSizing: 'border-box',
  width: vars.sizeDot,
  height: vars.sizeDot,
  border: `${vars.canvasEdgeWidth} solid ${vars.ink2}`,
  borderRadius: vars.radiusPill,
  background: vars.ink2,
  transform: 'translate(-50%, -50%)',
  selectors: {
    '&[data-main]': { borderColor: vars.tint, background: vars.tint },
    /* Una mezcla es un punto hueco: une, no aporta cambios propios. */
    '&[data-merge]': { background: vars.surface },
  },
});

export const what = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space6,
  minWidth: 0,
});

export const subject = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const refs = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  maxWidth: '50%',
  overflow: 'hidden',
});

/** Una ref: etiqueta neutra con su icono. La del proyecto, en su color; nunca un fondo de estado. */
export const ref = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space2,
  maxWidth: vars.measureBranch,
  padding: `0 ${vars.space4}`,
  borderRadius: vars.radiusMark,
  background: vars.fill,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  whiteSpace: 'nowrap',
  selectors: {
    '&[data-current]': { color: vars.tint },
  },
});

export const reftext = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

export const when = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});

export const more = style({
  display: 'flex',
  flex: 'none',
  justifyContent: 'center',
  padding: vars.insetRow,
});

export const pad = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: vars.insetGroup,
});

/* ---------- Commit elegido ---------- */

export const detail = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
});

export const empty = style({
  display: 'grid',
  flex: 1,
  placeItems: 'center',
  padding: vars.insetPanel,
});

export const message = style({
  maxHeight: vars.measureNarrow,
  margin: 0,
  overflow: 'auto',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

export const facts = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space4} ${vars.gapGroup}`,
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const fact = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
  minWidth: 0,
});

export const oid = style({
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const counts = style({
  display: 'inline-flex',
  gap: vars.space6,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  fontVariantNumeric: 'tabular-nums',
});

export const add = style({ color: vars.diffAdd });
export const del = style({ color: vars.diffDel });

/* Los archivos: plano hundido, como el código de la revisión. */
export const code = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapGroup,
  minWidth: 0,
  minHeight: 0,
  padding: `0 ${vars.insetPanel} ${vars.insetPanel}`,
  overflow: 'auto',
  background: vars.well,
  boxShadow: vars.wellShadow,
});

export const filenote = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space6,
  margin: 0,
  padding: `${vars.space6} 0`,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: {
    '&[data-tone="error"]': { color: vars.alertDangerInk },
  },
});
