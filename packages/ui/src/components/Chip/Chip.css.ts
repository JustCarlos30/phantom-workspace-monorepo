/** Etiqueta compacta. El vidrio toma el desenfoque compartido (`glassFilter`). */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glassFilter } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

const relief = createVar();

export const chip = recipe({
  base: {
    vars: { [relief]: `${vars.controlHighlight}, ${vars.controlEdge}` },
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    gap: vars.space6,
    boxSizing: 'border-box',
    maxWidth: '100%',
    height: vars.space24,
    padding: `0 ${vars.insetRow}`,
    borderRadius: vars.radiusPill,
    background: vars.fill,
    boxShadow: relief,
    color: vars.ink,
    font: vars.typeMicro,
    letterSpacing: vars.trackingMicro,
    whiteSpace: 'nowrap',
  },
  variants: {
    variant: {
      fill: {},
      /** Dato secundario sobre una superficie ya rellena. */
      outline: {
        vars: { [relief]: `inset 0 0 0 ${vars.line} ${vars.borderStrong}` },
        background: 'transparent',
        color: vars.ink2,
      },
      /** Filtro o elección activa, en el color del proyecto. */
      tinted: {
        vars: { [relief]: vars.controlHighlight },
        background: vars.tintSoft,
        color: vars.tint,
      },
      /** Sobre lo que flota o encima de contenido. */
      glass: [
        glassFilter,
        {
          vars: { [relief]: `${vars.glassHighlight}, ${vars.controlEdge}` },
          background: vars.glassBg,
        },
      ],
    },
    dismissible: {
      true: { paddingRight: vars.space2 },
      false: {},
    },
  },
  defaultVariants: { variant: 'fill', dismissible: false },
});

export type ChipVariants = NonNullable<RecipeVariants<typeof chip>>;

export const label = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

export const dismiss = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  width: vars.space20,
  height: vars.space20,
  padding: 0,
  border: 0,
  borderRadius: vars.radiusPill,
  outline: 'none',
  background: 'transparent',
  color: vars.ink2,
  cursor: 'pointer',
  transitionProperty: 'background-color, color',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered]': { background: vars.fillHover, color: vars.ink },
    '&[data-pressed]': { background: vars.fillPress, transition: 'none' },
    '&[data-focus-visible]': { outline: `${vars.focusRingWidth} solid ${vars.focusRing}` },
  },
});
