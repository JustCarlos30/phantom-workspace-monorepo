/** Estilos del catálogo de tokens y de la página de temas (solo Storybook). */
import { style, styleVariants } from '@vanilla-extract/css';
import { vars } from '../tokens/index.ts';

export const page = style({
  display: 'grid',
  gap: vars.gapGroup,
  color: vars.ink,
  font: vars.typeBody,
});

export const summary = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.gapInline,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const stat = style({
  display: 'grid',
  gap: vars.gapStack,
  minWidth: vars.measureMeta,
  padding: `${vars.space8} ${vars.space12}`,
  borderRadius: vars.radiusControl,
  background: vars.fill,
});

export const statValue = style({ font: vars.typeHeadline, letterSpacing: vars.trackingHeadline });
export const statLabel = style({ color: vars.ink2, font: vars.typeSupport });

export const filters = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapRelated,
});

export const input = style({
  boxSizing: 'border-box',
  height: vars.sizeControlSm,
  minWidth: vars.widthMenu,
  padding: `0 ${vars.space12}`,
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: vars.well,
  color: vars.ink,
  font: vars.typeControl,
  selectors: {
    '&:focus-visible': { borderColor: vars.fieldFocusBorder },
  },
});

export const tableWrap = style({
  overflow: 'auto',
  maxHeight: '70vh',
  border: `${vars.line} solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.surface,
});

export const table = style({
  width: '100%',
  borderCollapse: 'collapse',
  font: vars.typeSupport,
});

export const th = style({
  position: 'sticky',
  top: 0,
  zIndex: vars.zSticky,
  padding: `${vars.space8} ${vars.space12}`,
  borderBottom: `${vars.line} solid ${vars.border}`,
  background: vars.bgElevated,
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  textAlign: 'left',
});

export const td = style({
  padding: `${vars.space8} ${vars.space12}`,
  borderBottom: `${vars.line} solid ${vars.border}`,
  verticalAlign: 'top',
});

export const mono = style({ font: vars.typeCode, letterSpacing: vars.trackingCode, wordBreak: 'break-word' });
export const muted = style({ color: vars.ink2 });

export const valueCell = style({ display: 'flex', alignItems: 'center', gap: vars.gapInline });

/** Muestra de color sobre el tema que corresponde: el valor se resuelve en ese tema. */
export const swatch = style({
  flex: 'none',
  width: vars.sizeIconLg,
  height: vars.sizeIconLg,
  borderRadius: vars.radiusMark,
  boxShadow: `inset 0 0 0 ${vars.line} ${vars.borderStrong}`,
});

export const status = styleVariants({
  stable: { color: vars.success },
  beta: { color: vars.sysCyanText },
  alpha: { color: vars.sysOrangeText },
  deprecated: { color: vars.danger },
});

export const preview = style({
  display: 'grid',
  gap: vars.gapRelated,
  padding: vars.insetPanel,
  borderRadius: vars.radiusPanel,
  background: vars.canvas,
  backgroundImage: vars.canvasAmbient,
  color: vars.ink,
  boxShadow: `inset 0 0 0 ${vars.line} ${vars.border}`,
});

export const previewRow = style({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: vars.gapInline });

export const card = style({
  display: 'grid',
  gap: vars.gapStack,
  padding: vars.insetGroup,
  borderRadius: vars.radiusGroup,
  background: vars.surface,
  boxShadow: vars.shadowRaised,
});

export const chip = style({
  padding: `${vars.space2} ${vars.space8}`,
  borderRadius: vars.radiusPill,
  background: vars.tintSoft,
  color: vars.tint,
  font: vars.typeMicro,
});
