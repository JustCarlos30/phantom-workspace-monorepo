import type { ComponentProps } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { Spinner } from '../../components/Spinner/Spinner';
import { cx } from '../../internal/cx';
import * as styles from './SetupBand.css';

/** `preparing`: se reserva la copia de trabajo. `installing`: se instalan sus dependencias. `failed`: falló. */
export type SetupBandState = 'preparing' | 'installing' | 'failed';
/** Qué falló: `worktree`, el nodo se quedó sin copia propia; `install`, la tiene pero sin dependencias. */
export type SetupBandStage = 'worktree' | 'install';

export interface SetupBandProps extends Omit<ComponentProps<'div'>, 'children'> {
  state: SetupBandState;
  stage?: SetupBandStage;
  /** Última línea de la instalación (mientras dura) o motivo del fallo. */
  detail?: string;
  /** Reintentar lo que falló. Sin él, el fallo se dice sin botón. */
  onRetry?: () => void;
  /** Hay un reintento pedido que aún no contestó. */
  retrying?: boolean;
}

const TITLE: Record<SetupBandState, Record<SetupBandStage, string>> = {
  preparing: { worktree: 'Preparando su copia de trabajo', install: 'Preparando su copia de trabajo' },
  installing: { worktree: 'Instalando dependencias en su copia', install: 'Instalando dependencias en su copia' },
  failed: { worktree: 'Sin copia propia: trabaja en la carpeta del proyecto', install: 'No se instalaron las dependencias de su copia' },
};

/**
 * Banda de preparación de la copia de trabajo de un nodo (sesión o terminal): se ve mientras el host reserva
 * el worktree e instala dependencias, y se queda si falla, con «Reintentar». Con todo listo no se pinta.
 *
 * @status alpha
 */
export function SetupBand({ state, stage = 'install', detail, onRetry, retrying = false, className, ...rest }: SetupBandProps) {
  const failed = state === 'failed';
  const line = detail?.split('\n').filter(Boolean).at(-1);
  return (
    <div role="status" {...rest} className={cx(styles.band, className)} data-setup-band="" data-state={state} data-stage={stage}>
      {failed ? <Icon name="error" size="sm" className={styles.bad} /> : <Spinner size="sm" className={styles.mark} />}
      <div className={styles.copy}>
        <p className={styles.title}>{TITLE[state][stage]}</p>
        {line ? (
          <p className={cx(styles.detail, failed ? undefined : styles.mono)} title={detail}>
            {line}
          </p>
        ) : null}
      </div>
      {failed && onRetry ? (
        <Button size="sm" variant="secondary" isDisabled={retrying} onPress={onRetry}>
          Reintentar
        </Button>
      ) : null}
    </div>
  );
}
