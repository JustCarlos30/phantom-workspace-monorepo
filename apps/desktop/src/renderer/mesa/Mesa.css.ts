import { style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** La ventana: el lienzo es la mesa y los instrumentos flotan encima, a un margen de la orilla. */
/** Donde acaba la barra lateral (abierta o contraída), con su margen a la orilla. */
const railEdge = `calc(${vars.widthNav} + ${vars.insetFloat} * 2)`;
const railEdgeCollapsed = `calc(${vars.widthRail} + ${vars.insetFloat} * 2)`;
/** Lo que ocupa la barra del lienzo a la derecha: el ancho del minimapa (tres cuartos de menú) y su margen. */
const toolsEdge = `calc(${vars.widthMenu} * 0.75 + ${vars.insetFloat} * 2)`;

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
  left: '50%',
  selectors: {
    // Con barra lateral, centrado en el hueco libre entre ella y la barra del lienzo (la de la derecha, que
    // mide lo que el minimapa): centrado en la ventana quedaba bajo la barra, y en el lienzo pisaba la otra.
    [`${mesa}[data-rail="open"] &`]: { left: `calc(${railEdge} + (100% - ${railEdge} - ${toolsEdge}) / 2)` },
    [`${mesa}[data-rail="collapsed"] &`]: { left: `calc(${railEdgeCollapsed} + (100% - ${railEdgeCollapsed} - ${toolsEdge}) / 2)` },
  },
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars.gapGroup,
  transform: 'translateX(-50%)',
});



/**
 * La barra lateral: el centro de navegación (quién trabaja, qué te espera y qué hay en el mapa). Flota a la
 * izquierda a toda la altura, con su canto, como los paneles de Figma. El lienzo sigue debajo de toda la
 * ventana (en el margen se ve el lienzo, no el fondo) y la mesa le dice cuánto tapa (`occludeLeft`).
 */
export const rail = style({
  position: 'absolute',
  top: vars.insetFloat,
  bottom: vars.insetFloat,
  left: vars.insetFloat,
  zIndex: vars.zFloat,
  display: 'flex',
  pointerEvents: 'none',
});

/** La barra recupera el puntero; el contenedor (toda la altura) no tapa el lienzo. */
export const railInner = style({ pointerEvents: 'auto' });
export const connection = style({ position: 'absolute', top: `calc(${vars.insetFloat} + ${vars.sizeControlLg})`, right: vars.insetFloat, zIndex: vars.zFloat, maxWidth: vars.widthMenu });
