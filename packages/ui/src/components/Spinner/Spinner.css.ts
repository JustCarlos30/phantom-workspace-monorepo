/** Giro lento de actividad. El tamaño sale de `iconBox` (el mismo que Icon) y el giro de `spin`. */
import { style } from '@vanilla-extract/css';
import { pausable, spin } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Opacidad de la pista bajo el arco. Sin token: es proporción del dibujo, no valor de tema. */
const TRACK_OPACITY = 0.25;

export const root = style([
  pausable,
  {
    '@media': {
      '(prefers-reduced-motion: no-preference)': {
        animationName: spin,
        animationDuration: vars.durationSpin,
        animationTimingFunction: 'linear',
        animationIterationCount: 'infinite',
      },
    },
  },
]);

export const track = style({ opacity: TRACK_OPACITY });
