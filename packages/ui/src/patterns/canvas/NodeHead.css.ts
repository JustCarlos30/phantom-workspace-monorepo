import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/* Cabecera común de los nodos del lienzo. Las variables --text-size, --text-line y --mark-size las fija
   el nodo según su banda; aquí solo se leen. */
export const head = style({
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  gap: vars.space4,
  padding: `${vars.insetGroup} ${vars.insetGroup} ${vars.insetRow}`,
});

globalStyle(`${head}:not([data-detail="near"])`, {
  gap: vars.space12,
  padding: `${vars.insetPanel} ${vars.insetPanel} ${vars.insetRow}`,
});

export const titleline = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: '0',
  minHeight: vars.sizeControlSm,
});

globalStyle(`${head}[data-detail="far"] ${titleline}`, {
  alignItems: 'flex-start',
});

export const brand = style({
  flex: 'none',
  color: vars.ink2,
});

export const title = style({
  flex: '1',
  minWidth: '0',
  margin: '0',
  overflow: 'hidden',
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

globalStyle(`${head}[data-detail="mid"] ${title}`, {
  fontSize: 'var(--ph-canvas-mid-title-size)',
  lineHeight: 'var(--ph-canvas-mid-title-line-height)',
});

globalStyle(`${head}[data-detail="far"] ${title}`, {
  display: '-webkit-box',
  overflow: 'hidden',
  fontSize: 'var(--ph-canvas-far-title-size)',
  lineHeight: 'var(--ph-canvas-far-title-line-height)',
  whiteSpace: 'normal',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
});

export const stateline = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${vars.space4} ${vars.gapInline}`,
  minWidth: '0',
  color: vars.ink2,
  font: vars.typeSupport,
  fontSize: 'var(--text-size)',
  lineHeight: 'var(--text-line)',
  letterSpacing: vars.trackingSupport,
});

export const state = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  whiteSpace: 'nowrap',
});

globalStyle(`${state}[data-tone="attention"]`, {
  color: vars.sysYellowText,
});

globalStyle(`${state}[data-tone="error"]`, {
  color: vars.danger,
});

export const mark = style({
  width: 'var(--mark-size)',
  height: 'var(--mark-size)',
});

export const check = style({
  flex: 'none',
  color: vars.ink2,
});

export const bad = style({
  flex: 'none',
  color: vars.danger,
});

export const reason = style({
  flex: '1 1 8ch',
  minWidth: '0',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const age = style({
  flex: 'none',
  marginLeft: 'auto',
  color: vars.ink3,
});
