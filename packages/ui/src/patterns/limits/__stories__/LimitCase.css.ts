/** Un límite: el dato, hoy frente a la regla y lo que se rompe. Plano opaco: es una lámina, no flota. */
import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../../tokens/index.ts';

const hairline = `${vars.line} solid ${vars.border}`;

export const root = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapSection,
  width: '100%',
  maxWidth: '96rem',
  padding: vars.insetPanel,
  color: vars.ink,
  background: vars.surface,
  border: hairline,
  borderRadius: vars.radiusPanel,
});

export const head = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  maxWidth: '60rem',
});

export const index = style({
  margin: 0,
  font: vars.typeMicro,
  color: vars.ink2,
});

export const title = style({
  margin: 0,
  font: vars.typeTitle,
});

export const datum = style({
  margin: 0,
  font: vars.typeBody,
});

export const source = style({
  margin: 0,
  font: vars.typeSupport,
  color: vars.ink2,
});

export const panes = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: vars.gapGroup,
  selectors: {
    '&[data-split]': { gridTemplateColumns: 'repeat(auto-fit, minmax(24rem, 1fr))' },
  },
});

export const pane = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const paneTitle = style({
  margin: 0,
  font: vars.typeMicro,
  color: vars.ink2,
});

export const findings = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  paddingTop: vars.gapGroup,
  borderTop: hairline,
});

export const list = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const finding = style({
  display: 'grid',
  gridTemplateColumns: '7rem minmax(0, 1fr)',
  gap: `${vars.gapInline} ${vars.gapRelated}`,
  font: vars.typeBody,
});

export const what = style({ minWidth: 0 });

export const meta = style({
  gridColumn: 2,
  font: vars.typeSupport,
  color: vars.ink2,
});

export const figures = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(12rem, 1fr))',
  gap: vars.gapRelated,
  margin: 0,
});

export const figure = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  padding: vars.insetRow,
  border: hairline,
  borderRadius: vars.radiusControl,
});

globalStyle(`${figure} dt`, {
  font: vars.typeSupport,
  color: vars.ink2,
});

globalStyle(`${figure} dd`, {
  margin: 0,
  font: vars.typeTitle,
  overflowWrap: 'anywhere',
});

globalStyle(`${figure}[data-text] dd`, { font: vars.typeBody });

globalStyle(`${meta} code, ${figure} dd code`, { font: vars.typeCode });

export const timeline = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  font: vars.typeSupport,
});

export const tick = style({
  display: 'grid',
  gridTemplateColumns: '5rem minmax(0, 1fr)',
  gap: vars.gapRelated,
  alignItems: 'center',
  selectors: {
    '&[data-muted]': {
      color: vars.ink2,
      textDecoration: 'line-through',
    },
  },
});

export const time = style({
  font: vars.typeCode,
  color: vars.ink2,
});
