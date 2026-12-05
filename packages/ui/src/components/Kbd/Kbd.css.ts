/** Tecla o atajo. Cada tecla recibe sus variantes directamente; el grupo no estila a sus hijas. */
import { createVar } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const size = createVar();

/** Atajo: sus teclas en fila, pegadas. */
export const group = recipe({
  base: {
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    gap: vars.space4,
    font: 'inherit',
    verticalAlign: 'middle',
  },
  variants: {
    size: { sm: { gap: vars.space2 }, md: {} },
  },
  defaultVariants: { size: 'md' },
});

/** Tecla: plano elevado diminuto con relieve fino (brillo arriba, canto y sombra de contacto). */
export const key = recipe({
  base: {
    vars: { [size]: vars.space24 },
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    minWidth: size,
    height: size,
    padding: `0 ${vars.space6}`,
    borderRadius: vars.radiusMark,
    background: vars.bgElevated,
    boxShadow: `${vars.controlHighlight}, ${vars.controlEdge}, ${vars.controlShadow}`,
    color: vars.ink2,
    font: vars.typeCode,
    letterSpacing: vars.trackingCode,
    whiteSpace: 'nowrap',
    verticalAlign: 'middle',
  },
  variants: {
    size: {
      sm: { vars: { [size]: vars.space20 }, padding: `0 ${vars.space4}` },
      md: {},
    },
    variant: {
      key: {},
      /** Sin relieve: solo el texto del atajo, para ir dentro de un menú, un tooltip o un campo. */
      plain: {
        minWidth: 0,
        height: 'auto',
        padding: 0,
        borderRadius: 0,
        background: 'transparent',
        boxShadow: 'none',
        color: vars.ink3,
        lineHeight: 'inherit',
      },
    },
  },
  defaultVariants: { size: 'md', variant: 'key' },
});

export type KbdVariants = NonNullable<RecipeVariants<typeof key>>;
