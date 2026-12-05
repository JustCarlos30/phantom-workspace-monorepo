/**
 * Ficha de tarea. Un documento para leer: una columna, opaca, sin vidrio salvo el velo. El color solo en
 * marcas pequeñas (punto, icono, palabra); las barras de presupuesto van en tinta y solo se tiñen si pasan
 * del tope. Las mismas clases pintan la hoja y el .html exportado (`collectCss` recoge las reglas que
 * nombran estas clases, con su nombre generado por vanilla-extract).
 */
import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

const reduced = '(prefers-reduced-motion: reduce)';
const narrow = '(width <= 40rem)';

/* ---------- Hoja ---------- */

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
    '&[data-exiting]': { animation: `${veilIn} ${vars.durationExit} ease-in reverse` },
  },
  '@media': {
    [reduced]: {
      selectors: {
        '&[data-entering]': { animation: 'none' },
        '&[data-exiting]': { animation: 'none' },
      },
    },
  },
});

const sheetIn = keyframes({
  from: { opacity: 0, transform: `translateY(${vars.floatOffset}) scale(${vars.scaleIn})` },
});

export const sheet = style({
  display: 'flex',
  flex: 1,
  maxInlineSize: `calc(${vars.measure} * 2.6)`,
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
  selectors: {
    '&[data-entering]': { animation: `${sheetIn} ${vars.durationFloat} ${vars.easeOut}` },
  },
  '@media': {
    [reduced]: { selectors: { '&[data-entering]': { animation: 'none' } } },
  },
});

export const dialog = style({
  display: 'grid',
  flex: 1,
  gridTemplateRows: 'auto minmax(0, 1fr)',
  minWidth: 0,
  outline: 'none',
});

export const bar = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  padding: `${vars.insetRow} ${vars.insetRow} ${vars.insetRow} ${vars.insetPanel}`,
  borderBottom: `${vars.line} solid ${vars.border}`,
});

export const bartitle = style({
  flex: 1,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const tools = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const scroll = style({
  overflow: 'auto',
  padding: `${vars.space32} ${vars.insetPanel} ${vars.space48}`,
  overscrollBehavior: 'contain',
});

/* ---------- Documento ---------- */

export const doc = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapSection,
  maxInlineSize: `calc(${vars.measure} * 2.4)`,
  margin: '0 auto',
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
});

globalStyle(`${doc} p, ${doc} dl, ${doc} dd, ${doc} ol, ${doc} ul`, { margin: 0 });
globalStyle(`${doc} ol, ${doc} ul`, { padding: 0, listStyle: 'none' });

export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
});

export const eyebrow = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

const monoFace = { fontFamily: vars.fontMono, letterSpacing: vars.trackingCode } as const;

export const mono = style(monoFace);

export const h1 = style({
  margin: 0,
  font: vars.typeDisplay,
  letterSpacing: vars.trackingDisplay,
  textWrap: 'balance',
});

export const h2 = style({
  margin: 0,
  font: vars.typeTitle,
  letterSpacing: vars.trackingTitle,
  textWrap: 'balance',
});

const headline = { margin: 0, font: vars.typeHeadline, letterSpacing: vars.trackingHeadline } as const;

export const h3 = style(headline);

export const stateline = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapRelated,
});

export const reason = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const facts2 = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: `${vars.gapRelated} ${vars.space32}`,
  paddingTop: vars.space8,
});

globalStyle(`${facts2} > div`, {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space2,
});

export const label = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

const supportInk = { color: vars.ink2, font: vars.typeSupport, letterSpacing: vars.trackingSupport } as const;

export const muted = style(supportInk);
export const facts = style(supportInk);

export const section = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  paddingTop: vars.space20,
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const why = style({
  maxInlineSize: '70ch',
  textWrap: 'pretty',
});

export const goal = style({
  maxInlineSize: '70ch',
  padding: `${vars.space8} 0 0`,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
});

/* ---------- Plegables nativos (funcionan en el .html sin scripts) ---------- */

/** Solo da nombre al `<details>`: el estilo va en su `<summary>`. */
export const more = style({});

