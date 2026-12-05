import { assignInlineVars } from '@vanilla-extract/dynamic';
import { useId, type HTMLAttributes, type Ref } from 'react';
import { cx } from '../../internal/cx';
import * as css from './VoiceAura.css';

export interface VoiceAuraProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Phantom te escucha. */
  active?: boolean;
  /**
   * `border` (por defecto): la luz recorre el canto de lo que te escucha (la mesa o un nodo). `vortex`: anillos
   * que caen desde el borde hacia Titi, por toda la mesa.
   */
  variant?: 'border' | 'vortex';
  ref?: Ref<HTMLDivElement>;
}

const RINGS = [0, 1, 2, 3, 4, 5];

/**
 * Las olas de la niebla: del frente ancho y difuso al fino y vivo. Frecuencias bajas, para que ondulen en
 * largo. El ruido es estático (sin SMIL): el movimiento lo da el giro de la luz, que se compone en GPU.
 */
const WAVES = [
  { seed: 3, frequency: '0.0055 0.0055', scale: 150, blur: 16 },
  { seed: 11, frequency: '0.0085 0.0085', scale: 120, blur: 9 },
  { seed: 29, frequency: '0.013 0.0125', scale: 80, blur: 5 },
];
/**
 * El aura de la voz. Por defecto es niebla en el canto de quien te escucha: tres olas de color, sin borde ni figura,
 * que entran desde la orilla y avanzan con la voz. Rodea a la ventana si
 * hablas con Phantom, el nodo si hablas con una sesión; ocupa a su contenedor posicionado y hereda su radio.
 * Con `variant="vortex"` es el remolino entero: mientras hablas, anillos de luz nacen en el borde de la mesa y caen girando
 * hacia Titi, que es quien escucha; al callar, todo se recoge en él. Va sobre el lienzo y bajo los
 * instrumentos, y no recibe el puntero. Hereda de un ancestro `--voice-x` / `--voice-y` (dónde está Titi;
 * por defecto, abajo en el centro) y `--voice-level` (0 a 1, el volumen), que quien monta la mesa escribe
 * sin volver a pintar React. Decorativa: que Phantom escucha lo dicen Titi y el campo («Te escucho…»).
 *
 * @status alpha
 */
export function VoiceAura({ active = false, variant = 'border', className, ref, ...rest }: VoiceAuraProps) {
  const filterId = `aura-smoke-${useId().replace(/\W/g, '')}`;
  if (variant === 'border') {
    return (
      <div {...rest} ref={ref} className={cx(css.root, css.border, className)} data-active={active ? '' : undefined} aria-hidden="true">
        {active ? (
          <>
            {/* Los tres ruidos, una vez por aura. */}
            <svg className={css.defs} focusable="false">
              {WAVES.map((wave, index) => (
                <filter key={wave.seed} id={`${filterId}-${index}`} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
                  <feTurbulence type="fractalNoise" baseFrequency={wave.frequency} numOctaves="2" seed={wave.seed} result="noise" />
                  <feDisplacementMap in="SourceGraphic" in2="noise" scale={wave.scale} xChannelSelector="R" yChannelSelector="G" />
                  <feGaussianBlur stdDeviation={wave.blur} />
                </filter>
              ))}
            </svg>
            {WAVES.map((wave, index) => (
              // Cada ola es la misma luz deformada por un ruido distinto: tres frentes de niebla que se cruzan.
              <span key={wave.seed} className={css.smoke} data-wave={index}>
                <span className={css.haze}>
                  <span className={css.lightLayer} style={{ filter: `url(#${filterId}-${index})` }} />
                </span>
              </span>
            ))}
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div {...rest} ref={ref} className={cx(css.root, className)} data-active={active ? '' : undefined} aria-hidden="true">
      <div className={css.swirl}>
        {RINGS.map((ring) => (
          <span key={ring} className={css.ring} style={assignInlineVars({ [css.ringIndex]: String(ring) })} />
        ))}
      </div>
    </div>
  );
}
