import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';
import { AGENT_VIEWPORT } from '../../../shared/agent-browser';

/** La capa de las páginas de agente: sobre el lienzo y bajo los instrumentos; no recibe el puntero. */
export const layer = style({
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  pointerEvents: 'none',
});

/**
 * Una página, a su tamaño fijo. Aparcada no se ve ni se toca, pero sigue dentro de la ventana para que
 * Chromium la pinte (el agente la captura); el ancla de su nodo la lleva a su hueco y la enseña.
 */
export const holder = style({
  position: 'absolute',
  top: 0,
  left: 0,
  width: AGENT_VIEWPORT.width,
  height: AGENT_VIEWPORT.height,
  transformOrigin: '0 0',
  opacity: 0,
  pointerEvents: 'none',
  background: vars.surface,
});

globalStyle(`${holder}[data-shown]`, { opacity: 1, pointerEvents: 'auto' });

export const page = style({
  display: 'flex',
  width: '100%',
  height: '100%',
  border: 0,
});

/** El hueco del nodo donde se enseña la página. */
export const anchor = style({
  width: '100%',
  height: '100%',
});
