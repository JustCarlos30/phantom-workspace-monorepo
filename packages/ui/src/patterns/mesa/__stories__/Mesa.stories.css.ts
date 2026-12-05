import { style } from '@vanilla-extract/css';
import { vars } from '../../../tokens/index.ts';

/** La ventana: el lienzo es la mesa y los instrumentos flotan encima, a un margen de la orilla. */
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

export const top = style({
  position: 'absolute',
  top: vars.insetFloat,
  left: '50%',
  zIndex: vars.zFloat,
  transform: 'translateX(-50%)',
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
  zIndex: vars.zFloat,
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars.gapGroup,
  transform: 'translateX(-50%)',
});

