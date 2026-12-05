import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../tokens/index.ts';

/** Caja cuadrada de icono en tres tamaños. La comparten Icon y Spinner. */
export const iconBox = recipe({
  base: { flex: 'none', width: vars.sizeIcon, height: vars.sizeIcon },
  variants: {
    size: {
      sm: { width: vars.sizeIconSm, height: vars.sizeIconSm },
      md: {},
      lg: { width: vars.sizeIconLg, height: vars.sizeIconLg },
    },
  },
  defaultVariants: { size: 'md' },
});

export type IconBoxVariants = NonNullable<RecipeVariants<typeof iconBox>>;
