import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const arriveFrames = keyframes({
  'from': {
    opacity: '0.9',
  },
  'to': {
    opacity: '0',
  },
});

const enterFrames = keyframes({
  'from': {
    opacity: '0',
    transform: `translateY(${vars.space24}) scale(${vars.scaleIn})`,
  },
});

const leaveFrames = keyframes({
  'to': {
    opacity: '0',
    transform: `scale(${vars.scaleOut})`,
  },
});

const breatheFrames = keyframes({
  '50%': {
    opacity: '0.55',
  },
});

/* Nodo de sesión: plano sobre el lienzo (surface y sombra de contacto), como el de tarea. Su caja es la
   misma en las tres bandas; lo que cambia es cuánto cuenta. El texto de mid y far va en unidades del plano
   (src/tokens/canvas.ts) para leerse aunque el lienzo esté lejos. */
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

globalStyle(`${node}[data-detail="mid"]`, {
  vars: { '--text-size': 'var(--ph-canvas-mid-text-size)', '--text-line': 'var(--ph-canvas-mid-text-line-height)', '--mark-size': 'var(--ph-canvas-mid-mark)' },
});

/*
 * Lejos, la tarjeta mide lo que lleva: el hueco del lienzo sigue siendo el de near (los nodos no se mueven
 * al hacer zoom), pero no se pinta una caja de 600 px con tres líneas arriba.
 */
globalStyle(`${node}:not([data-detail="near"])`, {
  height: 'auto',
  maxHeight: '100%',
});

globalStyle(`${node}[data-detail="far"]`, {
  vars: { '--text-size': 'var(--ph-canvas-far-support-size)', '--text-line': 'var(--ph-canvas-far-support-line-height)', '--mark-size': 'var(--ph-canvas-far-mark)' },
});

/* Es el destino de lo que escribes o dices: el canto toma el color del proyecto. */
globalStyle(`${node}[data-selected]`, {
  borderColor: vars.tint,
});

/*
 * Te necesita: un acento arriba en su color y un halo suave, no un contorno entero (con varias, el lienzo se
 * leía como una cuadrícula de rectángulos). Queda un punto más alto que el nodo en reposo. Nunca el fondo.
 */
globalStyle(`${node}[data-needs][data-tone="attention"]`, {
  boxShadow: vars.nodeNeeds,
});

globalStyle(`${node}[data-needs][data-tone="error"]`, {
  boxShadow: vars.nodeFailed,
});

/* Llega algo que te necesita: un solo destello del canto, hacia dentro. */
globalStyle(`${node}[data-needs]::after`, {
  position: 'absolute',
  inset: '0',
  border: `${vars.space4} solid ${vars.attention}`,
  borderRadius: 'inherit',
  content: '""',
  opacity: '0',
  pointerEvents: 'none',
  animation: `${arriveFrames} ${vars.durationPulse} ${vars.easeOut} 1`,
});

globalStyle(`${node}[data-needs][data-tone="error"]::after`, {
  borderColor: vars.danger,
});

/* Nace desde el dock y se recoge más deprisa de lo que entra. Solo transform y opacity. */
globalStyle(`${node}[data-presence="entering"]`, {
  animation: `${enterFrames} ${vars.durationFloat} ${vars.easeSpring} both`,
});

globalStyle(`${node}[data-presence="leaving"]`, {
  pointerEvents: 'none',
  animation: `${leaveFrames} ${vars.durationExit} ${vars.easeOut} both`,
});

/* ---------- Cabecera: NodeHead (canvas/NodeHead.tsx), común a todo el lienzo ---------- */
/* ---------- Palabras comunes ---------- */
export const label = style({
  margin: '0',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textTransform: 'uppercase',
});

export const dim = style({
  flex: 'none',
  margin: '0',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${dim}[data-over]`, {
  color: vars.danger,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

export const mono = style({
  fontFamily: vars.fontMono,
});

export const add = style({
  color: vars.diffAdd,
});

export const del = style({
  color: vars.diffDel,
});

export const spin = style({
  flex: 'none',
});

/* ---------- Plan o ejecución ---------- */
export const progress = style({
  flex: 'none',
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const progresshead = style({
  display: 'flex',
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

globalStyle(`${progresshead}[data-hovered]`, {
  background: vars.fill,
});

globalStyle(`${progresshead}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

export const progressline = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const progressbody = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  padding: `0 ${vars.insetGroup} ${vars.insetRow}`,
});

