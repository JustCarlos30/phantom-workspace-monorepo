/**
 * Nombres accesibles que se montan igual en varios controles del sistema. Un solo sitio para no
 * repetir la misma derivación en Checkbox, Radio, MenuItem y RowItem.
 */
import { useId, type ReactNode } from 'react';

interface LabelledPartsOptions {
  /** Hay etiqueta visible (los `children` del control). */
  hasLabel: boolean;
  /** Hay línea de apoyo bajo la etiqueta. */
  hasDescription: boolean;
  /** `aria-labelledby` que pasa quien usa el control: manda sobre el propio. */
  labelledBy?: string;
  /** `aria-describedby` que pasa quien usa el control: se suma al propio. */
  describedBy?: string;
}

/**
 * Ids de etiqueta y descripción de un control de elección con texto al lado (Checkbox, Radio).
 * Con descripción, el nombre se limita a la etiqueta y la descripción se anuncia aparte.
 */
export function useLabelledParts({ hasLabel, hasDescription, labelledBy, describedBy }: LabelledPartsOptions) {
  const id = useId();
  const labelId = hasLabel ? `${id}-label` : undefined;
  const descriptionId = hasDescription ? `${id}-description` : undefined;
  return {
    labelId,
    descriptionId,
    'aria-labelledby': labelledBy ?? (descriptionId ? labelId : undefined),
    'aria-describedby': [describedBy, descriptionId].filter(Boolean).join(' ') || undefined,
  };
}

/** Texto con el que React Aria busca al teclear en una lista: el explícito o, si es texto, el contenido. */
export function textValueOf(textValue: string | undefined, children: ReactNode): string | undefined {
  return textValue ?? (typeof children === 'string' ? children : undefined);
}
