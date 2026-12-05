/** Aviso en línea: plano elevado neutro con borde fino; el color va solo en el icono. */
import { createVar, style } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';

const bg = createVar();
const border = createVar();
const icon = createVar();

export const notice = recipe({
  base: {
    vars: { [bg]: vars.alertInfoBg, [border]: vars.alertInfoBorder, [icon]: vars.alertInfoSolid },
    display: 'flex',
    alignItems: 'flex-start',
    gap: vars.gapRelated,
    boxSizing: 'border-box',
    width: '100%',
    padding: vars.insetGroup,
    border: `${vars.line} solid ${border}`,
    borderRadius: vars.radiusGroup,
    background: bg,
    boxShadow: `${vars.controlHighlight}, ${vars.shadowRaised}`,
    color: vars.ink,
  },
  variants: {
    tone: {
      info: {},
      success: { vars: { [bg]: vars.alertSuccessBg, [border]: vars.alertSuccessBorder, [icon]: vars.alertSuccessSolid } },
      warning: { vars: { [bg]: vars.alertWarningBg, [border]: vars.alertWarningBorder, [icon]: vars.alertWarningInk } },
      danger: { vars: { [bg]: vars.alertDangerBg, [border]: vars.alertDangerBorder, [icon]: vars.alertDangerSolid } },
    },
  },
  defaultVariants: { tone: 'info' },
});

export type NoticeVariants = NonNullable<RecipeVariants<typeof notice>>;

/** El icono ocupa el alto de la primera línea del título para alinearse con ella. */
export const iconSlot = style({
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  height: vars.space20,
  color: icon,
});

export const body = style({
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  gap: vars.gapRelated,
  minWidth: 0,
});

export const copy = style({
  display: 'flex',
  flexDirection: 'column',
  gap: vars.gapStack,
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

export const actions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars.gapInline,
});

/**
 * Hueco del botón de cerrar (IconButton `xs`). El ajuste óptico va en este envoltorio propio, no
 * sobre el botón: sube y sale lo justo para centrarse en la primera línea y quedar cerca de la esquina.
 */
export const dismiss = style({
  display: 'flex',
  flex: 'none',
  margin: `calc(${vars.space2} * -1) calc(${vars.space2} * -1) 0 0`,
});
