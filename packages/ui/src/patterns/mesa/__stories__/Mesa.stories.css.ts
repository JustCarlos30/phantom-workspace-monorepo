import { style } from '@vanilla-extract/css';
import { vars } from '../../../tokens/index.ts';

/** La ventana: el lienzo es la mesa y los instrumentos flotan encima, a un margen de la orilla. */
/** Donde acaba la barra lateral (abierta o contraída), con su margen a la orilla. */
const railEdge = `calc(${vars.widthSidebar} + ${vars.insetFloat} * 2)`;
const railEdgeCollapsed = `calc(${vars.widthRail} + ${vars.insetFloat} * 2)`;

export const mesa = style({
  position: 'relative',
  height: '100vh',
  overflow: 'hidden',
});

export const table = style({
  position: 'absolute',
  inset: 0,
  minHeight: 0,
  transition: `filter ${vars.durationFloat} ${vars.easeOut}`,
  selectors: {
    // Con barra lateral, el lienzo empieza donde acaba ella: «Ajustar» encuadra lo que se ve, no lo que tapa.
    [`${mesa}[data-rail="open"] &`]: { left: railEdge },
    [`${mesa}[data-rail="collapsed"] &`]: { left: railEdgeCollapsed },
    // Con el remolino entero, el lienzo cede: se apaga un punto y la luz pasa por encima. Con el canto no hace falta.
    [`${mesa}[data-listening="vortex"] &`]: {
      filter: 'brightness(0.7)',
    },
  },
});

/** Centrada en el lienzo, no en la ventana: con barra lateral, el centro se corre la mitad de ella. */
export const top = style({
  position: 'absolute',
  top: vars.insetFloat,
  left: '50%',
  zIndex: vars.zFloat,
  transform: 'translateX(-50%)',
  selectors: {
    [`${mesa}[data-rail="open"] &`]: { left: `calc(50% + ${railEdge} / 2)` },
    [`${mesa}[data-rail="collapsed"] &`]: { left: `calc(50% + ${railEdgeCollapsed} / 2)` },
  },
});

/** La barra del lienzo, en la esquina de abajo a la derecha (Figma, Miro): lejos del centro de mandos. */
export const tools = style({
  position: 'absolute',
  right: vars.insetFloat,
  bottom: vars.insetFloat,
  zIndex: vars.zFloat,
});

/*
 * El centro de mandos: Phantom (pedir, lo que te necesita) y el dock (crear) conviven abajo, en el centro,
 * a la misma altura y separados como dos grupos. Phantom crece hacia arriba; el dock no se mueve.
 */
export const command = style({
  position: 'absolute',
  bottom: vars.insetFloat,
  // Centrado en la ventana, no en el lienzo: corrido con la barra lateral, el dock pisaba la barra del lienzo.
  left: '50%',
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars.gapGroup,
  transform: 'translateX(-50%)',
});


/**
 * La barra lateral: quién trabaja, qué te espera y qué hay en el mapa. Flota a la izquierda y mide lo que
 * lleva (hasta el alto de la ventana): sin un hueco muerto entre las secciones y el uso.
 */
export const rail = style({
  position: 'absolute',
  top: vars.insetFloat,
  bottom: vars.insetFloat,
  left: vars.insetFloat,
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'flex-start',
  pointerEvents: 'none',
});

/** La barra recupera el puntero; el contenedor (toda la altura) no tapa el lienzo. */
export const railInner = style({ pointerEvents: 'auto' });
