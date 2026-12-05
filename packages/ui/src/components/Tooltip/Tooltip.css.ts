/**
 * Vidrio oscuro en los dos temas: el fondo es el suyo propio y el elemento lleva data-theme="dark" para que
 * tinta, borde y brillo salgan del oscuro. Más opaco que el vidrio de un menú: el texto micro se lee sobre
 * cualquier fondo. El desenfoque es el compartido (`glassFilter`).
 */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glassFilter } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';
import { floatMotion } from '../Popover/Popover.css';

/** Origen de la escala cuando React Aria no publica el punto de anclaje. */
const origin = createVar();

export const tooltip = recipe({
  base: [
    glassFilter,
    floatMotion,
    {
      vars: { [origin]: 'center' },
      display: 'inline-flex',
      alignItems: 'center',
      gap: vars.gapRelated,
      boxSizing: 'border-box',
      maxWidth: vars.widthTooltip,
      padding: `${vars.space4} ${vars.space8}`,
      border: `${vars.line} solid ${vars.border}`,
      borderRadius: vars.radiusMark,
      outline: 'none',
      background: vars.tooltipBg,
      boxShadow: `${vars.glassHighlight}, ${vars.shadowFloat}`,
      color: vars.ink,
      font: vars.typeMicro,
      letterSpacing: vars.trackingMicro,
      transformOrigin: `var(--trigger-anchor-point, ${origin})`,
      selectors: {
        '&[data-placement="top"]': { vars: { [origin]: 'bottom center' } },
        '&[data-placement="bottom"]': { vars: { [origin]: 'top center' } },
        '&[data-placement="left"]': { vars: { [origin]: 'center right' } },
        '&[data-placement="right"]': { vars: { [origin]: 'center left' } },
      },
    },
  ],
  variants: {
    tone: {
      neutral: {},
      /** Sobre Phantom, la etiqueta es de su material: el índigo de Titi, un paso más claro porque flota encima. */
      titi: { background: `color-mix(in oklab, ${vars.ink} 9%, ${vars.satinTiti})` },
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export type TooltipVariants = NonNullable<RecipeVariants<typeof tooltip>>;

export const text = style({ minWidth: 0 });
