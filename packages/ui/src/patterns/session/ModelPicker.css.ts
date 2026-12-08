import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const panel = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  width: vars.widthMenu,
  maxWidth: '100%',
});

export const list = style({
  display: 'flex',
  flexDirection: 'column',
  maxHeight: `calc(${vars.sizeRow} * 8)`,
  margin: '0',
  padding: '0',
  overflowY: 'auto',
  listStyle: 'none',
});

export const more = style({
  margin: '0',
  padding: `0 ${vars.space8}`,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});
