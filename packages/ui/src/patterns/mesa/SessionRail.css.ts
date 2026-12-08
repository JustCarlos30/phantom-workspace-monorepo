import { style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

/*
 * Barra lateral como en Finder: relleno de barra lateral (la selección no toca el canto), tres franjas
 * separadas por aire (filtro, secciones, uso) y nada de líneas. Lo que no cabe se desplaza dentro de las
 * secciones; el filtro y el uso se quedan quietos.
 */
export const root = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapRelated,
  width: vars.widthNav,
  height: '100%',
  maxHeight: '100%',
  padding: vars.insetSidebar,
  overflow: 'hidden',
});

export const head = style({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const filter = style({
  flex: '1',
  minWidth: 0,
});

/*
 * Lo que no cabe se funde al llegar al pie en lugar de cortarse en seco; el relleno de abajo deja subir la
 * última fila por encima del fundido al final del desplazamiento.
 */
export const body = style({
  flex: '1',
  minHeight: 0,
  paddingBottom: vars.space24,
  overflowY: 'auto',
  // La barra no ocupa la lista: el fundido del pie ya dice que hay más. Se desplaza con rueda, gesto y teclado.
  scrollbarWidth: 'none',
  maskImage: `linear-gradient(to bottom, ${vars.ink} calc(100% - ${vars.space24}), transparent)`,
});

export const quiet = style({
  color: vars.ink3,
});

/*
 * Contenido de la tarjeta de detalle (la tarjeta es HoverCard). Datos como en la ventana de información de
 * macOS: etiqueta en gris a la izquierda, valor a la derecha.
 */
export const facts = style({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'center',
  gap: `${vars.gapInline} ${vars.gapRelated}`,
  margin: 0,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

export const factLabel = style({
  color: vars.ink3,
});

export const factValue = style({
  minWidth: 0,
  margin: 0,
  overflow: 'hidden',
  color: vars.ink,
});

export const factAgent = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const factIcon = style({
  color: vars.ink2,
});

/** Plan: la barra y la cuenta en una línea. */
export const factPlan = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
});

export const planBar = style({
  flex: '1',
});

export const planCount = style({
  flex: 'none',
  color: vars.ink2,
  fontVariantNumeric: 'tabular-nums',
});

/** Vacío y sin coincidencias: una frase alineada con el texto de las cabeceras. */
export const empty = style({
  margin: 0,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Pie: el uso de cada proveedor, alineado con las cabeceras. */
export const usage = style({
  display: 'flex',
  flex: 'none',
  flexDirection: 'column',
  gap: vars.gapRelated,
  padding: `0 ${vars.insetRow}`,
});

export const usageRow = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  minWidth: 0,
});

export const usageIcon = style({ flex: 'none', color: vars.ink3 });

export const offline = style({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  justifyContent: 'space-between',
  gap: vars.gapInline,
  margin: 0,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** Riel contraído: una columna de botones por sección; el uso, al pie. */
export const collapsed = style({
  width: vars.widthRail,
  alignItems: 'center',
});

export const railBlocks = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: vars.gapStack,
});

export const railFoot = style([railBlocks, { marginTop: 'auto' }]);

export const railItem = style({
  position: 'relative',
  display: 'inline-flex',
});

export const railBadge = style({
  position: 'absolute',
  top: vars.space4,
  right: vars.space4,
  pointerEvents: 'none',
});


/** Una sesión que trabaja en el riel: su punto vivo, en la esquina de la ficha. */
export const railLive = style({
  position: 'absolute',
  top: vars.space4,
  right: vars.space4,
  pointerEvents: 'none',
});

/** Conexión con el host: una línea al pie, alineada con las cabeceras. */
export const host = style({
  display: 'flex',
  flex: 'none',
  margin: 0,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
});

/** El mismo estado en el riel contraído: solo el punto. */
export const railHost = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: vars.space24,
  height: vars.space24,
});