globalStyle(`${progressbody}[hidden]`, {
  display: 'none',
});

export const ticks = style({
  display: 'inline-flex',
  flex: 'none',
  gap: vars.space4,
});

export const tick = style({
  flex: 'none',
  width: vars.space12,
  height: vars.space4,
  borderRadius: vars.radiusPill,
  background: vars.fillPress,
});

globalStyle(`${tick}[data-status="done"]`, {
  background: vars.ink2,
});

globalStyle(`${tick}[data-status="running"]`, {
  background: vars.working,
});

globalStyle(`${tick}[data-status="blocked"]`, {
  background: vars.danger,
});

globalStyle(`${node}:not([data-detail="near"]) ${ticks}`, {
  gap: vars.space6,
});

globalStyle(`${node}:not([data-detail="near"]) ${tick}`, {
  flex: '1',
  width: 'auto',
  maxWidth: vars.space48,
  height: vars.space6,
});

/* ---------- El hilo ---------- */
export const threadwrap = style({
  position: 'relative',
  display: 'flex',
  flex: '1',
  minHeight: '0',
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const thread = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minHeight: '0',
  padding: vars.insetGroup,
  overflowY: 'auto',
  outline: 'none',
  cursor: 'auto',
  overscrollBehavior: 'contain',
  // Barra fina y transparente en reposo: solo asoma al pasar el puntero.
  scrollbarWidth: 'thin',
  scrollbarColor: 'transparent transparent',
  userSelect: 'text',
  selectors: { '&:hover': { scrollbarColor: `${vars.borderStrong} transparent` } },
});

globalStyle(`${thread}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

export const threadempty = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapRelated,
  minHeight: '0',
  padding: vars.insetPanel,
  borderTop: `${vars.line} solid ${vars.border}`,
  textAlign: 'center',
});

globalStyle(`${threadempty} ${dim}`, {
  maxWidth: vars.measureNarrow,
});

export const welcome = style({
  margin: '0',
  font: vars.typeTitle,
  letterSpacing: vars.trackingTitle,
});

export const tobottom = style({
  position: 'absolute',
  right: vars.insetGroup,
  bottom: vars.insetRow,
});

/* Lo tuyo: un relleno a la derecha. Lo del agente: texto sobre el nodo, sin caja. */
export const mine = style({
  alignSelf: 'flex-end',
  maxWidth: '85%',
  padding: `${vars.space8} ${vars.insetRow}`,
  borderRadius: vars.radiusGroup,
  background: vars.fill,
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
});

export const reply = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  minWidth: '0',
});

export const prose = style({
  margin: '0',
  overflowWrap: 'anywhere',
});

export const code = style({
  padding: `0 ${vars.space4}`,
  borderRadius: vars.radiusMark,
  background: vars.fill,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

/** Markdown del agente en el hilo: el mismo renderizador de las notas, con la forma del hilo. */
export const markdown = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  overflowWrap: 'anywhere',
});

globalStyle(`${markdown} > *`, { margin: '0' });

globalStyle(`${markdown} h4, ${markdown} h5, ${markdown} h6`, {
  marginTop: vars.space4,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

globalStyle(`${markdown} ul, ${markdown} ol`, {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  paddingLeft: vars.space20,
});

globalStyle(`${markdown} ul[data-tasks]`, { paddingLeft: '0', listStyle: 'none' });
globalStyle(`${markdown} li[data-done]`, { color: vars.ink2 });

globalStyle(`${markdown} li > [role="img"]`, {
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

globalStyle(`${markdown} li > [role="img"][data-done]`, {
  borderColor: 'transparent',
  background: vars.fillPress,
  color: vars.ink2,
});

globalStyle(`${markdown} li > [role="img"] svg`, { width: '0.8em', height: '0.8em' });

globalStyle(`${markdown} blockquote`, {
  paddingLeft: vars.space12,
  borderLeft: `${vars.line} solid ${vars.borderStrong}`,
  color: vars.ink2,
});

globalStyle(`${markdown} code`, {
  padding: `0 ${vars.space4}`,
  borderRadius: vars.radiusMark,
  background: vars.fill,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

globalStyle(`${markdown} pre`, {
  padding: `${vars.space8} ${vars.insetRow}`,
  overflow: 'auto',
  borderRadius: vars.radiusControl,
  background: vars.well,
  boxShadow: vars.wellShadow,
  whiteSpace: 'pre-wrap',
});

globalStyle(`${markdown} pre code`, { padding: '0', background: 'none' });

globalStyle(`${markdown} [data-table]`, { overflowX: 'auto' });
globalStyle(`${markdown} table`, { borderCollapse: 'collapse', width: '100%' });
globalStyle(`${markdown} th, ${markdown} td`, {
  padding: `${vars.space4} ${vars.space8}`,
  borderBottom: `${vars.line} solid ${vars.borderStrong}`,
  textAlign: 'left',
});
globalStyle(`${markdown} th`, { font: vars.typeHeadline, color: vars.ink2 });

globalStyle(`${markdown} a`, {
  color: vars.link,
  textDecorationThickness: vars.line,
  textUnderlineOffset: '0.2em',
});

export const said = style({
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const notice = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  margin: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${notice}[data-tone="error"]`, {
  color: vars.danger,
});

