/**
 * Lienzo (patrón Canvas, ENGINE.md): medidas del plano, rejilla, aristas, regiones, grupos y movimiento.
 * El texto de mid y far va en unidades del plano para leerse aunque la cámara esté lejos.
 */

import { group, themed } from './define.ts';

/** Fijos: medidas y movimiento del plano. */
export const canvas = group('canvas', 'root', {
  'canvas-line-width': { value: 'var(--ph-line)', description: 'Grosor de línea: borde de nodo, marco de región y líneas de rejilla.' },
  'canvas-node-width': { value: '280px', description: 'Ancho de un nodo de tarea. Debe coincidir con NODE_WIDTH de layout.ts.' },
  'canvas-grid-size': { value: 'var(--ph-space-24)', description: 'Rejilla: separación a zoom 1, radio del punto y grosor de línea (en pantalla).' },
  'canvas-grid-dot': { value: '1px' },
  'canvas-grid-line': { value: 'var(--ph-canvas-line-width)' },
  'canvas-edge-width': { value: '1.5px', description: 'Aristas de dependencia: la flecha escala con el grosor.' },
  'canvas-far-title-size': { value: '28px', description: 'Detalle far: texto en unidades del plano, legible (≥ micro) desde z = 0,5.' },
  'canvas-far-title-line-height': { value: '36px' },
  'canvas-far-support-size': { value: '22px' },
  'canvas-far-support-line-height': { value: '28px' },
  'canvas-session-width': { value: '520px', description: 'Nodo de sesión: su caja no cambia entre bandas. Debe coincidir con SESSION_NODE_SIZE.' },
  'canvas-session-height': { value: '600px' },
  'canvas-mid-title-size': { value: '26px', description: 'Detalle mid: texto en unidades del plano, legible (≥ micro) desde z = 0,6.' },
  'canvas-mid-title-line-height': { value: '32px' },
  'canvas-mid-text-size': { value: '20px' },
  'canvas-mid-text-line-height': { value: '28px' },
  'canvas-mid-mark': { value: '12px', description: 'Marcas de estado y controles a la escala del plano en mid y far.' },
  'canvas-far-mark': { value: '16px' },
  'canvas-mid-control': { value: '44px' },
  'canvas-far-control': { value: '60px' },
  'canvas-motion-scale': { value: '1', description: 'Movimiento de cámara. El motor los lee con getComputedStyle al empezar un gesto. scale multiplica las duraciones; 0 = instantáneo.' },
  'canvas-motion-fly': { value: '480ms' },
  'canvas-motion-zoom': { value: '90ms' },
  'canvas-motion-inertia': { value: '325ms' },
  'canvas-motion-band': { value: 'var(--ph-duration-control)', description: 'Fundido al cambiar de banda de detalle.' },
  'canvas-group-head-height': { value: '136px', description: 'Grupo (la misión dibujada). Medidas en unidades del plano: deben seguir a group.ts (GROUP_HEAD_HEIGHT y GROUP_CHIP_SIZE). Lejos, el título del grupo es el rótulo del mapa: va más grande que el de un nodo porque el grupo se lee desde más lejos.' },
  'canvas-group-chip-width': { value: '520px' },
  'canvas-group-chip-height': { value: '128px' },
  'canvas-group-stroke-width': { value: '1.5px' },
  'canvas-group-swatch': { value: '14px' },
  'canvas-group-mid-swatch': { value: '22px' },
  'canvas-group-far-swatch': { value: '32px' },
  'canvas-group-mid-title-size': { value: '32px' },
  'canvas-group-mid-title-line-height': { value: '36px' },
  'canvas-group-mid-text-size': { value: '22px' },
  'canvas-group-mid-text-line-height': { value: '28px' },
  'canvas-group-far-title-size': { value: '48px' },
  'canvas-group-far-title-line-height': { value: '56px' },
  'canvas-group-far-text-size': { value: '28px' },
  'canvas-group-far-text-line-height': { value: '36px' },
});

/** Derivados del ambiente y del tema: rejilla, aristas y regiones. */
export const canvasAmbient = group('canvas', 'ambient', {
  'canvas-grid-color': { value: 'var(--ph-border-strong)', description: 'Puntos y líneas de la rejilla.' },
  'canvas-edge-color': { value: 'var(--ph-ink-3)', description: 'Trazo y flecha de las aristas.' },
  'canvas-region-fill': { value: 'var(--ph-well)', description: 'Marco de una card coordinada: plano hundido con borde.' },
  'canvas-region-stroke': { value: 'var(--ph-border)' },
  'canvas-column-color': { value: 'var(--ph-ink-2)', description: 'Títulos de columna del plano.' },
});

/** Cuánto del color del grupo lleva su relleno y su trazo, por tema. */
export const canvasByTheme = themed('canvas', {
  'canvas-group-fill-share': { light: '5%', dark: '6%' },
  'canvas-group-stroke-share': { light: '62%', dark: '52%' },
});
