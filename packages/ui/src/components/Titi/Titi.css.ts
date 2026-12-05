/**
 * Titi. Rendimiento: la sombra (`--ph-titi-shadow`, dos drop-shadow) va solo en el SVG del cuerpo,
 * que nunca cambia por dentro. La cara es otro SVG encima y el parpadeo transforma ese elemento
 * entero, así el compositor lo anima sin repintar el filtro en cada frame. El flote mueve la figura
 * completa, también solo con `transform`.
 */
import { createVar, keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { pausable } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

const size = createVar();

/** Escala vertical de los ojos en el cierre del parpadeo. Forma del gesto, no valor de tema. */
const BLINK_CLOSED = 0.1;

const drift = keyframes({ '50%': { transform: `translateY(calc(${vars.titiDrift} * -1))` } });

const blink = keyframes({
  '0%, 94%, 100%': { transform: 'scaleY(1)' },
  '97%': { transform: `scaleY(${BLINK_CLOSED})` },
});

export const root = recipe({
  base: {
    vars: { [size]: vars.sizeTitiMd },
    position: 'relative',
    display: 'inline-flex',
    flex: 'none',
    width: size,
    aspectRatio: '1',
    verticalAlign: 'middle',
  },
  variants: {
    size: {
      sm: { vars: { [size]: vars.sizeTitiSm } },
      md: {},
      lg: { vars: { [size]: vars.sizeTitiLg } },
      xl: { vars: { [size]: vars.sizeTitiXl } },
    },
  },
  defaultVariants: { size: 'md' },
});

export type TitiVariants = NonNullable<RecipeVariants<typeof root>>;

const drifting = {
  animationName: drift,
  animationDuration: vars.durationDrift,
  animationTimingFunction: vars.easeInOut,
  animationIterationCount: 'infinite',
} as const;

/** Cuerpo y cara juntos: lo que flota. */
export const figure = style([
  pausable,
  {
    position: 'relative',
    display: 'block',
    width: '100%',
    height: '100%',
    selectors: {
      // En pausa: Titi se aparta un poco, sin perder su forma.
      [`${root.classNames.base}[data-mood="paused"] &`]: { opacity: vars.pressDim },
    },
    '@media': {
      // Trabajando flota; la primera pantalla respira aunque no haya agente. Nada con movimiento reducido.
      '(prefers-reduced-motion: no-preference)': {
        selectors: {
          [`${root.classNames.base}[data-live] &`]: drifting,
          [`${root.classNames.variants.size.xl}[data-mood="idle"] &`]: drifting,
        },
      },
    },
  },
]);

const layer = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  overflow: 'visible',
} as const;

/** Silueta con su sombra. Estática: el filtro se rasteriza una vez. */
export const body = style({
  ...layer,
  fill: vars.titiBody,
  stroke: vars.titiEdge,
  strokeWidth: '2',
  filter: vars.titiShadow,
});

/** Ojos. El origen del parpadeo (centro de los ojos de cada ánimo) llega en línea. */
export const face = style([
  pausable,
  {
    ...layer,
    fill: vars.titiEyes,
    '@media': {
      '(prefers-reduced-motion: no-preference)': {
        selectors: {
          [`${root.classNames.base}[data-live] &`]: {
            animationName: blink,
            animationDuration: vars.durationBlink,
            animationTimingFunction: vars.easeInOut,
            animationIterationCount: 'infinite',
          },
        },
      },
    },
  },
]);

/** El punto va arriba a la derecha, sobre el hombro. */
export const dot = style({
  position: 'absolute',
  top: 0,
  right: 0,
  selectors: {
    [`${root.classNames.variants.size.lg} &`]: { top: vars.titiDotInset, right: vars.titiDotInset },
  },
});
