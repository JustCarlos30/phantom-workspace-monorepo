/** Marca de proyecto: la carpeta lleva el color del proyecto en el trazo; sin fondo. */
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

export const projectMark = recipe({
  base: {
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    width: vars.sizeIconLg,
    height: vars.sizeIconLg,
    color: vars.tint,
  },
  variants: {
    size: {
      sm: { width: vars.sizeIcon, height: vars.sizeIcon },
      md: {},
    },
    tone: {
      blue: { color: vars.sysBlue },
      purple: { color: vars.sysPurple },
      pink: { color: vars.sysPink },
      red: { color: vars.sysRed },
      orange: { color: vars.sysOrange },
      yellow: { color: vars.sysYellow },
      green: { color: vars.sysGreen },
      cyan: { color: vars.sysCyan },
    },
  },
  defaultVariants: { size: 'md' },
});

export type ProjectMarkVariants = NonNullable<RecipeVariants<typeof projectMark>>;