export const moresummary = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  inlineSize: 'fit-content',
  maxInlineSize: '100%',
  padding: `${vars.space2} ${vars.space4}`,
  marginInlineStart: `calc(${vars.space4} * -1)`,
  borderRadius: vars.radiusControl,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: {
    '&:hover': { background: vars.sheetHover },
    '&:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

export const chevron = style({
  flex: 'none',
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
  '@media': { [reduced]: { transition: 'none' } },
});

globalStyle(`details[open] > summary > ${chevron}`, { transform: 'rotate(90deg)' });

/* ---------- Bloqueo ---------- */

export const blocker = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: vars.insetPanel,
  borderRadius: vars.radiusPanel,
  background: vars.well,
  boxShadow: vars.wellShadow,
});

// El título del documento en la hoja es h2 y sus secciones h3: mismo aspecto que h1/h2 del .html.
globalStyle(`${section} > ${h2}, ${blocker} > ${h2}`, headline);

export const cause = style({ color: vars.ink });

export const before = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.gapInline,
  maxInlineSize: '70ch',
});

export const warnicon = style({
  flex: 'none',
  alignSelf: 'center',
  color: vars.attention,
});

export const steps = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  counterReset: 'step',
});

export const step = style({
  display: 'grid',
  gridTemplateColumns: `${vars.space24} minmax(0, 1fr)`,
  gap: `${vars.space4} ${vars.space4}`,
  counterIncrement: 'step',
  selectors: {
    '&::before': {
      content: 'counter(step)',
      gridRow: 'span 2',
      color: vars.ink2,
      font: vars.typeSupport,
      fontVariantNumeric: 'tabular-nums',
    },
  },
});

export const commandline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

// En el original `.code` heredaba la familia mono, pero su `font` posterior la reescribe: queda la de
// `--ph-type-code` y solo sobrevive el tracking.
export const code = style({
  letterSpacing: vars.trackingCode,
  overflow: 'auto',
  padding: `${vars.space4} ${vars.space8}`,
  borderRadius: vars.radiusControl,
  background: vars.surface,
  font: vars.typeCode,
  whiteSpace: 'nowrap',
});

/* ---------- Presupuesto ---------- */

