import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import type { CanvasDetail } from './types';
import styles from './NodeHead.module.css';

export interface NodeHeadState {
  tone?: StatusKey;
  word: string;
  /** Al lado de la palabra: qué pide, qué hace, el host. No sale lejos. */
  reason?: string;
  /** Pulso del punto mientras trabaja. */
  live?: boolean;
  /** Pinta la palabra en su color: solo lo que te bloquea (amarillo o rojo). Por defecto, el rojo siempre. */
  emphasize?: boolean;
}

export interface NodeHeadProps {
  icon: IconName;
  title: string;
  detail: CanvasDetail;
  state?: NodeHeadState;
  /** Controles a la derecha del título, solo cerca (vista, comentarios, menú, cerrar). */
  controls?: ReactNode;
  /** A la derecha del título fuera de la banda cercana (el conteo de comentarios). */
  glance?: ReactNode;
  /** Tras la palabra del estado (el chip «de <sesión>»). */
  extra?: ReactNode;
  /** Hace cuánto, solo cerca. */
  age?: string;
}

/**
 * La cabecera de todo lo que vive en el lienzo: marca, título y la línea de estado (punto o icono más
 * palabra, motivo, dueño y hace cuánto). La comparten `SessionNode` y `ObjectNode` (inconsistencia 1).
 * Su tamaño sigue la banda: lejos y a media distancia, el texto va en unidades del plano.
 *
 * @status alpha
 */
export function NodeHead({ icon, title, detail, state, controls, glance, extra, age }: NodeHeadProps) {
  const near = detail === 'near';
  const emphasize = state?.emphasize ?? state?.tone === 'error';
  return (
    <header className={styles.head} data-detail={detail}>
      <div className={styles.titleline}>
        <Icon name={icon} size={near ? 'md' : 'lg'} className={styles.brand} />
        <h3 className={styles.title}>{title}</h3>
        {near ? controls : glance}
      </div>
      {state || extra || (near && age) ? (
        <div className={styles.stateline}>
          {state ? (
            <span className={styles.state} data-tone={emphasize ? state.tone : undefined}>
              {state.tone === 'done' ? (
                <Icon name="check" size={near ? 'sm' : 'lg'} className={styles.check} />
              ) : state.tone === 'error' ? (
                <Icon name="error" size={near ? 'sm' : 'lg'} className={styles.bad} />
              ) : state.tone ? (
                <StatusDot status={state.tone} live={state.live} className={styles.mark} />
              ) : null}
              {state.word}
            </span>
          ) : null}
          {state?.reason && detail !== 'far' ? (
            <span className={styles.reason} title={state.reason}>
              {state.reason}
            </span>
          ) : null}
          {extra}
          {near && age ? <span className={styles.age}>{age}</span> : null}
        </div>
      ) : null}
    </header>
  );
}
