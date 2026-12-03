import type { CSSProperties, HTMLAttributes, Ref } from 'react';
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
 * El aura de la voz. Por defecto es un canto de luz que gira alrededor de quien te escucha: la ventana si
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
  if (variant === 'border') {
    return (
      <div {...rest} ref={ref} className={cx(styles.root, className)} data-variant="border" data-active={active ? '' : undefined} aria-hidden="true">
        {active ? <span className={styles.light} /> : null}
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
