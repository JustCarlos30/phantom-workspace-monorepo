/** Hueso: relleno neutro con un brillo lento que lo cruza. */
import { keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

/** Ancho de la última línea de un párrafo: más corta para que se lea como texto. Proporción, no token. */
const LAST_LINE = '62%';

const sheen = keyframes({ '60%, 100%': { transform: 'translateX(100%)' } });

export const skeleton = recipe({
  base: {
    position: 'relative',
    display: 'block',
    flex: 'none',
    overflow: 'hidden',
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '100%',
    background: vars.fill,
    '::after': {
      position: 'absolute',
      inset: 0,
      backgroundImage: `linear-gradient(90deg, transparent, ${vars.fillHover}, transparent)`,
      content: '""',
      transform: 'translateX(-100%)',
      animationName: sheen,
      animationDuration: vars.durationSweep,
      animationTimingFunction: vars.easeInOut,
      animationIterationCount: 'infinite',
      // Lee `--ph-motion-state`: un ancestro con `data-motion="paused"` lo detiene.
      animationPlayState: vars.motionState,
    },
    '@media': {
      // Con movimiento reducido el brillo desaparece: queda el hueso quieto.
      '(prefers-reduced-motion: reduce)': { selectors: { '&::after': { display: 'none', animation: 'none' } } },
    },
  },
  variants: {
    shape: {
      line: { height: vars.space12, borderRadius: vars.radiusMark },
      block: { height: vars.space48, borderRadius: vars.radiusControl },
      circle: { width: vars.sizeControl, height: vars.sizeControl, borderRadius: vars.radiusPill },
    },
    last: {
      true: { width: LAST_LINE },
      false: {},
    },
  },
  defaultVariants: { shape: 'line', last: false },
});

export type SkeletonVariants = NonNullable<RecipeVariants<typeof skeleton>>;

export const stack = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
});