export const meters = style({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fit, minmax(calc(${vars.measureNarrow} * 0.8), 1fr))`,
  gap: `${vars.space16} ${vars.space32}`,
});

export const meter = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});

export const metervalue = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});

export const gauge = style({
  display: 'block',
  blockSize: vars.space4,
  overflow: 'hidden',
  borderRadius: vars.radiusPill,
  background: vars.track,
});

export const gaugefill = style({
  display: 'block',
  blockSize: '100%',
  borderRadius: vars.radiusPill,
  background: vars.ink2,
  selectors: {
    '&[data-over]': { background: vars.sysRed },
  },
});

export const metertext = style({ fontVariantNumeric: 'tabular-nums' });

export const percent = style({ color: vars.ink2 });

/* ---------- Checks ---------- */

export const tablewrap = style({ overflowX: 'auto' });

export const table = style({
  inlineSize: '100%',
  borderCollapse: 'collapse',
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Oculto a la vista, no al lector de pantalla (la caja de una línea mide `--ph-line`). */
export const caption = style({
  position: 'absolute',
  inlineSize: vars.line,
  blockSize: vars.line,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

globalStyle(`${table} th, ${table} td`, {
  padding: `${vars.space8} ${vars.space16} ${vars.space8} 0`,
  borderBottom: `${vars.line} solid ${vars.border}`,
  textAlign: 'start',
  verticalAlign: 'top',
});

globalStyle(`${table} thead th`, {
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

globalStyle(`${table} tbody th`, { fontWeight: 'inherit' });

export const num = style({
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});

export const checkname = style({
  display: 'block',
  color: vars.ink,
});

// Como `.code`: el `font` de micro reescribe la familia mono que heredaba; queda el tracking de código.
export const command = style({
  letterSpacing: vars.trackingCode,
  display: 'block',
  color: vars.ink2,
  font: vars.typeMicro,
  overflowWrap: 'anywhere',
});

export const checkstate = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  whiteSpace: 'nowrap',
});

globalStyle(`${checkstate}[data-state="passed"] > svg`, { color: vars.ink2 });
globalStyle(`${checkstate}[data-state="failed"] > svg`, { color: vars.sysRed });
globalStyle(`${checkstate}[data-state="pending"] > svg`, { color: vars.ink2 });

export const detail = style({
  display: 'block',
  color: vars.ink2,
});

export const base = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  selectors: {
    '&[data-base="failed"]': { color: vars.sysYellowText },
    '&[data-base="unknown"]': { color: vars.ink2 },
  },
});

/* ---------- Fases ---------- */

export const timeline = style({
  display: 'flex',
  flexDirection: 'column',
});

export const phase = style({
  display: 'grid',
  gridTemplateColumns: `${vars.measureMeta} minmax(0, 1fr) auto`,
  gap: `0 ${vars.space12}`,
  padding: `${vars.space8} 0`,
  borderBottom: `${vars.line} solid ${vars.border}`,
  '@media': { [narrow]: { gridTemplateColumns: 'minmax(0, 1fr) auto' } },
});

const phaseMeta = { color: vars.ink2, font: vars.typeSupport, fontVariantNumeric: 'tabular-nums' } as const;

export const phasetime = style({
  ...phaseMeta,
  '@media': { [narrow]: { gridColumn: '1 / -1' } },
});

export const phasedur = style(phaseMeta);

export const phasetitle = style({
  selectors: {
    [`${phase}[data-status="failed"] &`]: { color: vars.danger },
  },
});

export const children = style({
  display: 'flex',
  flexDirection: 'column',
  gridColumn: '2 / -1',
  gap: vars.space4,
  paddingTop: vars.space8,
});

export const child = style({
  borderRadius: vars.radiusGroup,
  background: vars.well,
  selectors: {
    '&[open]': { boxShadow: vars.wellShadow },
  },
});

globalStyle(`${more} > summary, ${child} > summary`, {
  listStyle: 'none',
  cursor: 'default',
});

globalStyle(`${more} > summary::-webkit-details-marker, ${child} > summary::-webkit-details-marker`, {
  display: 'none',
});

export const childhead = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space4} ${vars.gapRelated}`,
  padding: `${vars.space8} ${vars.space12}`,
  borderRadius: vars.radiusGroup,
  selectors: {
    '&:hover': { background: vars.sheetHover },
    '&:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

export const childkey = style(monoFace);

export const childmeta = style({
  marginInlineStart: 'auto',
  color: vars.ink2,
  font: vars.typeSupport,
  fontVariantNumeric: 'tabular-nums',
});

export const childbody = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: `0 ${vars.space12} ${vars.space12} ${vars.space32}`,
  '@media': { [narrow]: { paddingInlineStart: vars.space12 } },
});

/* ---------- Juez ---------- */

export const verdicts = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space2,
});

export const verdicttext = style({
  overflow: 'hidden',
  color: vars.ink2,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- Cambios y alcance ---------- */

export const changeshead = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
});

export const changegroup = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});

export const files = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space2,
  paddingTop: vars.space4,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const file = style({
  display: 'flex',
  alignItems: 'baseline',
  minWidth: 0,
});

export const filedir = style({
  overflow: 'hidden',
  color: vars.ink2,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const filename = style({
  flex: 'none',
  selectors: {
    [`${file}[data-untouched] &`]: { color: vars.ink2 },
  },
});

export const filenote = style({
  marginInlineStart: vars.space8,
  color: vars.ink2,
  font: vars.typeMicro,
});

/* ---------- Hallazgos ---------- */

export const findings = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
});

export const finding = style({
  display: 'grid',
  gridTemplateColumns: `${vars.measureMeta} minmax(0, 1fr)`,
  gap: vars.space12,
  maxInlineSize: '80ch',
  textWrap: 'pretty',
  '@media': { [narrow]: { gridTemplateColumns: 'minmax(0, 1fr) auto' } },
});

export const kind = style({
  justifySelf: 'start',
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  selectors: {
    '&[data-kind="rule"]': { color: vars.ink },
  },
});

// El orden importa: la familia mono va después del `font` de micro para ganarle.
export const source = style({
  color: vars.ink2,
  font: vars.typeMicro,
  fontFamily: vars.fontMono,
});
