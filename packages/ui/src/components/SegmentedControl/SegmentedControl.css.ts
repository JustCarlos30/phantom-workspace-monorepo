/** Pista hundida con un pulgar elevado. Regla concéntrica: radio del pulgar = radio de la pista − relleno. */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

/** Número de segmentos y segmento elegido: los publica el componente en línea. */
export const count = createVar();
export const index = createVar();

const pad = vars.space2;
const innerRadius = `calc(${vars.radiusControl} - ${pad})`;
const thumbShadow = createVar();
const inset = createVar();
const minSegment = createVar();

const base = style({
  vars: {
    [thumbShadow]: `${vars.controlHighlight}, ${vars.shadowRaised}`,
    [inset]: `0 ${vars.insetRow}`,
    [minSegment]: `calc(${vars.sizeControl} - 2 * ${pad})`,
  },
  position: 'relative',
  display: 'inline-grid',
  flex: 'none',
  gridAutoColumns: 'minmax(0, 1fr)',
  gridAutoFlow: 'column',
  boxSizing: 'border-box',
  maxWidth: '100%',
  height: vars.sizeControl,
  padding: pad,
  overflow: 'clip',
  borderRadius: vars.radiusControl,
  background: vars.track,
  boxShadow: vars.wellShadow,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  selectors: {
    // Deshabilitado: el pulgar se aplana y sigue marcando el elegido.
    '&[data-disabled]': { vars: { [thumbShadow]: vars.controlEdge } },
  },
});

export const root = recipe({
  base,
  variants: {
    size: {
      sm: {
        vars: { [inset]: `0 ${vars.space8}`, [minSegment]: `calc(${vars.sizeControlSm} - 2 * ${pad})` },
        height: vars.sizeControlSm,
        font: vars.typeSupport,
        letterSpacing: vars.trackingSupport,
      },
      md: {},
    },
    iconOnly: {
      true: { vars: { [inset]: `0 ${vars.space8}` } },
      false: {},
    },
  },
  defaultVariants: { size: 'md', iconOnly: false },
});

export type SegmentedControlVariants = NonNullable<RecipeVariants<typeof root>>;

export const segment = style({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.space6,
  boxSizing: 'border-box',
  minWidth: minSegment,
  height: '100%',
  padding: inset,
  border: 0,
  borderRadius: innerRadius,
  outline: 'none',
  background: 'transparent',
  color: vars.ink2,
  font: 'inherit',
  letterSpacing: 'inherit',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transitionProperty: 'color, opacity',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered], &[data-selected]': { color: vars.ink },
    '&[data-pressed]:not([data-selected])': { opacity: vars.pressDim },
    '&[data-disabled]': { color: vars.inkDisabled, cursor: 'default' },
    // Aro de teclado por dentro del segmento: la pista recorta lo que sobresale.
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
    },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** Un solo pulgar para todo el grupo: mide un segmento y se desplaza tantos anchos como el índice elegido. */
export const thumb = style({
  position: 'absolute',
  top: pad,
  bottom: pad,
  left: pad,
  width: `calc((100% - 2 * ${pad}) / ${count})`,
  borderRadius: innerRadius,
  background: vars.thumbRaised,
  boxShadow: thumbShadow,
  translate: `calc(${index} * 100%) 0`,
  transitionProperty: 'translate, scale, opacity',
  transitionDuration: vars.durationFloat,
  transitionTimingFunction: vars.easeSpring,
  pointerEvents: 'none',
  selectors: {
    [`${base}[data-empty] &`]: { opacity: 0 },
    // Al pulsar el segmento elegido, el pulgar cede un poco.
    [`${base}:has(${segment}[data-selected][data-pressed]) &`]: { scale: vars.pressScale },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

export const label = style({ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' });
