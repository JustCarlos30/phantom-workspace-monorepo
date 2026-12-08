import { globalStyle, style } from '@vanilla-extract/css';
import { vars } from '@ds/tokens/index.ts';

/** El hueco del objeto en el plano: lo mueve y lo redimensiona la mesa; el nodo lo llena. */
export const object = style({
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
});

/* El objeto elegido o en movimiento pasa por delante de sus vecinos. */
globalStyle(`${object}[data-selected], ${object}[data-dragging]`, { zIndex: vars.zRaised });

/* El grupo es una región del lienzo: queda bajo todo lo que encierra. Plegado es un chip: vuelve a su plano. */
globalStyle(`${object}[data-kind="group"]:not([data-collapsed])`, { zIndex: -1 });

/* La cabecera es el asa: se arrastra, no se selecciona su texto. */
globalStyle(`${object} header`, { cursor: 'grab', userSelect: 'none' });
globalStyle(`${object}[data-dragging] header`, { cursor: 'grabbing' });
globalStyle(`${object}[data-dragging]`, { willChange: 'transform' });

/** Asa de tamaño, en la esquina de abajo a la derecha. */
export const resize = style({
  position: 'absolute',
  right: 0,
  bottom: 0,
  zIndex: vars.zRaised,
  width: vars.sizeControlSm,
  height: vars.sizeControlSm,
  borderRadius: vars.radiusControl,
  cursor: 'nwse-resize',
  touchAction: 'none',
  '::after': {
    content: '""',
    position: 'absolute',
    right: vars.space4,
    bottom: vars.space4,
    width: vars.space8,
    height: vars.space8,
    borderRight: `var(--ph-canvas-line-width) solid ${vars.ink3}`,
    borderBottom: `var(--ph-canvas-line-width) solid ${vars.ink3}`,
    opacity: 0,
    transition: `opacity ${vars.durationControl} ${vars.easeOut}`,
  },
  selectors: {
    [`${object}:hover &::after, ${object}[data-selected] &::after, &:focus-visible::after`]: { opacity: 1 },
  },
});

/** A qué sesión se cuelga: la lista, sobre el pie del objeto. */
export const picker = style({
  position: 'absolute',
  right: vars.space8,
  bottom: vars.space8,
  left: vars.space8,
  zIndex: vars.zRaised,
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space4,
  maxHeight: '60%',
  padding: vars.insetRow,
  overflow: 'auto',
  border: `var(--ph-canvas-line-width) solid ${vars.border}`,
  borderRadius: vars.radiusGroup,
  background: vars.bgElevated,
  boxShadow: vars.shadowRaised,
});

export const pickerTitle = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
});

export const pickerActions = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars.space4,
});

/** La página viva del navegador llena su sitio. */
export const webview = style({
  flex: 1,
  width: '100%',
  height: '100%',
  border: 0,
  background: vars.surface,
});

/** Avisos de los objetos (borrado con Deshacer): arriba, al centro, sobre el lienzo. */
export const notices = style({
  position: 'absolute',
  top: `calc(${vars.insetFloat} + ${vars.sizeControlLg} + ${vars.space8})`,
  left: '50%',
  zIndex: vars.zFloat,
  display: 'flex',
  flexDirection: 'column',
  gap: vars.space8,
  width: 'max-content',
  maxWidth: `min(${vars.widthMenu}, calc(100% - ${vars.insetFloat} * 2))`,
  transform: 'translateX(-50%)',
});
