import { style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** El punto de la ventana donde se abrió el menú contextual: de ahí nace. */
export const menuAnchor = style({
  position: 'fixed',
  width: 0,
  height: 0,
  pointerEvents: 'none',
});

/** La barra de la selección: arriba, al centro, bajo la barra superior. */
export const selectionBar = style({
  position: 'absolute',
  top: `calc(${vars.insetFloat} + ${vars.sizeControlLg} + ${vars.space8})`,
  left: '50%',
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'center',
  gap: vars.space4,
  padding: vars.space4,
  paddingLeft: vars.space12,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.bgElevated,
  boxShadow: vars.shadowRaised,
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  whiteSpace: 'nowrap',
  transform: 'translateX(-50%)',
});

export const selectionCount = style({
  marginRight: vars.space8,
  fontVariantNumeric: 'tabular-nums',
});
