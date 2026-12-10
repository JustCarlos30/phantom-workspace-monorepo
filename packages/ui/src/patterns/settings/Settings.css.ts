/**
 * Ajustes. La ventana es contenido, no vidrio: opaca sobre el velo, como la hoja de revisión. Dos columnas:
 * las secciones a la izquierda y la elegida a la derecha, con el borrador fijo abajo. Las filas van en cajas
 * elevadas sobre el plano de la ventana, como los formularios agrupados de macOS e iOS.
 */
import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

const reduced = '(prefers-reduced-motion: reduce)';

/* ---------- Velo y ventana ---------- */

/** Sin movimiento: entrar y salir son instantáneos. */
const instant = {
  '@media': {
    [reduced]: { selectors: { '&[data-entering], &[data-exiting]': { animationDuration: '0s' } } },
  },
} as const;

export const overlay = style({
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  padding: vars.insetWindow,
  background: vars.bgScrim,
  zIndex: vars.zScrim,
  selectors: {
    '&[data-entering]': { animation: `${veilIn} ${vars.durationFloat} ${vars.easeOut}` },
    '&[data-exiting]': { animation: `${veilIn} ${vars.durationExit} ${vars.easeInOut} reverse forwards` },
  },
  ...instant,
});

const windowIn = keyframes({
  from: { opacity: 0, transform: `scale(${vars.scaleIn})` },
});

/** Sin token de ancho propio: el más cercano es una barra lateral más dos diálogos (ver Settings.mdx). */
export const window = style({
  display: 'flex',
  width: `min(100%, calc(${vars.widthSidebar} + ${vars.widthDialog} * 1.5))`,
  height: `min(100%, calc(${vars.widthDialog} * 1.4))`,
  outline: 'none',
  zIndex: vars.zModal,
  selectors: {
    '&[data-entering]': { animation: `${windowIn} ${vars.durationFloat} ${vars.easeSpring}` },
    '&[data-exiting]': { animation: `${windowIn} ${vars.durationExit} ${vars.easeInOut} reverse forwards` },
  },
  ...instant,
});

export const dialog = style({
  display: 'flex',
  flex: 1,
  minWidth: 0,
  outline: 'none',
});

/* ---------- Raíz: barra y sección ---------- */

export const root = style({
  display: 'grid',
  flex: 1,
  gridTemplateColumns: `${vars.widthMenu} minmax(0, 1fr)`,
  minWidth: 0,
  minHeight: 0,
  overflow: 'hidden',
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusWindow,
  background: vars.canvas,
  boxShadow: vars.shadowFloat,
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  selectors: {
    // El tamaño del texto se prueba aquí mismo; en la app escala la raíz del documento.
    '&[data-text="small"]': { zoom: 0.92 },
    '&[data-text="large"]': { zoom: 1.08 },
  },
});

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

/** Dos bloques: lo de cada día y lo de una vez, separados por aire, sin rótulo. */
export const sections = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapGroup,
});

export const empty = style({
  margin: 0,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink2,
  font: vars.typeSupport,
});

export const main = style({
  display: 'grid',
  gridTemplateRows: 'auto minmax(0, 1fr) auto',
  minWidth: 0,
  minHeight: 0,
});

export const header = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.gapRelated,
  padding: `${vars.insetPanel} ${vars.insetWindow} ${vars.insetGroup}`,
});

export const headerText = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const title = style({
  margin: 0,
  font: vars.typeTitle,
  letterSpacing: vars.trackingTitle,
  textWrap: 'balance',
});

export const summary = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const body = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapSection,
  minHeight: 0,
  padding: `0 ${vars.insetWindow} ${vars.insetWindow}`,
  overflowY: 'auto',
  outline: 'none',
  scrollbarWidth: 'thin',
  scrollbarColor: `${vars.borderStrong} transparent`,
});

/** El borrador: fijo abajo y callado mientras no haya cambios. */
export const footer = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  padding: `${vars.insetRow} ${vars.insetWindow}`,
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const draftState = style({
  flex: 1,
  minWidth: 0,
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: {
    [`${footer}[data-dirty] &`]: { color: vars.ink },
    // Un fallo al guardar se lee como el texto principal, no como nota.
    '&[data-tone="danger"]': { color: vars.ink },
  },
});

/* ---------- Grupo y fila ---------- */

export const group = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
});

export const groupHeader = style({
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars.gapRelated,
  padding: `0 ${vars.insetRow}`,
});

export const groupText = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const groupTitle = style({
  margin: 0,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingTitle,
});

const supportText = style({
  maxWidth: '68ch',
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const groupDescription = supportText;

export const footnote = style([
  supportText,
  {
    padding: `0 ${vars.insetRow}`,
    color: vars.ink2,
  },
]);

export const box = style({
  display: 'flex',
  flexDirection: 'column',
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.surface,
});

export const setting = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  minHeight: vars.sizeRowComfortable,
  padding: `${vars.gapRelated} ${vars.insetGroup}`,
  selectors: {
    '&[data-stacked]': { flexWrap: 'wrap' },
  },
});

export const device = style({
  padding: `${vars.gapInline} ${vars.insetMenu}`,
});

globalStyle(
  `${setting} + ${setting}, ${setting} + ${device}, ${device} + ${setting}, ${device} + ${device}`,
  { borderTop: `${vars.line} solid ${vars.border}` },
);

export const settingIcon = style({
  flex: 'none',
  color: vars.ink2,
});

export const settingText = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const settingLabel = style({
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  selectors: {
    [`${setting}[data-disabled] &`]: { color: vars.ink2 },
  },
});

