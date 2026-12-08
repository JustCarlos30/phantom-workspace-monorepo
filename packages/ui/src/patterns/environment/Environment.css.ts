/**
 * Hoja «Entorno». A la izquierda los proyectos; a la derecha sus servicios, una fila por servicio: nombre,
 * estado (punto y palabra), direcciones y lo que se puede pedir. El registro se abre debajo de su fila, en
 * el plano hundido. El armazón es el común de las hojas (`internal/sheet.css`).
 */
import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const sheet = style({ maxWidth: `calc(${vars.widthSidebar} + 2 * ${vars.widthDialog})` });

export const dialog = style({
  display: 'grid',
  flex: 1,
  gridTemplateColumns: `${vars.widthSidebar} minmax(0, 1fr)`,
  minWidth: 0,
  outline: 'none',
});

export const project = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

export const body = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapSection,
  minHeight: 0,
  padding: `${vars.insetGroup} ${vars.insetPanel} ${vars.insetPanel}`,
  overflowY: 'auto',
});

export const block = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minWidth: 0,
});

export const blockhead = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: vars.gapInline,
  minWidth: 0,
});

export const blocktitle = style({
  flex: 'none',
  margin: 0,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const root = style({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  color: vars.ink3,
  font: vars.typeMicro,
  fontFamily: vars.fontMono,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const hint = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/* ---------- Servicios ---------- */

export const table = style({
  display: 'flex',
  flexDirection: 'column',
  margin: 0,
  padding: 0,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  listStyle: 'none',
});

export const item = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  selectors: {
    '& + &': { borderTop: `${vars.line} solid ${vars.border}` },
  },
});

export const service = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: `${vars.space4} ${vars.gapGroup}`,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
});

export const identity = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space2} ${vars.gapRelated}`,
  minWidth: 0,
});

export const name = style({
  minWidth: 0,
  overflow: 'hidden',
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const status = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const actions = style({
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: vars.gapStack,
});

export const urls = style({
  display: 'flex',
  gridColumn: '1 / -1',
  flexDirection: 'column',
  gap: vars.space2,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const url = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  minHeight: vars.sizeControlXs,
});

export const address = style({
  minWidth: 0,
  overflow: 'hidden',
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const none = style({
  gridColumn: '1 / -1',
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/* ---------- Registro ---------- */

export const logs = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space6,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  background: vars.well,
  boxShadow: vars.wellShadow,
  selectors: {
    [`${item}:last-child > &`]: {
      borderBottomRightRadius: vars.radiusGroup,
      borderBottomLeftRadius: vars.radiusGroup,
    },
  },
});

export const logshead = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const logstitle = style({ flex: 1, minWidth: 0, margin: 0, font: 'inherit' });

export const logtext = style({
  maxHeight: vars.measure,
  margin: 0,
  overflow: 'auto',
  outline: 'none',
  color: vars.ink,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  selectors: {
    '&[data-focus-visible], &:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

/* ---------- Sin Compose ---------- */

export const plain = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: `${vars.space4} ${vars.gapGroup}`,
  margin: 0,
  padding: 0,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  listStyle: 'none',
});

export const loading = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
});
