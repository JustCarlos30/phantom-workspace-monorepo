/** Aviso flotante: vidrio compartido (`glass`). El tono solo colorea el icono, nunca el fondo. */
import { createVar, globalStyle, keyframes, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { glass } from '../../internal/materials.css';
import { vars } from '../../tokens/index.ts';

const icon = createVar();

const slideIn = keyframes({ from: { opacity: 0, transform: `translateX(${vars.toastShift})` } });
const slideOut = keyframes({ to: { opacity: 0, transform: `translateX(${vars.toastShift})` } });
const fadeIn = keyframes({ from: { opacity: 0 } });
const fadeOut = keyframes({ to: { opacity: 0 } });

/** Con movimiento reducido solo cambia la opacidad. */
const reduced = (name: string) => ({ '@media': { '(prefers-reduced-motion: reduce)': { animationName: name } } });

export const toast = recipe({
  base: [
    glass,
    {
      vars: { [icon]: vars.alertInfoSolid },
      display: 'flex',
      alignItems: 'flex-start',
      gap: vars.gapRelated,
      boxSizing: 'border-box',
      width: vars.widthToast,
      maxWidth: '100%',
      padding: vars.insetGroup,
      borderRadius: vars.radiusGroup,
      color: vars.ink,
      font: vars.typeBody,
      letterSpacing: vars.trackingBody,
    },
  ],
  variants: {
    tone: {
      info: {},
      success: { vars: { [icon]: vars.alertSuccessSolid } },
      warning: { vars: { [icon]: vars.alertWarningInk } },
      danger: { vars: { [icon]: vars.alertDangerSolid } },
    },
    /** Entra y sale por la derecha; sale más rápido. */
    state: {
      entering: {
        animation: `${slideIn} ${vars.durationFloat} ${vars.easeSpring} both`,
        ...reduced(fadeIn),
      },
      visible: {},
      exiting: {
        animation: `${slideOut} ${vars.durationExit} ${vars.easeInOut} forwards`,
        ...reduced(fadeOut),
      },
    },
  },
  defaultVariants: { tone: 'info', state: 'visible' },
});

export type ToastVariants = NonNullable<RecipeVariants<typeof toast>>;

/** El icono ocupa la altura de la línea del título para quedar centrado con él. */
export const iconSlot = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  height: '1lh',
  color: icon,
  font: vars.typeControl,
});

export const body = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapStack,
  minWidth: 0,
});

export const title = style({
  color: vars.ink,
  font: vars.typeControl,
  letterSpacing: vars.trackingControl,
});

export const text = style({
  color: vars.ink2,
  font: vars.typeSupport,
  letterSpacing: vars.trackingSupport,
  textWrap: 'pretty',
});

export const action = style({
  display: 'flex',
  paddingTop: vars.space8,
});

/** Hueco del botón de cerrar (IconButton `xs`): el ajuste óptico va aquí, no sobre el botón. */
export const dismiss = style({
  display: 'flex',
  flex: 'none',
  margin: `calc(${vars.space2} * -1) calc(${vars.space2} * -1) calc(${vars.space2} * -1) 0`,
});

/** Región: abajo a la derecha, el más nuevo al final. No tapa los clics fuera de los avisos. */
export const region = style({
  position: 'fixed',
  right: vars.insetWindow,
  bottom: vars.insetWindow,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: vars.gapRelated,
  maxWidth: `calc(100vw - ${vars.insetWindow} * 2)`,
  zIndex: vars.zToast,
  pointerEvents: 'none',
});

globalStyle(`${region} > *`, { pointerEvents: 'auto' });