export const usage = style({
  margin: '0',
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/* ---------- Pasos ---------- */
export const steps = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

globalStyle(`${steps}[hidden]`, {
  display: 'none',
});

export const step = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  width: '100%',
  minWidth: '0',
  minHeight: vars.space24,
  padding: '0',
  border: '0',
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'none',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textAlign: 'start',
});

globalStyle(`${step}[data-fold]`, {
  cursor: 'pointer',
});

globalStyle(`${step}[data-fold][data-hovered]`, {
  color: vars.ink,
});

globalStyle(`${step}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

globalStyle(`${step}[data-nested]`, {
  paddingLeft: vars.space24,
});

export const stepicon = style({
  flex: 'none',
  color: vars.ink3,
});

export const verb = style({
  flex: 'none',
  color: vars.ink,
});

/* El verbo del paso en curso respira: es lo único vivo del hilo. */
globalStyle(`${verb}[data-live]`, {
  animation: `${breatheFrames} ${vars.durationPulse} ${vars.easeInOut} infinite`,
  animationPlayState: vars.motionState,
});

export const object = style({
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

globalStyle(`${object}[data-plain]`, {
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const diff = style({
  flex: 'none',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

export const chevron = style({
  flex: 'none',
  color: vars.ink3,
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
});

globalStyle(`[data-expanded] > ${step} ${chevron}, [data-expanded] > ${progresshead} ${chevron}`, {
  transform: 'rotate(90deg)',
});

export const fold = style({});

export const agent = style({});

globalStyle(`${fold}, ${agent}`, {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: '0',
});

export const foldbody = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  paddingLeft: vars.space24,
});

globalStyle(`${foldbody}[hidden]`, {
  display: 'none',
});

globalStyle(`${foldbody} ${step}[data-nested]`, {
  paddingLeft: '0',
});

export const output = style({
  maxHeight: `calc(${vars.space48} * 4)`,
  margin: '0',
  padding: `${vars.space8} ${vars.insetRow}`,
  overflow: 'auto',
  borderRadius: vars.radiusControl,
  background: vars.well,
  boxShadow: vars.wellShadow,
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'pre-wrap',
});

/* ---------- Delegó en Phantom: la tarea dentro del hilo ---------- */
export const delegation = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  padding: vars.insetRow,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.well,
});

globalStyle(`${delegation}[data-blocked]`, {
  borderColor: vars.danger,
});

export const delegationhead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
});

globalStyle(`${delegationhead} ${dim}`, {
  flex: '1',
  minWidth: '0',
  overflow: 'hidden',
  textAlign: 'end',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const runsteps = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.gapRelated,
});

export const runstep = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${runstep}[data-status="done"], ${runstep}[data-status="running"]`, {
  color: vars.ink,
});

globalStyle(`${runstep}[data-status="blocked"]`, {
  color: vars.danger,
});

