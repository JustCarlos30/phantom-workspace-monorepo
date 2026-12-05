/**
 * Materiales compartidos (ADR 0006). Un solo sitio para el vidrio: antes estaba copiado en ocho
 * componentes, con `@supports not` que en Electron no hacen falta (Chromium siempre lo soporta).
 */
import { style } from '@vanilla-extract/css';
import { vars } from '../tokens/index.ts';

/** Solo el desenfoque del vidrio, para quien pone su propio fondo (Tooltip, Button glass). */
export const glassFilter = style({
  backdropFilter: `blur(${vars.glassBlur}) saturate(${vars.glassSaturate})`,
});

/** Vidrio completo: lo pasajero que flota sobre contenido (menús, popovers, avisos, diálogos). */
export const glass = style([
  glassFilter,
  {
    border: `${vars.line} solid ${vars.border}`,
    background: vars.glassBg,
    boxShadow: `${vars.glassHighlight}, ${vars.shadowFloat}`,
  },
]);

/** Vidrio sin desenfoque: para controles que viajan con el lienzo, donde el blur se recalcula por frame. */
export const glassFlat = style({
  background: vars.glassBg,
  boxShadow: `${vars.glassHighlight}, ${vars.shadowFloat}`,
});

/** Satín: lo que flota y se queda (barras, dock). Opaco, recoge el ambiente en un brillo arriba. */
export const satin = style({
  background: vars.satinBg,
  backgroundSize: vars.satinSize,
  boxShadow: vars.shadowFloat,
});
