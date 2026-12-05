/** Los cuatro planos. Cada uno se lee sin explicación: hundido, plano, elevado y flotante. */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glassFilter } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

const inset = createVar();
const bg = createVar();
const line = createVar();
const shadow = createVar();

export const surface = recipe({
  base: {
    vars: { [inset]: vars.insetPanel, [bg]: vars.surface, [line]: vars.border, [shadow]: 'none' },
    display: 'flex',
    flexDirection: 'column',
    gap: vars.gapGroup,
    boxSizing: 'border-box',
    minWidth: 0,
    padding: inset,
    border: `${vars.line} solid ${line}`,
    borderRadius: vars.radiusPanel,
    background: bg,
    boxShadow: shadow,
    color: vars.ink,
    font: vars.typeBody,
    letterSpacing: vars.trackingBody,
  },
  variants: {
    plane: {
      /** Hundido: sin borde visible, con un canto interior que lo asienta. */
      well: { vars: { [bg]: vars.well, [line]: 'transparent', [shadow]: vars.wellShadow } },
      flat: {},
      /** Elevado: sombra corta de contacto y brillo superior. */
      raised: {
        vars: { [bg]: vars.bgElevated, [line]: 'transparent', [shadow]: `${vars.controlHighlight}, ${vars.shadowRaised}` },
      },
      /** Flotante: vidrio. Solo encima de contenido; sin nada detrás no es vidrio. */
      float: [glassFilter, { vars: { [bg]: vars.glassBg, [shadow]: `${vars.glassHighlight}, ${vars.shadowFloat}` } }],
    },
    radius: {
      control: { borderRadius: vars.radiusControl },
      group: { borderRadius: vars.radiusGroup },
      panel: {},
      window: { borderRadius: vars.radiusWindow },
    },
    inset: {
      /** Sin relleno: cabecera y cuerpo lo ponen ellos; la lista del cuerpo puede llegar al borde. */
      none: { vars: { [inset]: '0' }, gap: 0 },
      group: { vars: { [inset]: vars.insetGroup }, gap: vars.gapRelated },
      panel: {},
      window: { vars: { [inset]: vars.insetWindow } },
    },
  },
  defaultVariants: { plane: 'flat', radius: 'panel', inset: 'panel' },
});

export type SurfaceVariants = NonNullable<RecipeVariants<typeof surface>>;

/** Cabecera: título a la izquierda, acciones al final. Las acciones no agrandan la cabecera. */
export const header = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
  minWidth: 0,
  minHeight: vars.sizeControlSm,
  selectors: {
    // Sin relleno en la superficie, la cabecera pone el suyo y una línea que la separa del cuerpo.
    [`${surface.classNames.variants.inset.none} > &`]: {
      padding: `${vars.insetRow} ${vars.insetGroup}`,
      borderBottom: `${vars.line} solid ${vars.border}`,
    },
  },
});

export const heading = style({
  display: 'flex',
  flex: 1,
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

export const title = style({
  minWidth: 0,
  margin: 0,
  overflow: 'hidden',
  color: vars.ink,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const meta = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const actions = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
});

export const body = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  minWidth: 0,
});
