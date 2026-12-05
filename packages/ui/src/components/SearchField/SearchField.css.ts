/** El marco y el control vienen de Field; aquí la lupa, el atajo y el botón de limpiar. */
import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';
import { fieldHeight } from '../Field/Field.css';

export const root = style({});

/** El aspa (IconButton `xs`) queda centrada en vertical: el mismo aire arriba, abajo y a la derecha. */
export const frame = style({
  paddingInlineEnd: `calc((${fieldHeight} - ${vars.sizeControlXs}) / 2)`,
});

export const input = style({
  selectors: {
    // Fuera el aspa nativa de WebKit: el botón de limpiar es el del sistema.
    '&::-webkit-search-cancel-button, &::-webkit-search-decoration': { appearance: 'none' },
  },
});

/** El atajo es un Kbd `plain`; aquí solo su sitio en el marco y cuándo se ve. */
export const shortcut = style({
  marginInlineEnd: vars.space6,
  selectors: {
    // Con texto, el botón ocupa el sitio del atajo; vacío, al revés.
    [`${root}:not([data-empty]) &`]: { display: 'none' },
    [`${root}[data-disabled] &`]: { color: vars.inkDisabled },
    // Sobre vidrio, lo secundario sube un paso de tinta (el marco publica su material en data-variant).
    '[data-variant="glass"] > &': { color: vars.ink2 },
  },
});

/** Cuándo se ve el botón de limpiar. Su forma es la de IconButton `xs`, sin tocar su interior. */
export const clear = style({
  selectors: {
    [`${root}[data-empty] &, ${root}[data-disabled] &, ${root}[data-readonly] &`]: { display: 'none' },
  },
});