/* ---------- El muelle: lo que te pide, una cosa a la vez ---------- */
export const dock = style({
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  gap: vars.gapInline,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

globalStyle(`${dock}[data-line]`, {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
});

export const dockhead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const dockword = style({
  color: vars.ink,
});

globalStyle(`${dock}[data-tone="attention"] ${dockword}`, {
  color: vars.sysYellowText,
});

globalStyle(`${dock}[data-tone="error"] ${dockword}`, {
  color: vars.danger,
});

export const counter = style({
  marginLeft: 'auto',
  color: vars.ink3,
});

export const docktext = style({
  margin: '0',
  color: vars.ink2,
  overflowWrap: 'anywhere',
});

globalStyle(`${docktext}[data-strong]`, {
  color: vars.ink,
});

export const dockobject = style({
  margin: '0',
  padding: `${vars.space8} ${vars.insetRow}`,
  overflow: 'hidden',
  borderRadius: vars.radiusControl,
  background: vars.well,
  boxShadow: vars.wellShadow,
  fontFamily: vars.fontMono,
  textOverflow: 'ellipsis',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

export const dockactions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapInline,
});

globalStyle(`${dockactions} ${dim}`, {
  flex: '1',
});

export const options = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
});

export const option = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  padding: `${vars.space8} ${vars.insetRow}`,
  border: '0',
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: vars.fill,
  color: vars.ink,
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'start',
  cursor: 'pointer',
});

globalStyle(`${option}[data-hovered]`, {
  background: vars.fillHover,
});

globalStyle(`${option}[data-pressed]`, {
  background: vars.fillPress,
});

globalStyle(`${option}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

export const optionlabel = style({
  color: vars.ink,
});

export const optiontext = style({
  color: vars.ink2,
});

/* Botón a la escala del plano: en mid y far un control normal queda demasiado pequeño para alcanzarlo. */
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

/* Fuera de la banda cercana el muelle se queda abajo: siempre en el mismo sitio. */
globalStyle(`${node}:not([data-detail="near"]) ${dock}`, {
  gap: vars.space12,
  marginTop: 'auto',
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.insetPanel}`,
});

globalStyle(`${node}:not([data-detail="near"]) ${dock}[data-line]`, {
  flexDirection: 'column',
  alignItems: 'stretch',
});

globalStyle(`${node}:not([data-detail="near"]) ${dockactions}, ${node}:not([data-detail="near"]) ${options}`, {
  gap: vars.space8,
});

globalStyle(`${node}:not([data-detail="near"]) ${option}`, {
  padding: `${vars.space12} ${vars.space16}`,
});

/* ---------- Banda media: qué hace ahora ---------- */
export const now = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  gap: vars.space16,
  minHeight: '0',
  borderTop: `${vars.line} solid ${vars.border}`,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
});

globalStyle(`${now} > :not(${dock})`, {
  padding: `0 ${vars.insetPanel}`,
});

globalStyle(`${now} > :first-child`, {
  paddingTop: vars.insetGroup,
});

globalStyle(`${now} ${label}`, {
  fontSize: 'var(--ph-canvas-mid-mark)',
  lineHeight: 'var(--ph-canvas-mid-text-line-height)',
});

export const nowstep = style({
  display: '-webkit-box',
  margin: '0',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
});

export const nowsaid = style({
  display: '-webkit-box',
  margin: '0',
  overflow: 'hidden',
  color: vars.ink2,
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '4',
});

export const nowplan = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
});

export const nowcheck = style({
  display: 'flex',
  justifyContent: 'space-between',
  gap: vars.space12,
  margin: '0',
  color: vars.ink2,
});

globalStyle(`${nowcheck}[data-state="failed"]`, {
  color: vars.danger,
});

globalStyle(`${nowcheck}[data-state="pending"]`, {
  color: vars.ink3,
});

globalStyle(`${nowcheck} > :first-child`, {
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* Hechos de un vistazo: archivos tocados y mensajes en espera. */
export const nowfacts = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.space20,
  color: vars.ink2,
});

globalStyle(`${nowfacts} > span`, {
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space8,
  whiteSpace: 'pre',
});

export const nowmeta = style({
  margin: '0',
  overflow: 'hidden',
  color: vars.ink3,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- Banda lejana: quién es y qué necesita ---------- */
export const glance = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  gap: vars.space20,
  minHeight: '0',
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
});

globalStyle(`${glance} > :not(${dock})`, {
  margin: `0 ${vars.insetPanel}`,
});

export const glancetext = style({
  display: '-webkit-box',
  overflow: 'hidden',
  color: vars.ink2,
  overflowWrap: 'anywhere',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '4',
});