export const settingDescription = style({
  maxWidth: '60ch',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const settingControl = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: vars.gapInline,
  maxWidth: '60%',
  selectors: {
    [`${setting}[data-stacked] &`]: { flexBasis: '100%', justifyContent: 'stretch' },
  },
});

export const meta = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});

export const mono = style({
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
});

// Como en el original, el `font` abreviado de `code` vuelve a fijar la familia que da `mono`.
export const code = style([
  mono,
  {
    overflow: 'hidden',
    color: vars.ink2,
    font: vars.typeCode,
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
]);

export const path = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapStack,
  minWidth: 0,
});

export const arrow = style({
  color: vars.ink2,
});

/* Anchos de control: sin tokens propios, se toman de la escala de ancho más cercana. */
export const select = style({
  width: vars.widthTooltip,
  minWidth: 0,
});

export const selectShort = style({ width: vars.measureBranch });

export const field = style({ width: vars.widthMenu });

export const fieldShort = style({ width: vars.measureBranch });

export const usage = style({ width: vars.measureMeta });

export const slider = style({ width: '100%' });

export const stack = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  width: '100%',
});

export const inline = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapInline,
  width: '100%',
});

export const chips = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.gapInline,
});

/* ---------- Atajos ---------- */

export const keys = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const then = style({
  color: vars.ink2,
  font: vars.typeMicro,
});

export const recorder = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.gapInline,
});

/* ---------- Apariencia ---------- */

export const themes = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: vars.gapRelated,
  padding: vars.insetGroup,
});

export const themeOption = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  outline: 'none',
  cursor: 'pointer',
});

export const thumbs = style({
  display: 'flex',
  overflow: 'hidden',
  aspectRatio: '16 / 10',
  borderRadius: vars.radiusControl,
  boxShadow: `0 0 0 ${vars.line} ${vars.border}`,
  transition: `box-shadow ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${themeOption}[data-hovered] &`]: { boxShadow: `0 0 0 ${vars.line} ${vars.borderStrong}` },
    [`${themeOption}[data-selected] &`]: { boxShadow: `0 0 0 ${vars.focusRingWidth} ${vars.tint}` },
    [`${themeOption}[data-focus-visible] &`]: { boxShadow: `0 0 0 ${vars.focusRingWidth} ${vars.focusRing}` },
  },
});

export const themeLabel = style({
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  textAlign: 'center',
  selectors: {
    [`${themeOption}[data-selected] &`]: { color: vars.tint },
  },
});

/** La miniatura toma los tokens de su tema (data-theme en ella misma): lienzo, barra, nodo y dock. */
export const thumb = style({
  position: 'relative',
  flex: 1,
  background: vars.canvas,
});

export const thumbBar = style({
  position: 'absolute',
  inset: '8% 10% auto',
  height: '10%',
  borderRadius: vars.radiusMark,
  background: vars.bgElevated,
});

export const thumbNode = style({
  position: 'absolute',
  inset: '26% 22% 28%',
  display: 'grid',
  alignContent: 'space-evenly',
  justifyItems: 'start',
  paddingInline: vars.gapStack,
  borderRadius: vars.radiusMark,
  background: vars.surface,
  boxShadow: vars.shadowRaised,
});

export const thumbLine = style({
  width: '80%',
  height: vars.gapStack,
  borderRadius: vars.radiusPill,
  background: vars.fillPress,
  selectors: {
    '&[data-short]': { width: '60%' },
  },
});

export const thumbDock = style({
  position: 'absolute',
  inset: 'auto 34% 8%',
  height: '10%',
  borderRadius: vars.radiusPill,
  background: vars.action,
});

/** Ocho carpetas, no puntos: el punto es estado; el color del proyecto es identidad. */
export const tones = style({
  display: 'flex',
  gap: vars.gapStack,
});

export const tone = style({
  display: 'grid',
  placeItems: 'center',
  width: vars.sizeControlXs,
  height: vars.sizeControlXs,
  borderRadius: vars.radiusControl,
  outline: 'none',
  cursor: 'pointer',
  transition: `background-color ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    '&[data-hovered]': { background: vars.fillHover },
    '&[data-selected]': { background: vars.selection },
    '&[data-focus-visible]': { boxShadow: `0 0 0 ${vars.focusRingWidth} ${vars.focusRing}` },
  },
});

/* ---------- Teléfono ---------- */

export const pair = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapGroup,
  padding: vars.insetGroup,
});

export const qr = style({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: vars.measureBranch,
  aspectRatio: '1',
  borderRadius: vars.radiusControl,
  background: vars.well,
  boxShadow: vars.wellShadow,
  color: vars.ink3,
});

export const pairText = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapInline,
  minWidth: 0,
});

export const pairCode = style({
  font: vars.typeDisplay,
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
  fontVariantNumeric: 'tabular-nums',
});

export const deviceBody = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: vars.gapRelated,
  padding: `0 ${vars.insetRow} ${vars.insetRow}`,
});

export const capabilities = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
});

globalStyle(`${deviceBody} > :first-child:not(${capabilities})`, { width: '100%' });

/* ---------- Modelos ---------- */

/** Errores y avisos bajo la fila que señalan. El color solo en el icono. */
export const issues = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  margin: 0,
  padding: `0 ${vars.insetGroup} ${vars.gapRelated}`,
  listStyle: 'none',
});

export const issue = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.gapInline,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const issueIcon = style({
  flex: 'none',
  color: vars.attention,
  selectors: {
    [`${issue}[data-level="error"] &`]: { color: vars.danger },
  },
});

/** El buscador de modelos: campo arriba y la lista debajo, al ancho del popover. */
export const picker = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  width: vars.widthPopover,
  maxWidth: '100%',
});
