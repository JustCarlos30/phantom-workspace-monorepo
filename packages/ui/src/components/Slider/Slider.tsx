import type { ReactNode, Ref } from 'react';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import {
  Label,
  Slider as AriaSlider,
  SliderOutput,
  SliderThumb,
  SliderTrack,
  type SliderProps as AriaSliderProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import * as styles from './Slider.css';

export interface SliderProps extends Omit<AriaSliderProps<number>, 'className' | 'style' | 'children' | 'orientation'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Muestra el valor actual a la derecha de la etiqueta. Se formatea con `formatOptions`. */
  showValue?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Deslizador de un valor dentro de un rango (`minValue`, `maxValue`, `step`).
 * Para cantidades donde importa la posición relativa más que la cifra exacta.
 *
 * @status alpha
 */
export function Slider({ label, showValue = true, className, ...rest }: SliderProps) {
  return (
    <AriaSlider {...rest} className={cx(styles.root, className)}>
      {(label != null || showValue) && (
        <div className={styles.header}>
          {label != null && <Label className={styles.label}>{label}</Label>}
          {showValue && <SliderOutput className={styles.output} />}
        </div>
      )}
      <SliderTrack className={styles.track}>
        {({ state }) => (
          <>
            <span className={styles.fill} style={assignInlineVars({ [styles.fillPercent]: `${state.getThumbPercent(0) * 100}%` })} />
            <SliderThumb className={styles.thumb} />
          </>
        )}
      </SliderTrack>
    </AriaSlider>
  );
}
