/** El marco y el control vienen de Field; aquí solo lo propio del campo de una línea. */
import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const control = style({
  selectors: {
    // Autorrelleno del navegador: conserva el plano hundido y la tinta en lugar del amarillo nativo.
    '&:autofill': {
      boxShadow: `inset 0 0 0 100vmax ${vars.well}`,
      WebkitTextFillColor: vars.ink,
      caretColor: vars.ink,
    },
    // Fuera los adornos nativos de los tipos de entrada: el campo solo lleva el icono del sistema.
    '&::-webkit-calendar-picker-indicator, &::-webkit-contacts-auto-fill-button': { display: 'none' },
  },
});
