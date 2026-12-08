import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** El hueco de una sesión en el plano: la mesa la mueve y la redimensiona; el nodo lo llena. */
export const session = style({
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
});

/* La sesión que se mueve pasa por delante de sus vecinas. */
globalStyle(`${session}[data-dragging]`, { zIndex: vars.zRaised, willChange: 'transform' });

/* La cabecera es el asa: se arrastra, no se selecciona su texto. */
globalStyle(`${session}[data-movable] header`, { cursor: 'grab', userSelect: 'none' });
globalStyle(`${session}[data-dragging] header`, { cursor: 'grabbing' });

/** Asa de tamaño, en la esquina de abajo a la derecha: la misma de los objetos del lienzo. */
export const resize = style({
  position: 'absolute',
  right: 0,
  bottom: 0,
  zIndex: vars.zRaised,
  /* Pequeña: en esa esquina vive el botón de enviar del campo de la sesión. */
  width: vars.space12,
  height: vars.space12,
  cursor: 'nwse-resize',
  touchAction: 'none',
  '::after': {
    content: '""',
    position: 'absolute',
    right: vars.space2,
    bottom: vars.space2,
    width: vars.space8,
    height: vars.space8,
    borderRight: `var(--ph-canvas-line-width) solid ${vars.ink3}`,
    borderBottom: `var(--ph-canvas-line-width) solid ${vars.ink3}`,
    opacity: 0,
    transition: `opacity ${vars.durationControl} ${vars.easeOut}`,
  },
  selectors: {
    [`${session}:hover &::after, &:focus-visible::after`]: { opacity: 1 },
  },
});
