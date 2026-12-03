import type { HTMLAttributes, Ref } from 'react';
import { cx } from '../../components/cx';
import styles from './VoiceAura.module.css';

export interface VoiceAuraProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Phantom te escucha. */
  active?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/**
 * El aura de la voz, con el formato de Siri: mientras hablas, un canto de luz recorre el borde de toda la
 * mesa y late con tu voz. Va sobre el lienzo y bajo los instrumentos, y no recibe el puntero. Sigue el
 * volumen con la propiedad `--voice-level` (0 a 1), que hereda de un ancestro (quien monta la mesa la
 * escribe sin volver a pintar React); sin ella, gira sola. Decorativa: que Phantom escucha lo dicen Titi y
 * el campo («Te escucho…»).
 *
 * @status alpha
 */
export function VoiceAura({ active = false, className, ref, ...rest }: VoiceAuraProps) {
  return <div {...rest} ref={ref} className={cx(styles.root, className)} data-active={active ? '' : undefined} aria-hidden="true" />;
}
