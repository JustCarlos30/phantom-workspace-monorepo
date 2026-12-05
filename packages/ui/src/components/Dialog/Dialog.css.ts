/**
 * Diálogo: velo opaco y ventana flotante con el radio y el relleno mayores del sistema.
 *
 * Ni el velo ni la ventana llevan `backdrop-filter`: la ventana entra con escala sobre un velo que ya tapa
 * lo de detrás, y un desenfoque de `--ph-glass-blur` recalculado en cada frame de la entrada era caro sin
 * que se viera. La ventana es opaca (`--ph-bg-elevated`) con el canto, el brillo y la sombra del vidrio.
 */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { veilIn } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';
import { fadeOut, floatMotion } from '../Popover/Popover.css';

/** Velo: atenúa lo de detrás y centra la ventana. */
export const overlay = style({
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  padding: vars.insetWindow,
  background: vars.bgScrim,
  zIndex: vars.zScrim,
  selectors: {
    '&[data-entering]': { animation: `${veilIn} ${vars.durationFloat} ${vars.easeOut}` },
    '&[data-exiting]': { animation: `${fadeOut} ${vars.durationExit} ${vars.easeInOut} forwards` },
  },
});

const width = createVar();

/** Ventana: entra con escala leve y opacidad; sale más rápido. */
export const windowFrame = recipe({
  base: [
    floatMotion,
    {
      vars: { [width]: vars.widthDialog },
      display: 'flex',
      boxSizing: 'border-box',
      width,
      maxWidth: '100%',
      maxHeight: '100%',
      border: `${vars.line} solid ${vars.border}`,
      borderRadius: vars.radiusWindow,
      outline: 'none',
      background: vars.bgElevated,
      boxShadow: `${vars.glassHighlight}, ${vars.shadowFloat}`,
      color: vars.ink,
      font: vars.typeBody,
      letterSpacing: vars.trackingBody,
      zIndex: vars.zModal,
    },
  ],
  variants: {
    size: {
      sm: { vars: { [width]: vars.widthDialogSm } },
      md: {},
    },
  },
  defaultVariants: { size: 'md' },
});

export type DialogVariants = NonNullable<RecipeVariants<typeof windowFrame>>;

/** Fija en la página (especímenes): no entra en el apilado de lo flotante. */
export const fixed = style({ maxHeight: 'none', zIndex: 'auto' });

export const content = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapGroup,
  boxSizing: 'border-box',
  minWidth: 0,
  padding: vars.insetWindow,
  overflow: 'auto',
  borderRadius: 'inherit',
  outline: 'none',
});

export const header = style({ display: 'flex', flexDirection: 'column', gap: vars.gapInline });

export const title = style({
  margin: 0,
  color: vars.ink,
  font: vars.typeHeadline,
  letterSpacing: vars.trackingHeadline,
});

export const description = style({
  margin: 0,
  color: vars.ink2,
  font: vars.typeBody,
  letterSpacing: vars.trackingBody,
  textWrap: 'pretty',
});

export const body = style({ display: 'flex', flexDirection: 'column', gap: vars.gapRelated, minWidth: 0 });

export const footer = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: vars.gapInline,
});
