/**
 * Barra del lienzo: hermana compacta de la barra superior (mismo material, radio de grupo y relleno de
 * barra lateral). El minimapa es otro instrumento encima, alineado a la derecha: crece desde la barra.
 */
import { globalStyle, keyframes, style } from '@vanilla-extract/css';
import { vars } from '../../tokens/index.ts';

export const root = style({
  display: 'inline-flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: vars.gapRelated,
});

export const bar = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
  padding: vars.insetSidebar,
});

export const tools = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapStack,
});

export const sep = style({ alignSelf: 'center' });

const mapIn = keyframes({
  from: { opacity: 0, transform: `scale(${vars.scaleIn})` },
});

/** El mapa nace de la barra: escala desde su esquina, con el rebote de lo que flota. */
export const map = style({
  padding: vars.insetSidebar,
  transformOrigin: 'bottom right',
  animation: `${mapIn} ${vars.durationFloat} ${vars.easeSpring}`,
  '@media': { '(prefers-reduced-motion: reduce)': { animation: 'none' } },
});

/**
 * Ayuda: los atajos por grupo en dos columnas (el lienzo a la izquierda, lo demás a la derecha), la
 * palabra a la izquierda y la tecla a la derecha. Cabe entera sin desplazarse.
 */
export const help = style({ width: vars.widthDialog });

export const helpBody = style({
  display: 'grid',
  boxSizing: 'border-box',
  padding: vars.insetGroup,
  outline: 'none',
  gridTemplateColumns: '1fr 1fr',
  gap: vars.gapGroup,
  alignItems: 'start',
});

export const column = style({});

globalStyle(`${helpBody} > ${column}`, {
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapGroup,
});

export const group = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
});

export const title = style({
  color: vars.ink2,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

export const rows = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  margin: 0,
});

export const row = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: vars.gapRelated,
  minHeight: vars.sizeRow,
  color: vars.ink,
  font: vars.typeSupport,
});

globalStyle(`${row} dd`, { margin: 0 });

export const keys = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: vars.gapInline,
});

export const then = style({
  color: vars.ink2,
  font: vars.typeMicro,
});

export const note = style({
  gridColumn: '1 / -1',
  margin: 0,
  color: vars.ink2,
  font: vars.typeSupport,
});
