/**
 * Movimiento compartido.
 * - `pausable`: toda animación infinita lee `--ph-motion-state`, así un ancestro con
 *   `data-motion="paused"` (lienzo fuera de vista, ventana oculta) la detiene sin tocar su interior.
 * - Keyframes comunes (antes repetidos en cuatro patrones).
 */
import { keyframes, style } from '@vanilla-extract/css';
import { vars } from '../tokens/index.ts';

export const pausable = style({ animationPlayState: vars.motionState });

/** Velo que aparece (fondos de hojas y diálogos). */
export const veilIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

/** Lo que entra desde abajo, un poco. */
export const rise = keyframes({
  from: { opacity: 0, transform: `translateY(${vars.floatOffset})` },
  to: { opacity: 1, transform: 'none' },
});

/** Respiro lento de lo que está vivo. */
export const breathe = keyframes({ '0%, 100%': { opacity: 1 }, '50%': { opacity: 0.55 } });

/** Giro continuo (spinners). */
export const spin = keyframes({ to: { transform: 'rotate(1turn)' } });
