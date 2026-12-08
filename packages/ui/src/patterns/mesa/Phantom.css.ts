import { globalStyle, style } from '@vanilla-extract/css';
import { rise } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/*
 * Phantom: la isla. Pequeña: una píldora (Titi y el campo) y, si pasa algo, una sola línea encima. Titi la
 * abre y crece hacia arriba con la conversación.
 */
export const root = style({
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  width: vars.widthDialog,
  maxWidth: `calc(100vw - ${vars.insetWindow})`,
  color: vars.ink,
});

/*
 * La superficie es un instrumento más (Instrument.css.ts), en el mismo satín neutro que las otras barras:
 * el material y la sombra son los del sistema; aquí solo la forma.
 *
 * Espacios por regla: la superficie lleva el relleno de las barras de la mesa (el de la barra superior) y
 * separa con gap; nada de dentro lleva margen.
 */
export const surface = style({
  display: 'flex',
  flexDirection: 'column',
  padding: vars.insetSidebar,
  borderRadius: vars.radiusWindow,
});

/** Crece en altura sin saltos: la fila pasa de 0 a su contenido. */
export const grow = style({
  display: 'grid',
  gridTemplateRows: '0fr',
  transition: `grid-template-rows ${vars.durationFloat} ${vars.easeOut}`,
  selectors: {
    [`${root}:not([data-view="rest"]) &`]: {
      gridTemplateRows: '1fr',
    },
  },
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});

export const body = style({
  minHeight: 0,
  overflow: 'hidden',
  animation: `${rise} ${vars.durationFloat} ${vars.easeOut}`,
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
  },
});

/* ---------- La barra: Titi y el campo ---------- */
export const bar = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
});

export const titi = style({
  display: 'inline-flex',
  flex: 'none',
  padding: 0,
  border: 0,
  borderRadius: vars.radiusPill,
  background: 'none',
  cursor: 'pointer',
  outline: 'none',
  transition: `transform ${vars.durationControl} ${vars.easeSpring}`,
  selectors: {
    '&:hover': {
      transform: 'scale(1.06)',
    },
    '&[data-pressed]': {
      transform: `scale(${vars.pressScale})`,
    },
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
    // Te escucha: Titi se adelanta y late con tu voz (--voice-level lo escribe quien monta la mesa).
    [`${root}[data-listening] &`]: {
      transform: 'scale(calc(1.06 + var(--voice-level, 0) * 0.1))',
    },
  },
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});

export const doing = style({
  flex: 'none',
  maxWidth: vars.measureBranch,
  overflow: 'hidden',
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/* ---------- La línea: un aviso o lo que hace ahora, en una fila ---------- */
export const line = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'content-box',
  height: vars.sizeControl,
  padding: `0 0 ${vars.gapInline}`,
  color: vars.ink2,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

/** El texto de la línea abre la conversación: ahí está entero. */
export const lineText = style({
  display: 'flex',
  flex: '1 1 auto',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: 0,
  padding: 0,
  border: 0,
  borderRadius: vars.radiusControl,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'start',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  selectors: {
    '&:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

export const lineStrong = style({
  minWidth: 0,
  overflow: 'hidden',
  color: vars.ink,
  textOverflow: 'ellipsis',
});

/* Los botones de la línea no ceden: el texto es lo que se recorta, nunca «Siempre», «No» o la acción. */
globalStyle(`${line} > button:not(${lineText}), ${line} > [role="button"]`, { flex: 'none' });

export const lineQuiet = style({
  color: vars.ink2,
  font: vars.typeBody,
  transition: `color ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${lineText}:hover &`]: {
      color: vars.ink,
    },
  },
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transition: 'none',
    },
  },
});

export const lineMono = style({
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});

/** La palabra del estado, en su color de texto: color y palabra, nunca solo color. */
export const word = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapStack,
  color: vars.sysYellowText,
  selectors: {
    '[data-status="error"] &': {
      color: vars.sysRedText,
    },
  },
});

/** Se separa de la barra con la misma separación que hay entre sus grupos. */
export const talk = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  paddingBottom: vars.gapGroup,
});

