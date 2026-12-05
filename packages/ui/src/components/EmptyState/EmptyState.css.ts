/**
 * Hueco vacío. Dos tamaños de la escala común: `md` llena un panel con el icono en una ficha;
 * `sm` va dentro de listas y barras laterales, con el icono suelto y texto de apoyo.
 * Cada pieza recibe el tamaño como variante propia: el raíz no estila a sus hijos.
 */
import { style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const sizes = <S, M>(sm: S, md: M) => ({ size: { sm, md } });

export const root = recipe({
  base: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    width: '100%',
    color: vars.ink,
    textAlign: 'center',
  },
  variants: sizes(
    { gap: vars.gapRelated, padding: `${vars.insetPanel} ${vars.insetGroup}` },
    { gap: vars.gapGroup, padding: `${vars.space48} ${vars.insetWindow}` },
  ),
  defaultVariants: { size: 'md' },
});

export type EmptyStateVariants = NonNullable<RecipeVariants<typeof root>>;

export const mark = recipe({
  base: {
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'center',
  },
  variants: sizes(
    { color: vars.ink3 },
    // Ficha del icono: plano elevado con relieve, para que el hueco no se vea plano.
    {
      width: vars.space48,
      height: vars.space48,
      borderRadius: vars.radiusGroup,
      background: vars.bgElevated,
      boxShadow: `${vars.controlHighlight}, ${vars.shadowRaised}`,
      color: vars.ink2,
    },
  ),
  defaultVariants: { size: 'md' },
});

export const copy = recipe({
  base: { display: 'flex', flexDirection: 'column', alignItems: 'center' },
  variants: sizes(
    { gap: vars.space2, maxWidth: vars.measureNarrow },
    { gap: vars.space4, maxWidth: vars.measure },
  ),
  defaultVariants: { size: 'md' },
});

export const title = recipe({
  base: { margin: 0, color: vars.ink, textWrap: 'balance' },
  variants: sizes(
    { font: vars.typeControl, letterSpacing: vars.trackingControl },
    { font: vars.typeHeadline, letterSpacing: vars.trackingHeadline },
  ),
  defaultVariants: { size: 'md' },
});

export const text = recipe({
  base: { margin: 0, color: vars.ink2, textWrap: 'pretty' },
  variants: sizes(
    { font: vars.typeSupport, letterSpacing: vars.trackingSupport },
    { font: vars.typeBody, letterSpacing: vars.trackingBody },
  ),
  defaultVariants: { size: 'md' },
});

export const actions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapInline,
});
