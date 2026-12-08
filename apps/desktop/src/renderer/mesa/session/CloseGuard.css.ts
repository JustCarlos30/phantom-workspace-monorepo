import { style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** Lo que se queda en disco al cerrar: rama y carpeta, una por fila, con el dato en monoespaciada. */
export const left = style({
  display: 'grid',
  gridTemplateColumns: 'max-content minmax(0, 1fr)',
  columnGap: vars.space12,
  rowGap: vars.space4,
  margin: 0,
});

export const term = style({
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Una ruta larga parte por donde haga falta: se lee entera, sin desbordar el diálogo. */
export const value = style({
  margin: 0,
  color: vars.ink,
  font: vars.typeCode,
  overflowWrap: 'anywhere',
  userSelect: 'text',
});