export const scroll = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapGroup,
  maxHeight: '56vh',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  // Aire al pie: la última línea no queda bajo el desvanecido.
  paddingBottom: vars.gapGroup,
  // Sin barra a la vista (como las pestañas): que hay más lo dice el contenido, que se desvanece en los
  // bordes. Se desplaza con rueda, gesto y teclado.
  scrollbarWidth: 'none',
  maskImage: `linear-gradient(to bottom, transparent, ${vars.ink} ${vars.gapRelated}, ${vars.ink} calc(100% - ${vars.gapGroup}), transparent)`,
});

export const group = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

export const caption = style({
  display: 'flex',
  alignItems: 'center',
  height: vars.sizeRow,
  margin: 0,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const rows = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

export const empty = style({
  padding: vars.insetRow,
});

/** Un aviso entero: quién, qué pide y cómo se resuelve. Separados por una línea, no por cajas. */
export const alert = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  padding: `${vars.gapRelated} 0 ${vars.gapRelated} ${vars.insetRow}`,
});

export const alertHead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const alertTitle = style({
  flex: '1 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const alertMeta = style({
  flex: 'none',
  paddingRight: vars.insetRow,
  color: vars.ink3,
  font: vars.typeSupport,
});

export const alertFoot = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const ask = style({
  flex: '1 1 auto',
  margin: 0,
  color: vars.ink2,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
});

export const actions = style({
  display: 'flex',
  flex: 'none',
  gap: vars.gapStack,
});

export const footer = style({
  padding: `${vars.gapRelated} ${vars.insetRow} 0`,
  borderTop: `${vars.line} solid ${vars.border}`,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/* ---------- Lo que has pedido ---------- */
export const log = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  margin: 0,
  padding: `0 ${vars.insetRow}`,
  listStyle: 'none',
});

export const turn = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

/** Respuesta de Phantom en Markdown: la misma forma del texto, con bloques apilados. */
export const markdown = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  overflowWrap: 'anywhere',
});

globalStyle(`${markdown} > *`, { margin: '0' });
globalStyle(`${markdown} ul, ${markdown} ol`, { paddingLeft: vars.space20 });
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
  whiteSpace: 'pre-wrap',
});
globalStyle(`${markdown} pre code`, { padding: '0', background: 'none' });

export const text = style({
  margin: 0,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  whiteSpace: 'pre-wrap',
  selectors: {
    // Lo tuyo: en tinta suave tras «›». Un registro, no burbujas.
    [`${turn}[data-role="user"] &`]: {
      color: vars.ink2,
    },
    [`${turn}[data-role="user"] &::before`]: {
      color: vars.ink3,
      content: '"› "',
    },
  },
});

export const thinking = style({
  color: vars.ink3,
});

export const steps = style({
  display: 'flex',
  flexDirection: 'column',
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const step = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const stepRow = style({
  display: 'flex',
  flex: '1 1 auto',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minWidth: 0,
  minHeight: vars.sizeRow,
  padding: 0,
  border: 0,
  borderRadius: vars.radiusControl,
  background: 'none',
  color: vars.ink2,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  textAlign: 'start',
  selectors: {
    [`${step}[data-status="error"] &`]: {
      color: vars.sysRedText,
    },
  },
});

export const stepButton = style({
  cursor: 'pointer',
  selectors: {
    '&:hover': {
      background: vars.sheetHover,
      color: vars.ink,
    },
    '&:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

export const stepText = style({
  display: 'flex',
  flex: '1 1 auto',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: 0,
});

export const stepVerb = style({
  flex: 'none',
  color: vars.ink,
});

/** El objeto (ruta, URL, título) en mono: es un nombre, no una frase. */
export const stepLabel = style({
  overflow: 'hidden',
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  selectors: {
    [`${step}[data-status="rejected"] &`]: {
      color: vars.ink3,
      textDecoration: 'line-through',
    },
  },
});

export const mark = style({
  color: vars.ink3,
  font: vars.typeSupport,
});

globalStyle(`${lineText} > *`, {
  flex: 'none',
});

globalStyle(`${lineText} > :last-child`, {
  flex: '0 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});


globalStyle(`${ask} ${word}`, {
  verticalAlign: 'bottom',
});

globalStyle(`${alert} + ${alert}`, {
  borderTop: `${vars.line} solid ${vars.border}`,
});
