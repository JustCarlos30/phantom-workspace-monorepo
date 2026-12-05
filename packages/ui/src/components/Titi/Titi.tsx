import { type CSSProperties, type HTMLAttributes, memo, type Ref } from 'react';
import { graphicLabel } from '../../internal/a11y';
import { cx } from '../../internal/cx';
import { StatusDot } from '../Status/Status';
import { isLiveStatus, STATUS_LABEL, type StatusKey } from '../Status/status';
import * as styles from './Titi.css';

export type TitiSize = NonNullable<styles.TitiVariants['size']>;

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
   * Punto de estado en la esquina. Sin él, la cara sola dice el ánimo y la palabra la pone quien lo
   * contiene (el dock, con su voz). Por defecto, sí.
   */
  dot?: boolean;
  /**
   * Nombre accesible (por ejemplo, el de la sesión). Sin él, Titi es decorativo y la pieza que lo
   * acompaña debe decir el estado en palabras.
   */
  label?: string;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Silueta canónica de V3 (`titi/ghost.js` · SILUETA) con u = 10 y origen en la esquina de arriba del cuerpo:
 * cuerpo de 6u con domo de radio 1u y lados rectos hasta 6u, cuatro lóbulos de 0,75u abajo y brazos de
 * radio 1u que salen 1u por lado entre y = 3u y 5u. Caja cuadrada de 9u.
 */
const BODY = 'M0 10A10 10 0 0 1 10 0H50A10 10 0 0 1 60 10V60A7.5 7.5 0 0 1 45 60A7.5 7.5 0 0 1 30 60A7.5 7.5 0 0 1 15 60A7.5 7.5 0 0 1 0 60Z';
const VIEW = { x: -15, y: -11, size: 90 } as const;
const VIEWBOX = `${VIEW.x} ${VIEW.y} ${VIEW.size} ${VIEW.size}`;

/** Ojos B: 1u × 2u, hueco 1u, de y = 3u a 5u. Cada ánimo cambia alto y elevación (tabla SHAPES de ghost.js). */
interface Eye {
  h: number;
  lift: number;
  dome?: boolean;
}
const U = 10;
const EYE_X = [15, 35] as const;
const EYE_BOTTOM = 50;
const EYES: Record<TitiMood, readonly [Eye, Eye]> = {
  idle: [{ h: 2, lift: 0 }, { h: 2, lift: 0 }], // neutro
  working: [{ h: 1, lift: 0.5 }, { h: 1, lift: 0.5 }], // concentrado
  attention: [{ h: 2.25, lift: 0 }, { h: 2.25, lift: 0 }], // atento
  error: [{ h: 2, lift: 0 }, { h: 1, lift: 0 }], // duda: el ojo derecho distinto
  done: [{ h: 1.25, lift: 0.75, dome: true }, { h: 1.25, lift: 0.75, dome: true }], // contento
  paused: [{ h: 0.5, lift: 0.25 }, { h: 0.5, lift: 0.25 }], // cerrado
};

/**
 * Origen del parpadeo por ánimo: el centro de la caja de los ojos, en % del SVG de la cara. Antes era
 * `transform-box: fill-box` sobre un `<g>`; ahora el parpadeo transforma el SVG entero (compositor).
 */
const BLINK_ORIGIN = Object.fromEntries(
  (Object.keys(EYES) as TitiMood[]).map((mood) => {
    const eyes = EYES[mood];
    const top = Math.min(...eyes.map((eye) => EYE_BOTTOM - (eye.lift + eye.h) * U));
    const bottom = Math.max(...eyes.map((eye) => EYE_BOTTOM - eye.lift * U));
    const x = (EYE_X[0] + EYE_X[1] + U) / 2;
    const pct = (value: number, origin: number) => `${(((value - origin) / VIEW.size) * 100).toFixed(2)}%`;
    return [mood, { transformOrigin: `${pct(x, VIEW.x)} ${pct((top + bottom) / 2, VIEW.y)}` }];
  }),
) as Record<TitiMood, CSSProperties>;

/** El cuerpo no depende de nada: un solo SVG compartido por todos los Titi. */
const Body = memo(function Body() {
  return (
    <svg className={styles.body} viewBox={VIEWBOX} focusable="false" aria-hidden="true">
      <rect x={-10} y={30} width={15} height={20} rx={10} />
      <rect x={55} y={30} width={15} height={20} rx={10} />
      <path d={BODY} />
    </svg>
  );
});

const Face = memo(function Face({ mood }: { mood: TitiMood }) {
  return (
    <svg className={styles.face} style={BLINK_ORIGIN[mood]} viewBox={VIEWBOX} focusable="false" aria-hidden="true">
      {EYES[mood].map((eye, index) => {
        const height = eye.h * U;
        const y = EYE_BOTTOM - eye.lift * U - height;
        return <rect key={index} x={EYE_X[index]} y={y} width={U} height={height} rx={eye.dome ? U / 2 : U / 4} />;
      })}
    </svg>
  );
});

/**
 * Titi, el fantasma de Phantom: la presencia de un agente. Su cara dice cómo va; el punto de estado lo
 * acompaña, y la palabra la pone la pieza que lo contiene (fila, nodo, barra).
 *
 * @status alpha
 */
export function Titi({ size = 'md', mood = 'idle', live = false, dot = true, label, className, ...rest }: TitiProps) {
  const name = label ? (mood === 'idle' ? label : `${label}, ${STATUS_LABEL[mood]}`) : undefined;
  // «Listo» no lleva punto: la cara ya sonríe y la palabra va al lado, como pide el contrato de color.
  const showDot = dot && mood !== 'idle' && mood !== 'done' && size !== 'xl';
  return (
    <span
      {...rest}
      {...graphicLabel(name)}
      className={cx(styles.root({ size }), className)}
      data-size={size}
      data-mood={mood}
      data-live={isLiveStatus(mood, live) ? '' : undefined}
    >
      <span className={styles.figure}>
        <Body />
        <Face mood={mood} />
      </span>
      {showDot && <StatusDot status={mood} live={live} className={styles.dot} />}
    </span>
  );
}
