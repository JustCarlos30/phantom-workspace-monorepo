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

/**
 * El aura de la voz. Por defecto es un portal en el canto de quien te escucha: humo de color que entra desde el borde como
 * niebla, cruzado por realces de facetas duras. Rodea a la ventana si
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
        {active ? (
          <>
            {/* El humo: ruido que deforma la luz y la deshace en volutas; se mueve despacio, como niebla. */}
            <svg className={styles.defs} focusable="false">
              <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
                <feTurbulence type="fractalNoise" baseFrequency="0.009 0.016" numOctaves="3" seed="7" result="noise">
                  {still ? null : <animate attributeName="baseFrequency" dur="17s" values="0.009 0.016;0.017 0.008;0.011 0.02;0.009 0.016" repeatCount="indefinite" />}
                </feTurbulence>
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="90" xChannelSelector="R" yChannelSelector="G" />
                <feGaussianBlur stdDeviation="9" />
              </filter>
            </svg>
            <span className={styles.smoke} style={{ filter: `url(#${filterId})` }}>
              <span className={styles.haze}>
                <span className={styles.light} />
              </span>
            </span>
            {/* Los realces: esquirlas de cristal que asoman del canto y una línea de facetas duras; nada en ellos es curvo. */}
            <span className={styles.spikes}>
              <span className={styles.shards} />
            </span>
            <span className={styles.facets}>
              <span className={styles.shards} />
            </span>
          </>
        ) : null}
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
