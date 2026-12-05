/**
 * El aura de la voz. `--voice-x` / `--voice-y` (dónde está Titi) y `--voice-level` (0–1) los hereda de quien
 * monta la mesa; no son tokens del sistema sino entradas del patrón, por eso van como `var()` con respaldo.
 *
 * Rendimiento (ADR 0010 §7): solo se animan `rotate`, `scale` y `opacity`, todo compuesto en GPU. El ruido
 * de la niebla es estático (antes tres `<animate>` SMIL infinitos re-rasterizaban el filtro en cada
 * fotograma) y va en la propia luz que gira, así el filtro se pinta una vez y luego solo se rota la capa.
 * La voz ya no mueve la profundidad de las máscaras (eso recalculaba cuatro degradados por fotograma):
 * solo enciende la opacidad. Toda animación infinita es `pausable`.
 */
import { createVar, globalStyle, keyframes, style } from '@vanilla-extract/css';
import { pausable } from '../../internal/motion.css';
import { vars } from '../../tokens/index.ts';

const level = createVar();
const originX = createVar();
const originY = createVar();
const light = createVar();
const ringIndex = createVar();
const violet = createVar();
const indigo = createVar();
const veil = createVar();
const depth = createVar();

/** Índice del anillo (0–5), para colocarlo y desfasarlo. Lo escribe el componente. */
export { ringIndex };

export const root = style({
  vars: {
    [level]: 'var(--voice-level, 0)',
    [originX]: 'var(--voice-x, 50%)',
    [originY]: 'var(--voice-y, 100%)',
    [light]: `conic-gradient(
      transparent,
      ${vars.sysPurple} 10%,
      transparent 20%,
      transparent 28%,
      ${vars.sysBlue} 36%,
      transparent 46%,
      transparent 52%,
      ${vars.sysCyan} 60%,
      transparent 70%,
      transparent 78%,
      ${vars.sysPink} 88%,
      transparent
    )`,
  },
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  opacity: 0,
  pointerEvents: 'none',
  transition: `opacity ${vars.durationFloat} ${vars.easeOut}`,
  selectors: {
    '&[data-active]': { opacity: `calc(0.3 + ${level} * 0.4)` },
  },
});

/* ---------- Vórtice ---------- */

/** Todo el remolino se recoge en Titi al callar y sale de él al empezar. */
export const swirl = style({
  position: 'absolute',
  inset: 0,
  transformOrigin: `${originX} ${originY}`,
  scale: '0',
  transition: `scale ${vars.durationFloat} ${vars.easeOut}`,
  selectors: {
    [`${root}[data-active] &`]: { scale: '1' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } },
});

/** Cae hacia dentro girando, cada vez más deprisa, y se apaga al llegar. */
const sink = keyframes({
  '0%': { opacity: 0, rotate: `calc(${ringIndex} * 47deg)`, scale: '1' },
  '18%': { opacity: 1 },
  '80%': { opacity: 1 },
  '100%': { opacity: 0, rotate: `calc(${ringIndex} * 47deg + 300deg)`, scale: '0' },
});

/** Un anillo: brazos de luz en corona. Quieto, cada uno más adentro que el anterior. */
export const ring = style([
  pausable,
  {
    position: 'absolute',
    top: originY,
    left: originX,
    width: '240vmax',
    height: '240vmax',
    borderRadius: vars.radiusPill,
    background: light,
    translate: '-50% -50%',
    rotate: `calc(${ringIndex} * 47deg)`,
    scale: `calc(1 - ${ringIndex} / 6)`,
    mask: `radial-gradient(closest-side, transparent 64%, ${vars.ink} 78%, transparent 92%)`,
    selectors: {
      [`${root}[data-active] &`]: {
        animationName: sink,
        animationDuration: '4.2s',
        animationTimingFunction: 'cubic-bezier(0.5, 0, 0.9, 0.6)',
        animationIterationCount: 'infinite',
        animationDelay: `calc(${ringIndex} * -0.7s)`,
      },
    },
    '@media': {
      '(prefers-reduced-motion: reduce)': { selectors: { [`${root}[data-active] &`]: { animation: 'none' } } },
    },
  },
]);

