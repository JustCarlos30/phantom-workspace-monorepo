/** Mismos criterios que Button: alturas, relleno, relieve y pulsación. */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const size = createVar();
const bg = createVar();
const hover = createVar();
const press = createVar();
const ink = createVar();
const shadow = createVar();

const base = style({
  vars: {
    [size]: vars.sizeControl,
    [bg]: vars.fill,
    [hover]: vars.fillHover,
    [press]: vars.fillPress,
    [ink]: vars.ink,
    [shadow]: `${vars.controlHighlight}, ${vars.controlEdge}`,
  },
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: size,
  padding: `0 ${vars.insetControl}`,
  border: 0,
  borderRadius: vars.radiusControl,
  outline: 'none',
  background: bg,
  boxShadow: shadow,
  color: ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transitionProperty: 'background-color, box-shadow, color, transform, opacity',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    // Seleccionado: queda pulsado. Tinte del proyecto, sin brillo superior, con el canto hacia dentro.
    '&[data-selected]': {
      vars: {
        [bg]: vars.selection,
        [hover]: `color-mix(in oklab, ${vars.tint} 10%, ${vars.selection})`,
        [press]: `color-mix(in oklab, ${vars.tint} 18%, ${vars.selection})`,
        [ink]: vars.tint,
        [shadow]: vars.controlEdge,
      },
    },
    '&[data-hovered]': { vars: { [bg]: hover } },
    // Pulsar cambia el relleno y aplana el relieve. data-press en un ancestro añade atenuar o escala.
    '&[data-pressed]': {
      vars: { [bg]: press, [shadow]: vars.controlEdge },
      opacity: vars.pressOpacity,
      transform: vars.pressTransform,
      transition: 'none',
    },
    '&[data-disabled]': {
      vars: { [bg]: vars.fill, [ink]: vars.inkDisabled, [shadow]: 'none' },
      cursor: 'default',
    },
    // Deshabilitado y seleccionado: conserva el relleno de selección para que el estado siga leyéndose.
    '&[data-disabled][data-selected]': {
      vars: { [bg]: vars.selection, [ink]: vars.tint },
      opacity: vars.disabledOpacity,
    },
    // Aro solo con teclado, nunca con ratón.
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const toggleButton = recipe({
  base,
  variants: {
    variant: {
      secondary: {},
      ghost: {
        vars: { [bg]: 'transparent', [hover]: vars.fill, [press]: vars.fillHover, [ink]: vars.ink2, [shadow]: 'none' },
        selectors: {
          '&[data-hovered]': { vars: { [ink]: vars.ink } },
          '&[data-selected]': { vars: { [ink]: vars.tint } },
          '&[data-pressed]': { vars: { [shadow]: 'none' } },
          '&[data-disabled]': { vars: { [bg]: 'transparent' } },
        },
      },
    },
    size: {
      sm: { vars: { [size]: vars.sizeControlSm } },
      md: {},
      lg: { vars: { [size]: vars.sizeControlLg } },
    },
    iconOnly: {
      true: { width: size, padding: 0 },
      false: {},
    },
  },
  defaultVariants: { variant: 'secondary', size: 'md', iconOnly: false },
});

export type ToggleButtonVariants = NonNullable<RecipeVariants<typeof toggleButton>>;
