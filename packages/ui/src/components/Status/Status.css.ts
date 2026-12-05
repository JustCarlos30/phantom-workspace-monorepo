/**
 * Estado de proceso: punto vivo más su palabra.
 * `dotColor` y `dotHaloShadow` se exportan para que Badge pinte el mismo halo sin copiarlo.
 */
import { createVar, keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { pausable } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Color del punto. Badge lo fija en su variante `dot`. */
export const dotColor = createVar();

/** Halo suave del color del punto: se lee como luz, no como mancha. */
export const dotHaloShadow = `0 0 0 ${vars.space2} color-mix(in oklab, ${dotColor} ${vars.dotHalo}, transparent)`;

/** Opacidad en el valle del pulso. Sin token propio: es la forma del pulso, no un valor de tema. */
const PULSE_DIM = 0.35;

const pulse = keyframes({ '50%': { opacity: PULSE_DIM } });

export const root = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  whiteSpace: 'nowrap',
});

export const check = style({ color: vars.ink2 });

export const error = style({ color: vars.sysRed });

const lit = (color: string) => ({ vars: { [dotColor]: color }, boxShadow: dotHaloShadow });

export const dot = recipe({
  base: {
    vars: { [dotColor]: vars.ink3 },
    flex: 'none',
    width: vars.sizeDot,
    height: vars.sizeDot,
    borderRadius: vars.radiusPill,
    background: dotColor,
  },
  variants: {
    status: {
      working: lit(vars.working),
      attention: lit(vars.attention),
      error: lit(vars.sysRed),
      done: {},
      paused: {},
    },
    /** Pulso lento. Lee `--ph-motion-state`: un ancestro con `data-motion="paused"` lo detiene. */
    live: {
      true: [
        pausable,
        {
          '@media': {
            '(prefers-reduced-motion: no-preference)': {
              animationName: pulse,
              animationDuration: vars.durationPulse,
              animationTimingFunction: vars.easeInOut,
              animationIterationCount: 'infinite',
            },
          },
        },
      ],
      false: {},
    },
  },
  defaultVariants: { live: false },
});

export type DotVariants = NonNullable<RecipeVariants<typeof dot>>;