/* ---------- Canto ---------- */

/*
 * Niebla en la orilla de quien escucha. Sin borde ni figura: tres olas de la misma luz, cada una deformada
 * por un ruido distinto, que entran desde el canto. La voz las enciende, la fina más que la ancha.
 * --aura-width (opcional, del contenedor) es la unidad de fondo.
 */
export const border = style({
  vars: {
    // Una sola familia, la de Titi: violeta, índigo y azul, con un velo lila. Nada de arcoíris.
    [violet]: vars.sysPurple,
    [indigo]: `color-mix(in oklab, ${vars.sysPurple}, ${vars.sysBlue})`,
    [veil]: `color-mix(in oklab, ${vars.sysPurple} 55%, ${vars.titiBody})`,
    [light]: `conic-gradient(
      transparent,
      ${violet} 10%,
      ${indigo} 22%,
      transparent 34%,
      transparent 40%,
      ${vars.sysBlue} 50%,
      ${indigo} 58%,
      transparent 68%,
      ${veil} 78%,
      ${violet} 88%,
      transparent
    )`,
  },
  borderRadius: 'inherit',
  selectors: { '&[data-active]': { opacity: 1 } },
});

export const defs = style({ position: 'absolute', width: 0, height: 0 });

/** El oleaje: cada ola entra y se retira a su ritmo. */
const swell = keyframes({ '50%': { scale: '1.03' } });
const turn = keyframes({ to: { rotate: '360deg' } });

const unit = `var(--aura-width, ${vars.space6})`;

/** Una ola: su opacidad sigue la voz; su profundidad es fija (la de media voz del diseño original). */
export const smoke = style([
  pausable,
  {
    vars: { [depth]: `calc(${unit} * 13.5)` },
    position: 'absolute',
    inset: 0,
    opacity: `calc(0.35 + ${level} * 0.3)`,
    animation: `${swell} 9s ${vars.easeInOut} infinite`,
    selectors: {
      '&[data-wave="1"]': {
        vars: { [depth]: `calc(${unit} * 10.5)` },
        opacity: `calc(0.4 + ${level} * 0.45)`,
        animationDuration: '6s',
        animationDelay: '-2s',
      },
      '&[data-wave="2"]': {
        vars: { [depth]: `calc(${unit} * 8)` },
        opacity: `calc(0.3 + ${level} * 0.7)`,
        animationDuration: '4s',
        animationDelay: '-1s',
      },
    },
    '@media': { '(prefers-reduced-motion: reduce)': { animation: 'none' } },
  },
]);

/** La franja de la orilla. */
export const haze = style({
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  borderRadius: 'inherit',
  mask: [
    `linear-gradient(to bottom, ${vars.ink}, transparent ${depth})`,
    `linear-gradient(to top, ${vars.ink}, transparent ${depth})`,
    `linear-gradient(to right, ${vars.ink}, transparent ${depth})`,
    `linear-gradient(to left, ${vars.ink}, transparent ${depth})`,
  ].join(', '),
});

/** La luz que gira, deformada por el ruido de su ola (el filtro lo pone el componente). */
export const lightLayer = style([
  pausable,
  {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: '240%',
    aspectRatio: '1',
    background: light,
    translate: '-50% -50%',
    willChange: 'rotate',
    animation: `${turn} 13s linear infinite`,
    '@media': { '(prefers-reduced-motion: reduce)': { animation: 'none' } },
  },
]);

globalStyle(`${smoke}[data-wave="1"] ${lightLayer}`, { animationDuration: '19s', animationDirection: 'reverse' });
globalStyle(`${smoke}[data-wave="2"] ${lightLayer}`, { animationDuration: '8s' });
