/**
 * Fila: la misma piel para la suelta (conmutador, `Row`) y la de lista (opción, `RowItem`).
 * - La de lista recibe `data-hovered` de React Aria. La suelta se estila con `:hover` dentro de
 *   `@media (hover: hover)`: sin estado de React, y las acciones siguen visibles al pasar sobre ellas.
 * - Las acciones son `IconButton size="xs"`; la fila no toca su interior. Su contenedor declara una hoja
 *   (`data-sheet`) para que el hover del botón sea translúcido y se distinga del relleno de la fila.
 */
import { createVar, fallbackVar, keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { pausable } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

/** Alto de la fila. Lo fija la fila suelta o la lista (y lo heredan sus filas). */
const height = createVar();
/** Tipografía de la fila: la de control; la `sm` baja a la de apoyo. */
const rowText = createVar();
const bg = createVar();
const ink = createVar();

const focusRing = {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  // Aro de teclado hacia dentro, para no pisar a la fila vecina.
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
};

/** El conmutador que ocupa la fila suelta. */
export const hit = style({
  display: 'flex',
  flex: 1,
  alignItems: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  minWidth: 0,
  height: '100%',
  padding: `0 ${vars.insetRow}`,
  border: 0,
  borderRadius: 'inherit',
  outline: 'none',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'left',
  cursor: 'inherit',
  selectors: { '&[data-focus-visible]': focusRing },
});


const pressed = `&[data-pressed], &:has(> ${hit}[data-pressed])`;
const selected = `&[data-selected], &:has(> ${hit}[data-selected])`;
const disabled = `&[data-disabled], &:has(> ${hit}[data-disabled])`;

export const rowBase = style({
  vars: { [bg]: 'transparent', [ink]: vars.ink },
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
  height: fallbackVar(height, vars.sizeRow),
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: bg,
  color: ink,
  font: fallbackVar(rowText, vars.typeControl),
  letterSpacing: vars.trackingControl,
  cursor: 'pointer',
  transitionProperty: 'background-color, opacity, transform',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    // Hover y pulsado cambian el relleno; seleccionada usa la selección, sin borde.
    '&[data-hovered]': { vars: { [bg]: vars.fill }, boxShadow: vars.stateRelief },
    [pressed]: {
      vars: { [bg]: vars.fillPress },
      opacity: vars.pressOpacity,
      transform: vars.pressTransform,
      transition: 'none',
    },
    [selected]: { vars: { [bg]: vars.selection }, boxShadow: vars.stateRelief },
    [disabled]: { vars: { [bg]: 'transparent', [ink]: vars.inkDisabled }, cursor: 'default' },
    '&[data-focus-visible]': focusRing,
  },
});

/**
 * Hover de la fila suelta, solo con puntero que lo tenga. `:where()` deja la especificidad en la de
 * `[data-hovered]`, para que seleccionada y pulsada sigan mandando.
 */
const pointerHover = `&:hover:not(:where(:has(> ${hit}[data-disabled])))`;

/** Fila suelta (`Row`): un conmutador que queda seleccionado. */
const standalone = style({
  '@media': {
    '(hover: hover)': {
      selectors: { [pointerHover]: { vars: { [bg]: vars.fill }, boxShadow: vars.stateRelief } },
    },
  },
});

export const row = recipe({
  base: [rowBase, standalone],
  variants: {
    size: {
      /** Densa: listas largas en barras laterales. */
      sm: { vars: { [height]: vars.sizeControlSm, [rowText]: vars.typeSupport } },
      md: { vars: { [height]: vars.sizeRow } },
      lg: { vars: { [height]: vars.sizeRowComfortable } },
    },
  },
  defaultVariants: { size: 'md' },
});

export type RowVariants = NonNullable<RecipeVariants<typeof row>>;

/** Fila de lista (`RowItem`): lleva el relleno ella; en la suelta lo lleva el conmutador de dentro. */
export const item = style([
  rowBase,
  {
    gap: vars.gapInline,
    padding: `0 ${vars.insetRow}`,
    selectors: {
      '&[data-has-actions][data-hovered], &[data-has-actions][data-focus-visible]': { paddingRight: vars.space4 },
    },
  },
]);

/** Selectores de «la fila está activa»: hover, foco de teclado o foco dentro. */
const active = [`${rowBase}[data-hovered] &`, `${rowBase}[data-focus-visible] &`, `${rowBase}:focus-within &`].join(', ');
const activeHover = `${standalone}:hover:not(:where(:has(> ${hit}[data-disabled]))) &`;

export const icon = style({
  flex: 'none',
  color: vars.ink2,
  selectors: {
    [`${rowBase}[data-selected] &, ${rowBase}:has(> ${hit}[data-selected]) &`]: { color: vars.tint },
    [`${rowBase}[data-disabled] &, ${rowBase}:has(> ${hit}[data-disabled]) &`]: { color: 'inherit' },
  },
});

/** El punto ocupa la caja del icono para que el texto de todas las filas arranque en la misma línea. */
export const dot = style({ flex: 'none', margin: `0 ${vars.space4}` });

