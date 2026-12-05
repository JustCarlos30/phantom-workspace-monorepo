import { style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens';

// Instrumento flotante sobre el lienzo: satín, como la barra y el dock de la mesa (ADR 0006).
export const bar = style({
  position: 'absolute',
  bottom: vars.insetFloat,
  right: vars.insetFloat,
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  padding: vars.space6,
  borderRadius: vars.radiusPanel,
  background: vars.satinBg,
  boxShadow: vars.shadowFloat,
});
