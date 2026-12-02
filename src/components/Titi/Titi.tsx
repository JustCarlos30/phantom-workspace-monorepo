import type { HTMLAttributes, Ref } from 'react';
import { cx } from '../cx';
import { STATUS_LABEL, StatusDot, type StatusKey } from '../Status/Status';
import styles from './Titi.module.css';

export type TitiSize = 'sm' | 'md' | 'lg' | 'xl';

/** Ánimo de Titi: sigue al estado del agente. `idle` es el reposo de la primera pantalla, sin agente aún. */
export type TitiMood = StatusKey | 'idle';

export interface TitiProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** `sm` en filas, `md` en barras, `lg` en paneles, `xl` en la primera pantalla. */
  size?: TitiSize;
  /** Estado del agente que representa. Cambia la cara y, salvo en reposo, añade su punto. */
  mood?: TitiMood;
  /** Flota y parpadea mientras trabaja. Con movimiento reducido queda quieto. */
  live?: boolean;
  /**
   * Nombre accesible (por ejemplo, el de la sesión). Sin él, Titi es decorativo y la pieza que lo
   * acompaña debe decir el estado en palabras.
   */
  label?: string;
  ref?: Ref<HTMLSpanElement>;
}

/** Cuerpo: cúpula y bajo con tres ondas. Caja 64 × 72. */
const BODY =
  'M8 32C8 18.7 18.7 8 32 8s24 10.7 24 24v30c0 4.4-3.6 8-8 8s-8-3.6-8-8c0 4.4-3.6 8-8 8s-8-3.6-8-8c0 4.4-3.6 8-8 8s-8-3.6-8-8V32Z';

function Eyes({ mood }: { mood: TitiMood }) {
  switch (mood) {
    case 'done':
      return (
        <g className={styles.stroke}>
          <path d="M20.5 36c1-2.6 5-2.6 6 0" />
          <path d="M37.5 36c1-2.6 5-2.6 6 0" />
        </g>
      );
    case 'error':
      return (
        <g className={styles.stroke}>
          <path d="M21 31.5l5 5M26 31.5l-5 5" />
          <path d="M38 31.5l5 5M43 31.5l-5 5" />
        </g>
      );
    case 'paused':
      return (
        <g className={styles.stroke}>
          <path d="M20.5 35h6" />
          <path d="M37.5 35h6" />
        </g>
      );
    case 'attention':
      return (
        <g className={styles.eyes}>
          <ellipse cx="23.5" cy="33" rx="3.6" ry="5.4" />
          <ellipse cx="40.5" cy="33" rx="3.6" ry="5.4" />
        </g>
      );
    default:
      return (
        <g className={styles.eyes}>
          <ellipse cx="23.5" cy="34" rx="3.2" ry="4.6" />
          <ellipse cx="40.5" cy="34" rx="3.2" ry="4.6" />
        </g>
      );
  }
}

/**
 * Titi, el fantasma de Phantom: la presencia de un agente. Su cara dice cómo va; el punto de estado lo
 * acompaña, y la palabra la pone la pieza que lo contiene (fila, nodo, barra).
 *
 * @status alpha
 */
export function Titi({ size = 'md', mood = 'idle', live = false, label, className, ...rest }: TitiProps) {
  const named = label != null && label !== '';
  // «Listo» no lleva punto: la cara ya sonríe y la palabra va al lado, como pide el contrato de color.
  const showDot = mood !== 'idle' && mood !== 'done' && size !== 'xl';
  return (
    <span
      {...rest}
      className={cx(styles.root, className)}
      data-size={size}
      data-mood={mood}
      data-live={live && mood === 'working' ? '' : undefined}
      role={named ? 'img' : undefined}
      aria-label={named ? (mood === 'idle' ? label : `${label}, ${STATUS_LABEL[mood]}`) : undefined}
      aria-hidden={named ? undefined : true}
    >
      <svg className={styles.svg} viewBox="0 0 64 72" focusable="false" aria-hidden="true">
        <path className={styles.body} d={BODY} />
        <g className={styles.face}>
          <Eyes mood={mood} />
        </g>
      </svg>
      {showDot && <StatusDot status={mood} live={live} className={styles.dot} />}
    </span>
  );
}
