/** Piezas de Select solo para stories, docs y especímenes de Foundations: no forman parte de la API pública. */
import type { Key } from 'react-aria-components';
import { SelectOptions, type SelectOptionsProps } from './Select';

export interface SelectListProps extends SelectOptionsProps {
  /** Marca la opción elegida en la lista suelta. */
  selectedKey?: Key;
}

/** La lista de opciones sola y fija en la página: para especímenes y maquetas. */
export function SelectList({ selectedKey, ...rest }: SelectListProps) {
  const fixed = selectedKey != null ? { selectionMode: 'single' as const, selectedKeys: [selectedKey] } : null;
  return <SelectOptions {...rest} {...fixed} />;
}
