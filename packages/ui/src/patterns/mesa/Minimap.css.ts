/**
 * Minimapa: una ventana hundida dentro del instrumento que lo lleva. El plano en pequeño, opaco como el
 * contenido; lo que flota es el instrumento, no el mapa. Sin token propio de tamaño: mide lo que un menú
 * (widthMenu) en proporción 3:2, la misma que usa el componente para encuadrar.
 *
 * Posición sin React: cada pieza lleva su caja en coordenadas del plano (`itemX`…) y la superficie lleva
 * el encuadre (`frameX`…) y la vista (`viewX`…), que el componente escribe por DOM en cada fotograma.
 * El CSS hace la cuenta; un pan no re-renderiza nada.
 */
import { createVar, globalStyle, style, styleVariants } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const itemX = createVar();
export const itemY = createVar();
export const itemW = createVar();
export const itemH = createVar();
export const frameX = createVar();
export const frameY = createVar();
export const frameW = createVar();
export const frameH = createVar();
export const viewX = createVar();
export const viewY = createVar();
export const viewW = createVar();
export const viewH = createVar();

const tone = createVar();

/** De coordenada del plano a porcentaje de la superficie. */
const along = (value: string, origin: string, size: string) => `calc((${value} - ${origin}) / ${size} * 100%)`;
const span = (value: string, size: string) => `calc(${value} / ${size} * 100%)`;

export const root = style({
  boxSizing: 'border-box',
  // Tres cuartos de un menú: basta para orientarse y no tapa nodos.
  width: `calc(${vars.widthMenu} * 0.75)`,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: vars.well,
  boxShadow: vars.wellShadow,
  selectors: {
    '&:focus-visible': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.space2,
    },
  },
});

export const hint = style({
  position: 'absolute',
  width: vars.line,
  height: vars.line,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

export const surface = style({
  position: 'relative',
  aspectRatio: '3 / 2',
  overflow: 'hidden',
  borderRadius: 'inherit',
  cursor: 'pointer',
  touchAction: 'none',
});

/** Pieza: caja neutra (o en el color de su proyecto, si se pide). Mínimo visible aunque el plano sea enorme. */
export const item = style({
  vars: { [tone]: vars.ink3 },
  position: 'absolute',
  left: along(itemX, frameX, frameW),
  top: along(itemY, frameY, frameH),
  width: span(itemW, frameW),
  height: span(itemH, frameH),
  boxSizing: 'border-box',
  minWidth: vars.space4,
  minHeight: vars.space4,
  borderRadius: vars.space2,
  containerType: 'size',
  selectors: {
    // Sesión: llena. Es lo que se mueve en la mesa; se reconoce de lejos.
    '&[data-kind="session"]': { background: `color-mix(in oklab, ${tone} 58%, transparent)` },
    // Objeto (navegador, nota, terminal suelta): contorno con un velo del mismo color.
    '&[data-kind="object"]': {
      border: `${vars.line} solid color-mix(in oklab, ${tone} 80%, transparent)`,
      background: `color-mix(in oklab, ${tone} 16%, transparent)`,
    },
  },
});

/** Color de cada proyecto. */
export const itemTone = styleVariants({
  blue: { vars: { [tone]: vars.sysBlue } },
  purple: { vars: { [tone]: vars.sysPurple } },
  pink: { vars: { [tone]: vars.sysPink } },
  red: { vars: { [tone]: vars.sysRed } },
  orange: { vars: { [tone]: vars.sysOrange } },
  yellow: { vars: { [tone]: vars.sysYellow } },
  green: { vars: { [tone]: vars.sysGreen } },
  cyan: { vars: { [tone]: vars.sysCyan } },
});

/* El estado, en la esquina: color fuerte en lo pequeño. Un canto del pozo lo separa de la caja. Con
   muchas piezas el punto encoge con su caja (nunca más de la mitad del lado menor) para no taparla. */
export const dot = style({});
globalStyle(`${item} ${dot}`, {
  position: 'absolute',
  top: 0,
  right: 0,
  // La mitad del punto de estado: en un mapa de 180 px el punto entero tapaba la pieza.
  width: `min(calc(${vars.sizeDot} / 2), 50cqmin)`,
  height: `min(calc(${vars.sizeDot} / 2), 50cqmin)`,
  outline: `${vars.line} solid ${vars.well}`,
  transform: 'translate(40%, -40%)',
});

/** Lo que ves: el marco en tinta con un relleno que lo aclara sobre el pozo. Oculto hasta que hay vista. */
export const view = style({
  position: 'absolute',
  left: along(viewX, frameX, frameW),
  top: along(viewY, frameY, frameH),
  width: span(viewW, frameW),
  height: span(viewH, frameH),
  boxSizing: 'border-box',
  border: `calc(${vars.line} * 1.5) solid ${vars.ink2}`,
  borderRadius: vars.space2,
  background: vars.fill,
  pointerEvents: 'none',
  selectors: { '&:not([data-ready])': { display: 'none' } },
});
