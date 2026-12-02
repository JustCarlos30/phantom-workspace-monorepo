import type { ReactNode } from 'react';
import '../../foundations/specimen.css';
import styles from './Specimen.module.css';

export { Section, TablaTokens, ThemePair, Uso } from '../../foundations/ColorKit';
export type { Caso, FilaToken } from '../../foundations/ColorKit';

/** Marco de espécimen de una página de componente: mismo lienzo que Foundations. */
export function Specimen({ children }: { children: ReactNode }) {
  return <div className="spec">{children}</div>;
}

/** Fila de casos con su nombre debajo. */
export function Cases({ label, children }: { label: string; children: ReactNode }) {
  return <ul className={styles.cases} aria-label={label}>{children}</ul>;
}

export function Case({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className={styles.case}>
      <div className={styles.piece}>{children}</div>
      <span className={styles.name}>{name}</span>
    </li>
  );
}

/** Pila vertical de filas de casos dentro de una columna de tema. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>;
}

/** Fondo con ambiente y color para enseñar el vidrio: sin algo detrás, el vidrio no se ve. */
export function Backdrop({ children }: { children: ReactNode }) {
  return <div className={styles.backdrop}>{children}</div>;
}
