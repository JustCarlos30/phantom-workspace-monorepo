/**
 * Hermana de la barra de sesiones: su mismo material, radio de grupo y relleno de barra lateral, y
 * controles de radio de control. Así su fila queda a la misma altura que el filtro de la barra.
 */
import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const root = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  maxWidth: '100%',
  padding: vars.insetSidebar,
});

export const place = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
  height: vars.sizeControlSm,
  padding: `0 ${vars.insetRow}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'transparent',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  cursor: 'pointer',
  transitionProperty: 'background-color, box-shadow',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    // Los mismos estados que un botón fantasma: relleno y relieve del ámbito (data-sheet en el instrumento).
    '&[data-hovered], &[aria-expanded="true"]': {
      background: vars.fill,
      boxShadow: vars.stateRelief,
    },
    '&[data-pressed]': { background: vars.fillHover },
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** El nombre manda: cede ancho solo después de la rama. */
export const name = style({
  minWidth: 0,
  maxWidth: vars.measureNarrow,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const branch = style({
  display: 'inline-flex',
  flexShrink: 2,
  alignItems: 'center',
  gap: vars.gapStack,
  minWidth: 0,
  maxWidth: vars.measureBranch,
  color: vars.ink3,
  font: vars.typeCode,
  letterSpacing: vars.trackingCode,
  whiteSpace: 'nowrap',
});

export const clip = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

export const chev = style({
  flex: 'none',
  color: vars.ink3,
  transition: `transform ${vars.durationControl} ${vars.easeOut}`,
  selectors: {
    [`${place}[aria-expanded="true"] &`]: { transform: 'rotate(180deg)' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** Fila del menú de proyectos: la misma lectura que el lugar (marca, nombre, rama a la derecha). */
export const option = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

globalStyle(`${option} ${name}`, { flex: 1 });

export const trail = style({
  overflow: 'hidden',
  maxWidth: vars.measureMeta,
  marginLeft: vars.gapRelated,
  textOverflow: 'ellipsis',
});

/** La línea mide lo que un icono, centrada en la píldora: sin margen propio. */
export const sep = style({ alignSelf: 'center' });

export const view = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapStack,
});

/** Cifras tabulares y ancho fijo: el porcentaje no empuja a sus vecinos al cambiar. */
export const zoom = style({
  display: 'inline-block',
  minWidth: `calc(${vars.sizeControlSm} + ${vars.gapInline})`,
  fontVariantNumeric: 'tabular-nums',
  textAlign: 'center',
});

/** Ruta «proyecto / espacio»: la barra es tipografía, no un icono. */
export const slash = style({
  flex: 'none',
  color: vars.ink3,
  font: vars.typeControl,
  userSelect: 'none',
});

/**
 * Selector de espacios: búsqueda arriba, lista y «Nuevo espacio» al pie. Ancho de diálogo pequeño: caben
 * el nombre, lo que pasa dentro y el atajo sin cortar.
 */
export const spaces = style({ width: vars.widthDialogSm });

export const spacesBody = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.insetMenu,
  maxHeight: 'inherit',
  padding: vars.insetMenu,
  outline: 'none',
});

export const search = style({
  flex: 'none',
  padding: vars.insetMenu,
});

/** La lista ya está dentro del relleno del diálogo: no repite el suyo. */
export const spaceList = style({
  minWidth: 0,
  padding: 0,
});

export const state = style({});

globalStyle(`${option} ${state}`, {
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink2,
  font: vars.typeSupport,
});

export const none = style({
  margin: 0,
  padding: vars.insetRow,
  color: vars.ink3,
  font: vars.typeSupport,
});

export const newSpace = style({ justifyContent: 'flex-start' });