/* ---------- La voz: Titi te escucha y lo que digas va a esta sesión ---------- */
export const ear = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  margin: '0',
  color: vars.ink,
});

/* La niebla de la voz: sobre el fondo del nodo y bajo su contenido, para que no choque con textos ni botones.
   Más ancha cuanto más lejos. */
export const voice = style({
  vars: { '--aura-width': vars.space4 },
  zIndex: `calc(${vars.zRaised} * -1)`,
  borderRadius: 'inherit',
});

globalStyle(`${node}[data-detail="mid"] ${voice}`, {
  vars: { '--aura-width': vars.space6 },
});

globalStyle(`${node}[data-detail="far"] ${voice}`, {
  vars: { '--aura-width': vars.space12 },
});

/* Late con tu voz: --voice-level (0–1) lo escribe quien monta la mesa, sin volver a pintar React. */
export const level = style({
  flex: 'none',
  width: 'var(--mark-size)',
  height: 'var(--mark-size)',
  borderRadius: vars.radiusPill,
  background: vars.sysPurple,
  transform: 'scale(calc(1 + var(--voice-level, 0.4) * 1.4))',
  transition: `transform ${vars.durationPress} ${vars.easeOut}`,
});

/* ---------- La terminal ---------- */
export const terminal = style({
  display: 'flex',
  flex: '1',
  flexDirection: 'column',
  minHeight: '0',
  borderTop: `${vars.line} solid ${vars.border}`,
  background: vars.terminalBg,
  boxShadow: vars.wellShadow,
  color: vars.terminalInk,
});

export const screen = style({
  flex: '1',
  minHeight: '0',
  margin: '0',
  padding: `${vars.insetRow} ${vars.insetGroup}`,
  overflow: 'auto',
  outline: 'none',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  cursor: 'text',
  scrollbarWidth: 'thin',
  userSelect: 'text',
  whiteSpace: 'pre-wrap',
});

globalStyle(`${screen}:focus-visible`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
});

export const caret = style({
  display: 'inline-block',
  width: vars.space8,
  height: vars.space16,
  marginLeft: vars.space2,
  background: vars.cursor,
  verticalAlign: 'text-bottom',
  animation: `${breatheFrames} ${vars.durationBlink} steps(1) infinite`,
  animationPlayState: vars.motionState,
});

export const terminalbar = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  minHeight: vars.sizeRow,
  padding: `0 ${vars.insetGroup}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  color: vars.ink2,
});

/* En la banda media la terminal es una foto corta, sin barra. */
globalStyle(`${now} ${terminal}`, {
  flex: 'none',
  margin: `0 ${vars.insetPanel}`,
  padding: '0',
  border: '0',
  borderRadius: vars.radiusControl,
});

globalStyle(`${now} ${screen}`, {
  overflow: 'hidden',
  fontSize: 'var(--ph-canvas-mid-mark)',
  lineHeight: 'var(--ph-canvas-mid-text-line-height)',
  whiteSpace: 'pre',
});

/* ---------- El campo ---------- */
export const composer = style({
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `${vars.insetRow} ${vars.insetRow} ${vars.space8}`,
  borderTop: `${vars.line} solid ${vars.border}`,
});

export const queue = style({
  display: 'flex',
  flexDirection: 'column',
  margin: '0',
  padding: `0 ${vars.space4}`,
  listStyle: 'none',
});

export const queued = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
  color: vars.ink2,
});

export const field = style({
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars.gapInline,
  padding: `${vars.space4} ${vars.space4} ${vars.space4} ${vars.insetRow}`,
  border: `${vars.line} solid transparent`,
  borderRadius: vars.radiusGroup,
  background: vars.fill,
});

globalStyle(`${field}:focus-within`, {
  borderColor: vars.fieldFocusBorder,
});

export const fieldwrap = style({
  display: 'flex',
  flex: '1',
  minWidth: '0',
});

export const input = style({
  flex: '1',
  minWidth: '0',
  minHeight: vars.sizeControlSm,
  padding: `${vars.space6} 0`,
  border: '0',
  outline: 'none',
  background: 'none',
  color: vars.ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  resize: 'none',
  // Crece con lo escrito para que se vea todo; el tope es la ventana (60vh) y pasado él hay scroll por dentro.
  fieldSizing: 'content',
  maxHeight: '60vh',
  overflowY: 'auto',
  overflowWrap: 'anywhere',
  overscrollBehavior: 'contain',
  // Barra fina que solo asoma al pasar el puntero; escribiendo, ninguna.
  scrollbarWidth: 'thin',
  scrollbarColor: 'transparent transparent',
  selectors: {
    '&:hover:not(:focus)': { scrollbarColor: `${vars.borderStrong} transparent` },
    '&:focus': { scrollbarWidth: 'none' },
  },
});

globalStyle(`${input}::placeholder`, {
  color: vars.ink3,
});

export const controls = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.space4,
  minWidth: '0',
});

globalStyle(`${controls} > ${dim}`, {
  padding: `0 ${vars.insetRow}`,
});

export const context = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space6,
  marginLeft: 'auto',
  padding: `0 ${vars.space8}`,
  color: vars.ink3,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

globalStyle(`${context}[data-band="watch"]`, {
  color: vars.ink2,
});

globalStyle(`${context}[data-band="long"]`, {
  color: vars.sysYellowText,
});

/* La curva hereda el color de la banda del medidor: tinta normal, más tinta cerca del tope, amarillo al pasarlo. */
export const contextSpark = style({
  display: 'block',
  flex: 'none',
  overflow: 'visible',
});

export const contextSparkLine = style({
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.25,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
  vectorEffect: 'non-scaling-stroke',
});

export const contextSparkCap = style({
  stroke: vars.line,
  strokeWidth: 1,
  strokeDasharray: '2 2',
  vectorEffect: 'non-scaling-stroke',
});

export const contextSparkMark = style({
  stroke: 'currentColor',
  strokeOpacity: 0.35,
  strokeWidth: 1,
  vectorEffect: 'non-scaling-stroke',
});

globalStyle(`${node}[data-presence], ${node}[data-needs]::after, ${verb}[data-live], ${caret}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
  },
});

