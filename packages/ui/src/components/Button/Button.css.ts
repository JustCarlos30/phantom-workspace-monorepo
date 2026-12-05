/**
 * Botón. Patrón de referencia para estilos en vanilla-extract (ADR 0011):
 * - Variables privadas con `createVar`: su nombre se genera, así nadie las pisa desde fuera (STANDARDS §3).
 * - Variantes con `recipe`: el tipo de las props sale de aquí (`ButtonVariants`).
 * - Estados con los atributos de React Aria (`[data-hovered]`, `[data-pressed]`…), nunca clases manuales.
 */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glassFilter } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

const bg = createVar();
const hover = createVar();
const press = createVar();
const ink = createVar();
const relief = createVar();
const sheen = createVar();

const base = style({
  vars: {
    [bg]: vars.fill,
    [hover]: vars.fillHover,
    [press]: vars.fillPress,
    [ink]: vars.ink,
    [relief]: `${vars.controlHighlight}, ${vars.controlEdge}`,
    [sheen]: 'none',
  },
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeControl,
  padding: `0 ${vars.insetControl}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: bg,
  backgroundImage: sheen,
  boxShadow: relief,
  color: ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transitionProperty: 'background-color, box-shadow, transform, opacity',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered]': { background: hover },
    // Pulsar cambia el relleno y aplana el relieve. `data-press` en un ancestro añade atenuar o escala.
    '&[data-pressed]': {
      vars: { [relief]: vars.controlEdge },
      background: press,
      opacity: vars.pressOpacity,
      transform: vars.pressTransform,
      transition: 'none',
    },
    '&[data-pending]': { cursor: 'progress' },
    '&[data-disabled]': {
      vars: { [bg]: vars.fill, [ink]: vars.inkDisabled, [relief]: 'none', [sheen]: 'none' },
      cursor: 'default',
    },
    // Aro solo con teclado, nunca con ratón.
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});

const weighted = (fill: string, fillHover: string, onFill: string) => ({
  vars: {
    [bg]: fill,
    [hover]: fillHover,
    [press]: fillHover,
    [ink]: onFill,
    [relief]: `${vars.actionHighlight}, ${vars.controlShadow}`,
    [sheen]: vars.controlSheen,
  },
});

export const button = recipe({
  base,
  variants: {
    variant: {
      /** La acción principal, en tinta. */
      primary: weighted(vars.action, vars.actionHover, vars.onAction),
      secondary: {},
      /** La acción propia del proyecto, sin competir con la principal. */
      tinted: {
        vars: {
          [bg]: vars.tintSoft,
          [hover]: `color-mix(in oklab, ${vars.tint} 10%, ${vars.tintSoft})`,
          [press]: `color-mix(in oklab, ${vars.tint} 18%, ${vars.tintSoft})`,
          [ink]: vars.tint,
          [relief]: vars.controlHighlight,
        },
      },
      ghost: {
        vars: { [bg]: 'transparent', [hover]: vars.fill, [press]: vars.fillHover, [relief]: 'none' },
        selectors: {
          '&[data-hovered]': { vars: { [relief]: vars.stateRelief } },
          '&[data-disabled]': { vars: { [bg]: 'transparent' } },
        },
      },
      /** Solo sobre lo que flota (barras, dock) o encima de contenido. */
      glass: [
        glassFilter,
        {
          vars: {
            [bg]: vars.glassBg,
            [hover]: `color-mix(in oklab, ${vars.ink} 8%, ${vars.glassBg})`,
            [press]: `color-mix(in oklab, ${vars.ink} 14%, ${vars.glassBg})`,
            [relief]: `${vars.glassHighlight}, ${vars.controlEdge}, ${vars.controlShadow}`,
          },
        },
      ],
      /** Destruye algo. */
      danger: weighted(vars.dangerFill, vars.dangerFillHover, vars.onDanger),
    },
    size: {
      /** Dentro de un campo o de una fila. */
      xs: { height: vars.sizeControlXs, padding: `0 ${vars.insetRow}`, borderRadius: vars.radiusMark },
      sm: { height: vars.sizeControlSm },
      md: {},
      lg: { height: vars.sizeControlLg },
    },
    shape: {
      rounded: {},
      pill: { borderRadius: vars.radiusPill },
    },
    /** Cuadrado, sin texto (IconButton). */
    iconOnly: {
      true: { width: vars.sizeControl, padding: 0 },
      false: {},
    },
  },
  compoundVariants: [
    { variants: { iconOnly: true, size: 'xs' }, style: { width: vars.sizeControlXs } },
    { variants: { iconOnly: true, size: 'sm' }, style: { width: vars.sizeControlSm } },
    { variants: { iconOnly: true, size: 'lg' }, style: { width: vars.sizeControlLg } },
  ],
  defaultVariants: { variant: 'secondary', size: 'md', shape: 'rounded', iconOnly: false },
});

export type ButtonVariants = NonNullable<RecipeVariants<typeof button>>;
