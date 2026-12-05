import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/** Las herramientas, en fila, con el aire de la barra superior: relleno de barra y separación en línea. */
export const root = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  padding: vars.insetSidebar,
});
