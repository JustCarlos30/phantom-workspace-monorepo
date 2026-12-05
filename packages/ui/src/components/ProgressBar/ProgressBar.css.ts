/**
 * Barra de avance y medidor. El tramo ocupa siempre la pista entera y se desplaza con `transform`
 * según `--progress` (0–1): el compositor lo anima sin recalcular el layout, como sí hacía `width`.
 */
import { createVar, keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { pausable } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Fracción completada, de 0 a 1. La fija el componente en línea. */
export const progress = createVar();

/** Parte de la pista que ocupa el tramo indeterminado. El recorrido del barrido se deriva de ella. */
const SWEEP_SPAN = 0.36;

/** Entra por la izquierda y sale por la derecha: el `translate` en % es del propio tramo. */
const sweep = keyframes({
  from: { transform: 'translateX(-100%)' },
  to: { transform: `translateX(calc(100% / ${SWEEP_SPAN}))` },
});

export const root = recipe({
  base: {
    display: 'flex',
    flexDirection: 'column',
    gap: vars.gapInline,
    boxSizing: 'border-box',
    width: '100%',
    minWidth: 0,
    color: vars.ink,
    font: vars.typeSupport,
    letterSpacing: vars.trackingSupport,
  },
  variants: { size: { sm: {}, md: {} } },
  defaultVariants: { size: 'md' },
});

export type ProgressVariants = NonNullable<RecipeVariants<typeof root>>;

export const head = style({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
  minWidth: 0,
});

export const label = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** El tono va en el icono y la cifra, además del tramo: nunca solo color. */
export const value = recipe({
  base: {
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    alignSelf: 'center',
    gap: vars.space4,
    marginLeft: 'auto',
    color: vars.ink2,
    fontVariantNumeric: 'tabular-nums',
  },
  variants: {
    tone: {
      neutral: {},
      attention: { color: vars.sysYellowText },
      danger: { color: vars.danger },
    },
  },
  defaultVariants: { tone: 'neutral' },
});

/** Pista hundida: el tramo va dentro del hueco, que lo recorta. */
export const track = style({
  position: 'relative',
  display: 'block',
  overflow: 'hidden',
  height: vars.space6,
  borderRadius: vars.radiusPill,
  background: vars.track,
  boxShadow: vars.wellShadow,
  selectors: { [`${root.classNames.variants.size.sm} &`]: { height: vars.space4 } },
});

const fillColor = createVar();

export const fill = recipe({
  base: {
    vars: { [fillColor]: vars.controlOn, [progress]: '0' },
    position: 'absolute',
    inset: 0,
    borderRadius: vars.radiusPill,
    background: fillColor,
    backgroundImage: vars.controlSheen,
    // El extremo derecho, redondo, marca el avance; el izquierdo queda fuera de la pista.
    transform: `translateX(calc((${progress} - 1) * 100%))`,
    transitionProperty: 'transform, background-color',
    transitionDuration: vars.durationFloat,
    transitionTimingFunction: vars.easeOut,
    '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
  },
  variants: {
    tone: {
      neutral: {},
      attention: { vars: { [fillColor]: vars.attention } },
      danger: { vars: { [fillColor]: vars.sysRed } },
    },
    /** Indeterminado: un tramo corto que barre la pista despacio. */
    indeterminate: {
      true: [
        pausable,
        {
          right: 'auto',
          width: `calc(100% * ${SWEEP_SPAN})`,
          animationName: sweep,
          animationDuration: vars.durationSweep,
          animationTimingFunction: vars.easeInOut,
          animationIterationCount: 'infinite',
          '@media': {
            // Con movimiento reducido el tramo se queda quieto y lleno, a media fuerza.
            '(prefers-reduced-motion: reduce)': {
              right: 0,
              width: 'auto',
              opacity: vars.disabledOpacity,
              transform: 'none',
              animation: 'none',
            },
          },
        },
      ],
      false: {},
    },
  },
  defaultVariants: { tone: 'neutral', indeterminate: false },
});
