import { useId, type CSSProperties, type HTMLAttributes, type Ref } from 'react';
import { cx } from '../../components/cx';
import styles from './VoiceAura.module.css';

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

/** Las olas de la niebla: del frente ancho y difuso al fino y vivo. Frecuencias bajas, para que ondulen en largo. */
const WAVES = [
  { seed: 3, from: '0.004 0.007', to: '0.007 0.004', dur: '23s', scale: 150, blur: 16 },
  { seed: 11, from: '0.006 0.011', to: '0.011 0.006', dur: '17s', scale: 120, blur: 9 },
  { seed: 29, from: '0.01 0.016', to: '0.016 0.009', dur: '11s', scale: 80, blur: 5 },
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
    const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return (
      <div {...rest} ref={ref} className={cx(styles.root, className)} data-variant="border" data-active={active ? '' : undefined} aria-hidden="true">
        {active
          ? WAVES.map((wave, index) => (
              // Cada ola es la misma luz deformada por un ruido distinto: tres frentes de niebla que se cruzan.
              <span key={wave.seed} className={styles.smoke} data-wave={index} style={{ filter: `url(#${filterId}-${index})` }}>
                <svg className={styles.defs} focusable="false">
                  <filter id={`${filterId}-${index}`} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
                    <feTurbulence type="fractalNoise" baseFrequency={wave.from} numOctaves="2" seed={wave.seed} result="noise">
                      {still ? null : <animate attributeName="baseFrequency" dur={wave.dur} values={`${wave.from};${wave.to};${wave.from}`} repeatCount="indefinite" />}
                    </feTurbulence>
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale={wave.scale} xChannelSelector="R" yChannelSelector="G" />
                    <feGaussianBlur stdDeviation={wave.blur} />
                  </filter>
                </svg>
                <span className={styles.haze}>
                  <span className={styles.light} />
                </span>
              </span>
            ))
          : null}
      </div>
    );
  }
  return (
    <div {...rest} ref={ref} className={cx(styles.root, className)} data-active={active ? '' : undefined} aria-hidden="true">
      <div className={styles.swirl}>
        {RINGS.map((ring) => (
          <span key={ring} className={styles.ring} style={{ '--aura-i': ring } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