globalStyle(`${level}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transform: 'none',
      transition: 'none',
    },
  },
});

/* ---------- Contexto: lo colgado ---------- */
export const ctxsummary = style({
  color: vars.ink3,
});

export const ctxlist = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  margin: '0',
  padding: '0',
  listStyle: 'none',
});

export const ctxitem = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
});

export const ctxmain = style({
  flex: '1',
  minWidth: '0',
});

export const ctxtitle = style({
  margin: '0',
  overflow: 'hidden',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const ctxlink = style({
  padding: '0',
  border: '0',
  borderRadius: vars.radiusMark,
  outline: 'none',
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'start',
  cursor: 'pointer',
});

globalStyle(`${ctxlink}[data-hovered]`, {
  color: vars.link,
});

globalStyle(`${ctxlink}[data-focus-visible]`, {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: vars.focusRingOffset,
});

export const ctxmeta = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: `0 ${vars.space8}`,
  margin: '0',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const ctxstage = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space4,
  color: vars.ink2,
});

globalStyle(`${ctxstage}[data-tone="error"]`, {
  color: vars.danger,
});

/* Algo encima listo para colgarse: el nodo entero es la diana. */
export const dropzone = style({
  position: 'absolute',
  inset: '0',
  zIndex: vars.zRaised,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapRelated,
  padding: vars.insetPanel,
  border: `var(--ph-canvas-line-width) dashed ${vars.action}`,
  borderRadius: 'inherit',
  background: `color-mix(in oklab, ${vars.selection} 90%, transparent)`,
  color: vars.ink,
  font: vars.typeBody,
  textAlign: 'center',
  pointerEvents: 'none',
});

globalStyle(`${dropzone}[data-detail="mid"], ${dropzone}[data-detail="far"]`, {
  fontSize: 'var(--ph-canvas-mid-text-size)',
  lineHeight: 'var(--ph-canvas-mid-text-line-height)',
});

export const mentions = style({
  display: 'flex',
  flexDirection: 'column',
  margin: '0',
  padding: vars.space4,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusControl,
  background: vars.bgElevated,
  listStyle: 'none',
});

export const mention = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minHeight: vars.sizeControlSm,
  padding: `0 ${vars.space8}`,
  borderRadius: vars.radiusMark,
  outline: 'none',
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  cursor: 'pointer',
});

globalStyle(`${mention}[data-hovered], ${mention}[data-focused]`, {
  background: vars.fill,
});
