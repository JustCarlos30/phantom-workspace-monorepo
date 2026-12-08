/**
 * El armazón de una hoja: lo que necesita una lista entera y se abre sobre la mesa atenuada («Tres
 * decisiones», 3). Opaca, como la de revisión y la de contexto: es contenido que se lee, no algo que flota.
 * Dos columnas: a la izquierda con qué se filtra o qué se elige; a la derecha, la cabecera y el contenido.
 *
 * La usan las hojas de Entorno e Historial. `ContextSheet` lleva una copia anterior de estas mismas reglas.
 */
import { style } from '@vanilla-extract/css';
import { veilIn } from './motion.css';
import { vars } from '../tokens/index.ts';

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

/** Columna de la izquierda: una lista que se desplaza sin enseñar barra. */
export const nav = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minWidth: 0,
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

export const summary = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Cifra y meta: la letra pequeña tabular. */
export const micro = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  fontVariantNumeric: 'tabular-nums',
});

export const mono = style({
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
});

export const ellipsis = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** Punto o icono más palabra: el estado nunca es un fondo. */
export const state = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.space6,
  whiteSpace: 'nowrap',
});
