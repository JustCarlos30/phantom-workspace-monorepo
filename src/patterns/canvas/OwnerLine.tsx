import { ownerLine, type Box } from './objects';
import styles from './OwnerLine.module.css';

export interface OwnerLineProps {
  from: Box;
  to: Box;
  /** `hover`: el cursor está en el objeto o en su chip. `selected`: el objeto está elegido (toma el color del proyecto). */
  mode: 'hover' | 'selected';
}

/**
 * La línea fina de un objeto hasta su sesión. Solo existe al pasar el cursor o al seleccionar: en reposo
 * el lienzo no se llena de cables. Se pinta en el plano, en sus unidades, bajo los nodos.
 *
 * @status alpha
 */
export function OwnerLine({ from, to, mode }: OwnerLineProps) {
  const { x1, y1, x2, y2 } = ownerLine(from, to);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.max(Math.abs(x2 - x1), 1);
  const height = Math.max(Math.abs(y2 - y1), 1);
  return (
    <svg className={styles.line} data-mode={mode} style={{ left, top, width, height }} viewBox={`0 0 ${width} ${height}`} overflow="visible" aria-hidden="true">
      <line x1={x1 - left} y1={y1 - top} x2={x2 - left} y2={y2 - top} />
      <circle cx={x1 - left} cy={y1 - top} r="3" />
      <circle cx={x2 - left} cy={y2 - top} r="3" />
    </svg>
  );
}
