import { useState, type Ref } from 'react';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import {
  ToggleButton as AriaToggleButton,
  ToggleButtonGroup as AriaToggleButtonGroup,
  type ToggleButtonGroupProps as AriaToggleButtonGroupProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import * as styles from './SegmentedControl.css';

export type SegmentedControlSize = NonNullable<styles.SegmentedControlVariants['size']>;

export interface SegmentedOption<T extends string = string> {
  id: T;
  /** Texto del segmento. En `iconOnly` es su nombre accesible. */
  label: string;
  icon?: IconName;
  isDisabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string>
  extends Omit<
    AriaToggleButtonGroupProps,
    'className' | 'style' | 'children' | 'selectionMode' | 'selectedKeys' | 'defaultSelectedKeys' | 'onSelectionChange' | 'disallowEmptySelection' | 'orientation'
  > {
  /** De dos a cinco opciones. Todos los segmentos miden lo mismo. */
  options: readonly SegmentedOption<T>[];
  /** Opción elegida (controlado). */
  value?: T;
  /** Opción elegida al montar (no controlado). */
  defaultValue?: T;
  onChange?: (value: T) => void;
  size?: SegmentedControlSize;
  /** Muestra solo el icono de cada opción; `label` pasa a ser su `aria-label`. */
  iconOnly?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Control segmentado: una elección entre pocas opciones que se excluyen, a la vista y en línea.
 * El pulgar elevado se desliza hasta el segmento elegido.
 *
 * @status alpha
 */
export function SegmentedControl<T extends string = string>({
  options,
  value,
  defaultValue,
  onChange,
  size = 'md',
  iconOnly = false,
  className,
  ...rest
}: SegmentedControlProps<T>) {
  const [inner, setInner] = useState<T | undefined>(defaultValue);
  const current = value !== undefined ? value : inner;
  const index = options.findIndex((option) => option.id === current);

  return (
    <AriaToggleButtonGroup
      {...rest}
      className={cx(styles.root({ size, iconOnly }), className)}
      style={assignInlineVars({ [styles.count]: String(options.length), [styles.index]: String(Math.max(index, 0)) })}
      data-size={size}
      data-icon-only={iconOnly ? '' : undefined}
      data-empty={index < 0 ? '' : undefined}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={index < 0 || current === undefined ? [] : [current]}
      onSelectionChange={(keys) => {
        const next = [...keys][0] as T | undefined;
        if (next === undefined || next === current) return;
        setInner(next);
        onChange?.(next);
      }}
    >
      <span className={styles.thumb} aria-hidden="true" />
      {options.map((option) => {
        const soloIcono = iconOnly && option.icon != null;
        return (
          <AriaToggleButton
            key={option.id}
            id={option.id}
            className={styles.segment}
            isDisabled={option.isDisabled}
            aria-label={soloIcono ? option.label : undefined}
          >
            {option.icon && <Icon name={option.icon} size={size === 'sm' ? 'sm' : 'md'} />}
            {!soloIcono && <span className={styles.label}>{option.label}</span>}
          </AriaToggleButton>
        );
      })}
    </AriaToggleButtonGroup>
  );
}
