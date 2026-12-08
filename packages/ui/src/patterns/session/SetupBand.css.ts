import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/** Banda bajo la cabecera del nodo: una franja más, sin fondo de estado. */
export const band = style({
  flex: 'none',
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minHeight: vars.sizeRow,
  padding: `${vars.insetRow} ${vars.insetGroup}`,
  borderTop: `${vars.line} solid ${vars.border}`,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const mark = style({
  flex: 'none',
  color: vars.ink3,
});

/* El color solo señala el estado, en el icono. */
export const bad = style({
  flex: 'none',
  color: vars.danger,
});

export const copy = style({
  flex: '1',
  minWidth: '0',
  display: 'flex',
  flexDirection: 'column',
});

export const title = style({
  margin: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** Lo último que imprimió la instalación, o el motivo del fallo: una línea, el resto en el título. */
export const detail = style({
  margin: '0',
  overflow: 'hidden',
  color: vars.ink3,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const mono = style({
  fontFamily: vars.fontMono,
});
