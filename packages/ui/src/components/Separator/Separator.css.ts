/** Línea de un píxel físico de la interfaz, sin margen propio: separa el gap del contenedor. */
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

export const separator = recipe({
  base: {
    flex: 'none',
    boxSizing: 'border-box',
    width: '100%',
    height: vars.line,
    margin: 0,
    border: 0,
    background: vars.border,
  },
  variants: {
    orientation: {
      horizontal: {},
      /** Se estira al alto de la fila flex o grid que la contiene. */
      vertical: { alignSelf: 'stretch', width: vars.line, height: 'auto', minHeight: vars.sizeIcon },
    },
    tone: {
      default: {},
      strong: { background: vars.borderStrong },
    },
  },
  defaultVariants: { orientation: 'horizontal', tone: 'default' },
});

export type SeparatorVariants = NonNullable<RecipeVariants<typeof separator>>;
