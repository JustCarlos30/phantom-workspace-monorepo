import { style } from '@vanilla-extract/css';
import { recipe } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

/* ---------- Acordeón ---------- */
const groupBase = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  boxSizing: 'border-box',
  minWidth: 0,
});

export const root = style({
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  minWidth: 0,
  color: vars.ink,
  selectors: {
    // Línea fina entre secciones, sangrada al relleno de fila.
    [`${groupBase}[data-variant="contained"] > & + &::before, ${groupBase}[data-variant="divided"] > & + &::before`]: {
      display: 'block',
      height: vars.line,
      margin: `0 ${vars.insetRow} ${vars.gapStack}`,
      background: vars.border,
      content: '""',
    },
    [`${groupBase}[data-variant="divided"] > & + &::before`]: { marginBottom: vars.gapInline },
  },
});

export const heading = style({ margin: 0, font: 'inherit' });

/** Las secciones de barra lateral (como Finder): cabecera pequeña en gris y el chevron al final. */
const sidebar = `${groupBase}[data-variant="sidebar"] > ${root} > ${heading}`;

export const group = recipe({
  base: groupBase,
  variants: {
    variant: {
      plain: {},
      /** Más aire a los dos lados de la línea, para que el hover de una cabecera o fila no la toque. */
      divided: { gap: vars.gapInline },
      /** Plano con borde. Radio concéntrico: grupo − relleno de menú = control (la cabecera). */
      contained: {
        padding: vars.insetMenu,
        border: `${vars.line} solid ${vars.border}`,
        borderRadius: vars.radiusGroup,
        background: vars.surface,
      },
      sidebar: { gap: vars.gapGroup },
    },
  },
  defaultVariants: { variant: 'contained' },
});

/** Cabecera: una fila cómoda entera que se pulsa. */
export const trigger = style({
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  width: '100%',
  height: vars.sizeRowComfortable,
  padding: `0 ${vars.insetRow}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: 'transparent',
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  textAlign: 'left',
  cursor: 'pointer',
  transitionProperty: 'background-color, opacity',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered]': { background: vars.fill, boxShadow: vars.stateRelief },
    '&[data-pressed]': { background: vars.fillPress, opacity: vars.pressOpacity, transition: 'none' },
    // Aro de teclado hacia dentro: dentro de un acordeón no se corta.
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
    },
    '&[data-disabled]': { background: 'transparent', color: vars.inkDisabled, cursor: 'default' },
    [`${sidebar} > &`]: {
      height: vars.sizeRow,
      color: vars.ink3,
      font: vars.typeMicro,
      letterSpacing: vars.trackingMicro,
      transitionProperty: 'color',
    },
    [`${sidebar} > &[data-hovered]`]: { background: 'transparent', boxShadow: 'none', color: vars.ink2 },
    [`${sidebar} > &[data-pressed]`]: { background: 'transparent', color: vars.ink },
  },
});

export const meta = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink3,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: {
    [`${sidebar} &`]: { font: vars.typeMicro, fontVariantNumeric: 'tabular-nums', letterSpacing: vars.trackingMicro },
    // En hover y con foco, el dato cede su sitio al chevron.
    [`${sidebar} > ${trigger}:is([data-hovered], [data-focus-visible]) > &`]: { display: 'none' },
  },
});

export const chevron = style({
  color: vars.ink3,
  transitionProperty: 'rotate',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    [`${root}[data-expanded] &`]: { rotate: '90deg' },
    [`${trigger}[data-disabled] &`]: { color: 'inherit' },
    // Barra lateral: el chevron va al final y solo aparece en hover, con foco o con la sección cerrada,
    // que es cuando avisa de que hay algo dentro.
    [`${sidebar} &`]: { order: 1, opacity: 0, transitionProperty: 'rotate, opacity' },
    [`${groupBase}[data-variant="sidebar"] > ${root}:not([data-expanded]) > ${heading} &, ${sidebar} > ${trigger}[data-hovered] &, ${sidebar} > ${trigger}[data-focus-visible] &`]:
      { opacity: 1 },
    // Con `meta` (un conteo), el dato ya avisa de lo que hay dentro: en reposo el chevron cede su sitio.
    [`${sidebar} > ${trigger}:has(> ${meta}):not([data-hovered], [data-focus-visible]) > &`]: { display: 'none' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const title = style({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/**
 * React Aria mide el contenido y publica --disclosure-panel-height: la altura se anima entre 0 y ese valor.
 * Abrir dura más que cerrar. Animar `height` es aceptable aquí porque Disclosure vive en paneles y barras;
 * no debe usarse dentro del lienzo, donde el reflujo se repite por nodo.
 */
export const panel = style({
  overflow: 'clip',
  height: 'var(--disclosure-panel-height)',
  transitionProperty: 'height',
  transitionDuration: vars.durationExit,
  transitionTimingFunction: vars.easeInOut,
  selectors: {
    [`${root}[data-expanded] > &`]: { transitionDuration: vars.durationFloat, transitionTimingFunction: vars.easeOut },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** El contenido se alinea con el título: relleno de fila + chevron + separación. */
export const content = style({
  boxSizing: 'border-box',
  padding: `${vars.space4} ${vars.insetRow} ${vars.space12} calc(${vars.insetRow} + ${vars.sizeIcon} + ${vars.gapInline})`,
  color: vars.ink2,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  selectors: {
    // Sin sangría: el contenido ocupa el ancho de la cabecera (listas de filas que llevan su propio relleno).
    [`${root}[data-inset="none"] > ${panel} > &`]: { padding: `0 0 ${vars.gapStack}` },
  },
});
