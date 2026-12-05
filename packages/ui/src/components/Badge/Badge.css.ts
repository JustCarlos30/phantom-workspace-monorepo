/** Conteo: cápsula mínima con cifras tabulares. Neutral = relleno con relieve fino. */
import { createVar } from '@vanilla-extract/css';
import { recipe, type RecipeVariants } from '@vanilla-extract/recipes';
import { vars } from '../../tokens/index.ts';
import { dotColor, dotHaloShadow } from '../Status/Status.css';

const bg = createVar();
const ink = createVar();
const relief = createVar();

/** Tono fuerte: número sobre relleno vivo y opaco, nunca un lavado. */
const strong = (fill: string, onFill: string) => ({
  vars: { [bg]: fill, [ink]: onFill, [relief]: `${vars.actionHighlight}, ${vars.controlShadow}` },
});

export const badge = recipe({
  base: {
    vars: { [bg]: vars.fill, [ink]: vars.ink2, [relief]: `${vars.controlHighlight}, ${vars.controlEdge}` },
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    minWidth: vars.space20,
    height: vars.space20,
    padding: `0 ${vars.space6}`,
    borderRadius: vars.radiusPill,
    background: bg,
    boxShadow: relief,
    color: ink,
    font: vars.typeMicro,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: vars.trackingMicro,
    whiteSpace: 'nowrap',
  },
  variants: {
    variant: {
      count: {},
      /** Solo el punto, sin número. El color sale de `dotColor`, el mismo de StatusDot. */
      dot: {
        vars: { [dotColor]: vars.ink3, [bg]: dotColor, [relief]: 'none' },
        width: vars.space8,
        minWidth: 0,
        height: vars.space8,
        padding: 0,
      },
    },
    tone: {
      neutral: {},
      attention: strong(vars.attention, vars.onSys),
      danger: strong(vars.dangerFill, vars.onDanger),
    },
  },
  compoundVariants: [
    // El punto vivo lleva el halo de los puntos de estado.
    { variants: { variant: 'dot', tone: 'attention' }, style: { vars: { [dotColor]: vars.attention, [bg]: dotColor, [relief]: dotHaloShadow } } },
    { variants: { variant: 'dot', tone: 'danger' }, style: { vars: { [dotColor]: vars.sysRed, [bg]: dotColor, [relief]: dotHaloShadow } } },
  ],
  defaultVariants: { variant: 'count', tone: 'neutral' },
});

export type BadgeVariants = NonNullable<RecipeVariants<typeof badge>>;