const markSize = vars.space6;
const markOut = vars.space2;
const markAir = vars.space2;
const markColor = createVar();

/**
 * Estado sobre el icono. Atención y error: una marca en la esquina de arriba a la derecha; el icono se
 * recorta alrededor para que la marca tenga aire sobre cualquier fondo (hover, selección, vidrio).
 * Trabajando: el icono respira. Reposo: el icono solo.
 */
export const mark = style({
  vars: { [markColor]: 'transparent' },
  position: 'relative',
  display: 'inline-flex',
  flex: 'none',
  selectors: {
    '&[data-status="attention"]': { vars: { [markColor]: vars.attention } },
    '&[data-status="error"]': { vars: { [markColor]: vars.sysRed } },
    '&[data-status="attention"]::after, &[data-status="error"]::after': {
      position: 'absolute',
      top: `calc(${markOut} * -1)`,
      right: `calc(${markOut} * -1)`,
      width: markSize,
      height: markSize,
      borderRadius: vars.radiusPill,
      background: markColor,
      content: '""',
    },
  },
});

const markCut = `calc(${markSize} / 2 + ${markAir})`;

/** Respiro del icono mientras trabaja. */
const breathe = keyframes({ '50%': { opacity: 0.45 } });

/** El icono dentro de la marca: recorte alrededor de la marca y respiro. */
export const markIcon = style([
  pausable,
  {
    selectors: {
      [`${mark}[data-status="attention"] > &, ${mark}[data-status="error"] > &`]: {
        maskImage: `radial-gradient(circle at calc(100% + ${markOut} - ${markSize} / 2) calc(${markSize} / 2 - ${markOut}), transparent ${markCut}, ${vars.ink} calc(${markCut} + ${vars.line}))`,
      },
      // Infinita: lee --ph-motion-state (pausable), así un ancestro con data-motion="paused" la detiene.
      [`${mark}[data-live] > &`]: {
        animation: `${breathe} ${vars.durationPulse} ${vars.easeInOut} infinite`,
        animationPlayState: vars.motionState,
      },
    },
    '@media': { '(prefers-reduced-motion: reduce)': { selectors: { [`${mark}[data-live] > &`]: { animation: 'none' } } } },
  },
]);

export const text = style({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const meta = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapInline,
  color: vars.ink3,
  font: vars.typeSupport,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: vars.trackingSupport,
  selectors: {
    [`${rowBase}[data-selected] &, ${rowBase}:has(> ${hit}[data-selected]) &`]: { color: vars.ink2 },
    [`${rowBase}[data-disabled] &, ${rowBase}:has(> ${hit}[data-disabled]) &`]: { color: 'inherit' },
    // Con acciones, el dato les cede su sitio en hover y foco.
    [[`${rowBase}[data-has-actions][data-hovered] &`, `${rowBase}[data-has-actions][data-focus-visible] &`, `${rowBase}[data-has-actions]:focus-within &`].join(', ')]:
      { display: 'none' },
  },
  '@media': {
    '(hover: hover)': {
      selectors: { [`${standalone}[data-has-actions]:hover:not(:where(:has(> ${hit}[data-disabled]))) &`]: { display: 'none' } },
    },
  },
});

/** Acciones: fuera del flujo y transparentes hasta el hover o el foco; entonces ocupan el sitio del dato. */
export const actions = style({
  position: 'absolute',
  right: 0,
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: vars.gapStack,
  padding: `0 ${vars.space4}`,
  opacity: 0,
  pointerEvents: 'none',
  selectors: {
    [`${item} &`]: { padding: 0 },
    [active]: { position: 'static', opacity: 1, pointerEvents: 'auto' },
  },
  '@media': {
    '(hover: hover)': { selectors: { [activeHover]: { position: 'static', opacity: 1, pointerEvents: 'auto' } } },
  },
});

/* Lista y grupos. */
export const list = recipe({
  base: {
    display: 'flex',
    flexDirection: 'column',
    gap: vars.gapStack,
    boxSizing: 'border-box',
    minWidth: 0,
    outline: 'none',
  },
  variants: {
    size: {
      /** Densa: listas largas en barras laterales. */
      sm: { vars: { [height]: vars.sizeControlSm, [rowText]: vars.typeSupport } },
      md: { vars: { [height]: vars.sizeRow } },
      lg: { vars: { [height]: vars.sizeRowComfortable } },
    },
    /** `menu` añade el relleno de menú para que las filas queden concéntricas dentro de un radio `group`. */
    inset: {
      none: {},
      menu: { padding: vars.insetMenu },
    },
  },
  defaultVariants: { size: 'md', inset: 'none' },
});

export const section = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
  selectors: { '& + &': { marginTop: vars.gapRelated } },
});

export const heading = style({
  display: 'flex',
  alignItems: 'center',
  boxSizing: 'border-box',
  minHeight: vars.sizeRow,
  padding: `0 ${vars.insetRow}`,
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});
