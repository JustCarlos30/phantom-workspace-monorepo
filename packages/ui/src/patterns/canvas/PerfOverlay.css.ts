import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Flota sobre el lienzo: vidrio con sombra larga. */
export const root = style({
  vars: { '--overlay-shadow': `${vars.glassHighlight}, ${vars.shadowFloat}` },
  position: 'absolute',
  bottom: vars.space12,
  left: vars.space12,
  display: 'grid',
  gridTemplateColumns: 'auto auto',
  columnGap: vars.gapRelated,
  margin: '0',
  padding: `${vars.space8} ${vars.insetRow}`,
  border: `var(--ph-canvas-line-width) solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.glassBg,
  boxShadow: 'var(--overlay-shadow)',
  color: vars.ink2,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  pointerEvents: 'none',
  backdropFilter: `blur(${vars.glassBlur}) saturate(${vars.glassSaturate})`,
});

globalStyle(`${root} dd`, {
  margin: '0',
  color: vars.ink,
  textAlign: 'right',
});
