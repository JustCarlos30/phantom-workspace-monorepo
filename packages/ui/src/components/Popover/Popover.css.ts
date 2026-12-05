/**
 * Plano flotante: el vidrio compartido (`glass`: borde fino, brillo superior y sombra larga) con el radio de
 * grupo. Solo lo que flota lo lleva. Las entradas y salidas de lo flotante (Tooltip, Dialog) salen de aquí.
 */
import { keyframes, style } from '@vanilla-extract/css';
import { glass } from '../../internal/materials.css';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Nace de su origen con una escala leve. */
export const floatIn = keyframes({ from: { opacity: 0, transform: `scale(${vars.scaleIn})` } });

/** Se va encogiendo un poco; más rápido de lo que entra. */
export const floatOut = keyframes({ to: { opacity: 0, transform: `scale(${vars.scaleOut})` } });

/** Salida solo de opacidad: la pareja de `veilIn` con movimiento reducido. */
export const fadeOut = keyframes({ to: { opacity: 0 } });

/**
 * Entrada con rebote leve y salida rápida según los `data-entering`/`data-exiting` de React Aria.
 * Con movimiento reducido, solo opacidad.
 */
export const floatMotion = style({
  selectors: {
    '&[data-entering]': { animation: `${floatIn} ${vars.durationFloat} ${vars.easeSpring}` },
    '&[data-exiting]': { animation: `${floatOut} ${vars.durationExit} ${vars.easeInOut} forwards` },
  },
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      selectors: {
        '&[data-entering]': { animationName: veilIn },
        '&[data-exiting]': { animationName: fadeOut },
      },
    },
  },
});

export const surface = style([
  glass,
  floatMotion,
  {
    boxSizing: 'border-box',
    maxWidth: `calc(100vw - ${vars.insetWindow})`,
    borderRadius: vars.radiusGroup,
    outline: 'none',
    color: vars.ink,
    font: vars.typeBody,
    letterSpacing: vars.trackingBody,
    transformOrigin: 'var(--trigger-anchor-point)',
  },
]);

/** Versión fija para especímenes: ocupa su sitio en el flujo. */
export const fixed = style({ width: 'fit-content', minWidth: 0 });

export const body = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  boxSizing: 'border-box',
  maxWidth: vars.widthPopover,
  maxHeight: 'inherit',
  padding: vars.insetGroup,
  overflow: 'auto',
  borderRadius: 'inherit',
  outline: 'none',
});
