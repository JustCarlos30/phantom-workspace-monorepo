/**
 * Piezas comunes de las secciones de Ajustes: grupo, fila y el contexto que dice qué ajustes están conectados.
 * Las usan `Settings.tsx` y las secciones que viven en su propio archivo (`ModelsSection.tsx`).
 */
import { createContext, useContext, useId, type ReactNode } from 'react';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import type { SelectOption } from '../../components/Select/Select';
import * as styles from './Settings.css';

/** ¿Está conectado el ajuste con este nombre? Fuera de una ventana con lista (`facts.live`), todo lo está. */
export const Live = createContext<(name: string) => boolean>(() => true);
export const useLive = (name?: string) => {
  const live = useContext(Live);
  return name == null || live(name);
};

export interface GroupProps {
  /** Nombre del ajuste (`facts.live`): si no está conectado, el grupo lo dice y no enseña sus filas. */
  name?: string;
  title: string;
  description?: ReactNode;
  /** Algo a la derecha del título (una acción de grupo). */
  action?: ReactNode;
  children: ReactNode;
  /** Lo que va bajo la caja: una nota al pie. */
  footnote?: ReactNode;
}

/** Un grupo: título, la caja con sus filas y, si hace falta, una nota. */
export function Group({ name, title, description, action, children, footnote }: GroupProps) {
  const id = useId();
  const live = useLive(name);
  return (
    <section className={styles.group} aria-labelledby={id}>
      <header className={styles.groupHeader}>
        <div className={styles.groupText}>
          <h3 id={id} className={styles.groupTitle}>{title}</h3>
          {description != null && <p className={styles.groupDescription}>{description}</p>}
        </div>
        {live && action}
      </header>
      <div className={styles.box}>
        {live ? children : <Setting label="No conectado" description="Esta parte todavía no llega a la app: no hay nada que guardar aquí." isDisabled />}
      </div>
      {live && footnote != null && <p className={styles.footnote}>{footnote}</p>}
    </section>
  );
}

export interface SettingProps {
  /** Nombre del ajuste (`facts.live`): si no está conectado, la fila lo dice en lugar de su control. */
  name?: string;
  label: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  /** Algo antes del texto en lugar del icono (una marca). */
  lead?: ReactNode;
  /** El control: recibe los ids para nombrarse con la etiqueta y la descripción. */
  children?: ReactNode | ((ids: { labelId: string; labelText?: string; descriptionId?: string }) => ReactNode);
  /** El control va debajo, a todo el ancho (listas, deslizadores, campos largos). */
  stacked?: boolean;
  isDisabled?: boolean;
}

/** Una fila: qué es a la izquierda, el control a la derecha. */
export function Setting({ name, label, description, icon, lead, children: control, stacked: wide, isDisabled: disabled }: SettingProps) {
  const labelId = useId();
  const descriptionId = useId();
  const live = useLive(name);
  const children = live ? control : <span className={styles.meta}>No conectado</span>;
  const stacked = live && wide;
  const isDisabled = disabled || !live;
  const ids = { labelId, labelText: typeof label === 'string' ? label : undefined, descriptionId: description != null ? descriptionId : undefined };
  return (
    <div className={styles.setting} data-stacked={stacked ? '' : undefined} data-disabled={isDisabled ? '' : undefined}>
      {lead ?? (icon && <Icon name={icon} className={styles.settingIcon} />)}
      <div className={styles.settingText}>
        <span id={labelId} className={styles.settingLabel}>{label}</span>
        {description != null && <span id={descriptionId} className={styles.settingDescription}>{description}</span>}
      </div>
      {children != null && <div className={styles.settingControl}>{typeof children === 'function' ? children(ids) : children}</div>}
    </div>
  );
}

export const options = (pairs: readonly (readonly [string, string])[]): SelectOption[] => pairs.map(([id, label]) => ({ id, label }));
