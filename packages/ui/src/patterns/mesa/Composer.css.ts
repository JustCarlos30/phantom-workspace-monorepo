/**
 * El campo de Phantom: en relleno, como el campo de una barra (Field variant="fill"). Dentro de lo que
 * flota no se abre un pozo: el relleno es translúcido (data-sheet) y deja ver el material.
 */
import { createVar, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

const shadow = createVar();
const itemRadius = createVar();

export const root = style({
  vars: { [shadow]: vars.sheetRelief },
  display: 'flex',
  flex: '1 1 0',
  alignItems: 'flex-end',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minWidth: vars.widthPopover,
  minHeight: vars.sizeControl,
  padding: `0 ${vars.space6} 0 ${vars.insetControl}`,
  borderRadius: `calc(${vars.sizeControl} / 2)`,
  background: vars.fill,
  boxShadow: shadow,
  selectors: {
    '&:focus-within': {
      vars: { [shadow]: `${vars.sheetRelief}, 0 0 0 ${vars.focusRingWidth} ${vars.focusRing}` },
    },
  },
});

/** Destino: a quién va lo que escribes. En tinta suave, sin color: no es un estado. */
export const target = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  height: vars.sizeControl,
  maxWidth: vars.measureBranch,
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const targetLabel = style({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** El botón de enviar, un tamaño menor que el campo: deja el mismo aire arriba, abajo y a la derecha. */
export const send = style({
  vars: { [vars.sizeControlSm]: vars.sizeControlXs },
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.space4,
  height: vars.sizeControl,
});

export const combo = style({
  display: 'flex',
  flex: '1 1 0',
  minWidth: 0,
});

export const input = style({
  flex: '1 1 auto',
  minWidth: 0,
  // El campo crece con lo escrito hasta ocho líneas; pasado el tope hay scroll, con la barra solo al pasar el puntero.
  // `field-sizing: content` también ensancharía el campo con el texto: el ancho lo manda la barra, no lo escrito.
  width: '100%',
  fieldSizing: 'content',
  maxHeight: `calc(8lh + ${vars.sizeControl} - 1lh)`,
  padding: `calc((${vars.sizeControl} - 1lh) / 2) 0`,
  border: 0,
  outline: 'none',
  resize: 'none',
  overflowY: 'auto',
  overflowWrap: 'anywhere',
  overscrollBehavior: 'contain',
  scrollbarWidth: 'thin',
  scrollbarColor: 'transparent transparent',
  background: 'transparent',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  selectors: {
    '&::placeholder': { color: vars.ink3 },
    // Vacío, el aviso va en una sola línea (con «…» si no cabe): partido en dos, field-sizing haría crecer el campo.
    '&:placeholder-shown': { overflowY: 'hidden', overflowX: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    // Escribiendo no asoma la barra: solo al pasar el puntero sin teclear.
    '&:hover:not(:focus)': { scrollbarColor: `${vars.borderStrong} transparent` },
  },
});

/** Las sugerencias no pasan del ancho de la barra: lo largo se recorta con puntos suspensivos. */
export const popover = style({
  boxSizing: 'border-box',
  width: 'var(--trigger-width)',
  maxWidth: 'var(--trigger-width)',
});

/** Los comandos de `/` salen hacia arriba, en vidrio. */
export const list = style({
  vars: { [itemRadius]: `calc(${vars.radiusGroup} - ${vars.insetMenu})` },
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  minWidth: 0,
  maxHeight: 'inherit',
  padding: vars.insetMenu,
  overflow: 'auto',
  outline: 'none',
});

export const item = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  borderRadius: itemRadius,
  outline: 'none',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  cursor: 'default',
  selectors: {
    '&[data-focused]': { background: vars.sheetHover },
    '&[data-pressed]': { background: vars.sheetPress },
  },
});

export const itemLabel = style({ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });

/** Lo que distingue una sugerencia de otra con el mismo nombre, y su clase. */
export const itemDetail = style({ color: vars.ink3, font: vars.typeSupport, whiteSpace: 'nowrap' });
