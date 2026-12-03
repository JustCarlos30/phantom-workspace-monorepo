import type { CSSProperties, HTMLAttributes, Ref } from 'react';
import { cx } from '../../components/cx';
import styles from './VoiceAura.module.css';

export interface VoiceAuraProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Phantom te escucha. */
  active?: boolean;
  ref?: Ref<HTMLDivElement>;
}

const RINGS = [0, 1, 2, 3, 4, 5];

/**
 * El aura de la voz: un vórtice. Mientras hablas, anillos de luz nacen en el borde de la mesa y caen girando
 * hacia Titi, que es quien escucha; al callar, todo se recoge en él. Va sobre el lienzo y bajo los
 * instrumentos, y no recibe el puntero. Hereda de un ancestro `--voice-x` / `--voice-y` (dónde está Titi;
 * por defecto, abajo en el centro) y `--voice-level` (0 a 1, el volumen), que quien monta la mesa escribe
 * sin volver a pintar React. Decorativa: que Phantom escucha lo dicen Titi y el campo («Te escucho…»).
 *
 * @status alpha
 */
export function VoiceAura({ active = false, className, ref, ...rest }: VoiceAuraProps) {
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
