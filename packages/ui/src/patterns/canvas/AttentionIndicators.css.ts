import { createVar, fallbackVar, style } from '@vanilla-extract/css';
import { glassFlat } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

/** Lo que tapa un instrumento por la izquierda (la barra de sesiones): el indicador se pone a su lado. */
export const occludeLeft = createVar();

export const root = style({
  position: 'absolute',
  inset: '0',
  pointerEvents: 'none',
});

/* Cada indicador es una cápsula de vidrio sin desenfoque (`glassFlat`) con un botón ghost dentro: el plano se
   mueve debajo y un backdrop-filter se recalcularía en cada fotograma. Aquí solo se coloca en el borde. */
export const slot = style([
  glassFlat,
  {
    position: 'absolute',
    display: 'flex',
    borderRadius: vars.radiusPill,
    pointerEvents: 'auto',
  },
]);

export const left = style({
  left: `calc(${vars.space8} + ${fallbackVar(occludeLeft, '0')})`,
  transform: 'translateY(-50%)',
});

export const right = style({
  right: vars.space8,
  transform: 'translateY(-50%)',
});

export const top = style({
  top: vars.space8,
  transform: 'translateX(-50%)',
});

export const bottom = style({
  bottom: vars.space8,
  transform: 'translateX(-50%)',
});

export const count = style({
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
});
