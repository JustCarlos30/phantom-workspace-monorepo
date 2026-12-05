/**
 * Estilos compartidos de los campos (TextField, TextArea, SearchField, Select).
 * - `fieldRoot` va en la raíz de React Aria; `fieldFrame` es el marco hundido; `fieldInput` el control.
 * - Las únicas variables públicas son `fieldHeight`, `fieldRadius` y `fieldBorder`: quien compone un campo
 *   (el botón de Select, el aspa de SearchField) se alinea o marca estado con ellas, nunca con el interior.
 */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glassFilter } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

/** Alto del marco según su tamaño. */
export const fieldHeight = createVar();
/** Radio del marco según su forma. */
export const fieldRadius = createVar();
/** Color del borde: cambia con hover, foco, error y estado propio del disparador. */
export const fieldBorder = createVar();

const bg = createVar();
const ink = createVar();
const well = createVar();
const shadow = createVar();
const padBlock = createVar();

/** Raíz: etiqueta, control, ayuda y error en columna. */
export const fieldRoot = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapInline,
  minWidth: 0,
});

export const fieldLabel = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  selectors: { [`${fieldRoot}[data-disabled] &`]: { color: vars.inkDisabled } },
});

export const fieldDescription = style({
  color: vars.ink3,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
  selectors: { [`${fieldRoot}[data-disabled] &`]: { color: vars.inkDisabled } },
});

/** El color solo señala estado: icono y palabra en rojo, sin fondo. */
export const fieldError = style({
  display: 'flex',
  alignItems: 'flex-start',
  gap: vars.space4,
  color: vars.danger,
  font: vars.typeMicro,
  letterSpacing: vars.trackingMicro,
});

/**
 * Marco: plano hundido con borde fino. El borde es una sombra interior para no mover la caja;
 * debajo va la sombra del hueco, que es lo que lo hunde.
 */
const frameBase = style({
  vars: {
    [fieldHeight]: vars.sizeControl,
    [fieldRadius]: vars.radiusControl,
    [bg]: vars.well,
    [fieldBorder]: vars.border,
    [ink]: vars.ink,
    [well]: vars.wellShadow,
    [shadow]: `${well}, inset 0 0 0 ${vars.line} ${fieldBorder}`,
    [padBlock]: `calc((${fieldHeight} - 1lh) / 2)`,
  },
  display: 'flex',
  alignItems: 'center',
  gap: vars.gapRelated,
  boxSizing: 'border-box',
  minWidth: 0,
  height: fieldHeight,
  padding: `0 ${vars.insetControl}`,
  borderRadius: fieldRadius,
  background: bg,
  boxShadow: shadow,
  color: ink,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  cursor: 'text',
  transitionProperty: 'box-shadow, background-color',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered]': { vars: { [fieldBorder]: vars.borderStrong } },
    [`${fieldRoot}[data-invalid] &, &[data-invalid]`]: { vars: { [fieldBorder]: vars.danger } },
    // Foco: borde fino en el tinte, sin halo.
    '&[data-focus-within]': { vars: { [fieldBorder]: vars.fieldFocusBorder } },
    // Solo lectura: deja de ser un hueco donde escribir.
    [`${fieldRoot}[data-readonly] &, &[data-readonly]`]: {
      vars: { [bg]: 'transparent', [well]: '0 0 transparent' },
      cursor: 'default',
    },
    [`${fieldRoot}[data-disabled] &, &[data-disabled]`]: {
      vars: { [fieldBorder]: vars.border, [ink]: vars.inkDisabled },
      cursor: 'default',
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** Marco del control con sus tamaños, formas y materiales. Lo comparten todos los campos y el botón de Select. */
export const fieldFrame = recipe({
  base: frameBase,
  variants: {
    size: {
      sm: { vars: { [fieldHeight]: vars.sizeControlSm } },
      md: {},
      lg: { vars: { [fieldHeight]: vars.sizeControlLg } },
    },
    shape: {
      rounded: {},
      pill: { vars: { [fieldRadius]: vars.radiusPill } },
    },
    variant: {
      well: {},
      /** Solo sobre lo que flota. El material lo pone el marco; el borde sigue marcando estado. */
      glass: [
        glassFilter,
        {
          vars: {
            [bg]: vars.glassBg,
            [shadow]: `${vars.glassHighlight}, inset 0 0 0 ${vars.line} ${fieldBorder}, ${vars.controlShadow}`,
          },
        },
      ],
      /**
       * El campo de una barra lateral (como el buscador de macOS): relleno suave sin hueco ni borde en reposo;
       * dentro de una hoja (data-sheet) el relleno es translúcido. El borde vuelve en hover y foco.
       */
      fill: {
        vars: {
          [bg]: vars.fill,
          [fieldBorder]: 'transparent',
          [shadow]: `inset 0 0 0 ${vars.line} ${fieldBorder}`,
        },
      },
    },
    mono: {
      true: { font: vars.typeCode, letterSpacing: vars.trackingCode },
      false: {},
    },
    /** El alto lo da el contenido y el relleno pasa al control, para que el scroll llegue al borde. */
    multiline: {
      true: { alignItems: 'stretch', height: 'auto', minHeight: fieldHeight, padding: 0 },
      false: {},
    },
  },
  defaultVariants: { size: 'md', shape: 'rounded', variant: 'well', mono: false, multiline: false },
});

export type FieldFrameVariants = NonNullable<RecipeVariants<typeof fieldFrame>>;

/** Control: sin caja propia, hereda la tipografía y la tinta del marco. */
export const fieldInput = style({
  flex: 1,
  boxSizing: 'border-box',
  minWidth: 0,
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  outline: 'none',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  letterSpacing: 'inherit',
  textOverflow: 'ellipsis',
  appearance: 'none',
  resize: 'none',
  selectors: {
    '&::placeholder': { color: vars.ink3, opacity: 1 },
    '&::selection': { background: vars.selection },
    '&[data-disabled]': { cursor: 'default' },
    '&[data-disabled]::placeholder': { color: vars.inkDisabled },
    [`${frameBase}[data-multiline] &`]: {
      height: 'auto',
      padding: `${padBlock} ${vars.insetControl}`,
      borderRadius: fieldRadius,
    },
    // Sobre vidrio, lo secundario sube un paso de tinta: detrás hay color, no superficie.
    [`${frameBase}[data-variant="glass"] &::placeholder`]: { color: vars.ink2 },
  },
});

export const fieldIcon = style({
  color: vars.ink3,
  selectors: {
    [`${fieldRoot}[data-disabled] &, ${frameBase}[data-disabled] &`]: { color: vars.inkDisabled },
    [`${frameBase}[data-variant="glass"] &`]: { color: vars.ink2 },
  },
});
