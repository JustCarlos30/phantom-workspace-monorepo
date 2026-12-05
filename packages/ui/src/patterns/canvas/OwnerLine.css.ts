import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const showFrames = keyframes({
  'from': {
    opacity: '0',
  },
});

/* Línea de un objeto a su sesión: trazo de arista, en tinta 3 al pasar y en el color del proyecto al
   seleccionar. Aparece con un fundido corto; con movimiento reducido, de golpe. */
export const line = style({
  position: 'absolute',
  zIndex: '0',
  overflow: 'visible',
  pointerEvents: 'none',
  animation: `${showFrames} ${vars.durationControl} ${vars.easeOut} both`,
});

globalStyle(`${line} line`, {
  stroke: 'var(--ph-canvas-edge-color)',
  strokeWidth: 'var(--ph-canvas-edge-width)',
  strokeLinecap: 'round',
});

globalStyle(`${line} circle`, {
  fill: 'var(--ph-canvas-edge-color)',
});

globalStyle(`${line}[data-mode="selected"] line`, {
  stroke: vars.tint,
});

globalStyle(`${line}[data-mode="selected"] circle`, {
  fill: vars.tint,
});

globalStyle(`${line}`, {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
  },
});
