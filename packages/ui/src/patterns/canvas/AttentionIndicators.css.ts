import { style } from '@vanilla-extract/css';
import { glassFlat } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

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
  left: vars.space8,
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
