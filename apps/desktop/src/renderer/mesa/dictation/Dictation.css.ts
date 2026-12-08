import { style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** El aviso del dictado: arriba, centrado y por encima de las hojas, porque el destino puede estar en una de ellas. */
export const pill = style({
  position: 'fixed',
  insetBlockStart: vars.insetFloat,
  insetInlineStart: '50%',
  transform: 'translateX(-50%)',
  zIndex: 2147483000,
  display: 'grid',
  gap: vars.space4,
  maxInlineSize: 'min(560px, calc(100vw - 48px))',
  padding: vars.insetRow,
  borderRadius: vars.radiusGroup,
  border: `1px solid ${vars.border}`,
  background: vars.bgElevated,
  color: vars.ink,
  font: vars.typeSupport,
  boxShadow: vars.shadowRaised,
  pointerEvents: 'none',
});

export const heard = style({ color: vars.ink2, overflowWrap: 'anywhere' });
