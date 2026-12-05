import { style } from '@vanilla-extract/css';
import { recipe } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const focusInside = {
  outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
  outlineOffset: `calc(${vars.focusRingWidth} * -1)`,
};

export const root = style({ display: 'flex', flexDirection: 'column', gap: vars.gapRelated, minWidth: 0 });

export const list = recipe({
  base: {
    display: 'flex',
    overflowX: 'auto',
    boxSizing: 'border-box',
    minWidth: 0,
    maxWidth: '100%',
    scrollbarWidth: 'none',
  },
  variants: {
    variant: {
      /** La lista descansa sobre una línea fina y el indicador se desliza encima. */
      underline: { gap: vars.space4, borderBottom: `${vars.line} solid ${vars.border}` },
      /** Pista hundida con un pulgar elevado. Radio concéntrico: control − relleno de menú = mark. */
      pill: {
        alignSelf: 'flex-start',
        gap: vars.gapStack,
        padding: vars.insetMenu,
        borderRadius: vars.radiusControl,
        background: vars.track,
        boxShadow: vars.wellShadow,
      },
    },
  },
});

const tabBase = style({
  position: 'relative',
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  gap: vars.gapInline,
  boxSizing: 'border-box',
  height: vars.sizeControl,
  padding: `0 ${vars.space12}`,
  borderRadius: vars.radiusMark,
  outline: 'none',
  color: vars.ink2,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transitionProperty: 'color, background-color',
  transitionDuration: vars.durationControl,
  transitionTimingFunction: vars.easeOut,
  selectors: {
    '&[data-hovered], &[data-selected]': { color: vars.ink },
    '&[data-disabled]': { color: vars.inkDisabled, cursor: 'default' },
    // Aro de teclado hacia dentro: no se corta con la línea ni con la pista.
    '&[data-focus-visible]': focusInside,
  },
});

export const tab = recipe({
  base: tabBase,
  variants: {
    variant: {
      underline: {},
      pill: {
        height: `calc(${vars.sizeControl} - 2 * ${vars.insetMenu})`,
        selectors: {
          '&[data-hovered]:not([data-selected])': { background: vars.fill },
          '&[data-pressed]:not([data-selected])': { background: vars.fillPress, transition: 'none' },
        },
      },
    },
  },
});

/** El contenido va por encima del pulgar. */
export const piece = style({ position: 'relative' });

/**
 * Indicador. Anima `translate` y además `width`/`height`: el `SelectionIndicator` de React Aria copia el
 * valor calculado de cada propiedad en transición desde la pestaña anterior, y solo así se adapta a
 * pestañas de distinto ancho. Con `scale` haría falta medir en JS y deformaría el radio del pulgar.
 */
export const indicator = recipe({
  base: {
    position: 'absolute',
    boxSizing: 'border-box',
    pointerEvents: 'none',
    transitionProperty: 'translate, width, height',
    transitionDuration: vars.durationFloat,
    transitionTimingFunction: vars.easeOut,
    selectors: { [`${tabBase}[data-disabled] &`]: { opacity: vars.disabledOpacity } },
    '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
  },
  variants: {
    variant: {
      underline: {
        right: vars.space12,
        bottom: `calc(${vars.space2} * -0.5)`,
        left: vars.space12,
        height: vars.space2,
        borderRadius: vars.radiusPill,
        background: vars.tint,
      },
      pill: {
        inset: 0,
        borderRadius: vars.radiusMark,
        background: vars.thumbRaised,
        boxShadow: `${vars.controlHighlight}, ${vars.shadowRaised}`,
        transitionTimingFunction: vars.easeSpring,
      },
    },
  },
});

export const panel = style({
  minWidth: 0,
  borderRadius: vars.radiusMark,
  outline: 'none',
  color: vars.ink,
  font: vars.typeBody,
  selectors: {
    '&[data-focus-visible]': {
      outline: `${vars.focusRingWidth} solid ${vars.focusRing}`,
      outlineOffset: vars.focusRingOffset,
    },
  },
});
