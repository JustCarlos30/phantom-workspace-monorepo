import type { HTMLAttributes, Ref } from 'react';
import { cx } from '../../components/cx';
import styles from './VoiceAura.module.css';

export interface VoiceAuraProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Phantom te escucha. */
  active?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/**
 * El aura de la voz: mientras hablas, la luz de Titi sube desde Phantom y recorre el canto de la mesa. Va
 * sobre el lienzo y bajo los instrumentos, y no recibe el puntero. Sigue el volumen con la propiedad
 * `--voice-level` (0 a 1), que quien la monta escribe en su `ref` sin volver a pintar React; sin ella,
 * respira sola. Decorativa: que Phantom escucha lo dicen el campo («Te escucho…») y su botón.
 *
 * @status alpha
 */
export function VoiceAura({ active = false, className, ref, ...rest }: VoiceAuraProps) {
  return <div {...rest} ref={ref} className={cx(styles.root, className)} data-active={active ? '' : undefined} aria-hidden="true" />;
}
