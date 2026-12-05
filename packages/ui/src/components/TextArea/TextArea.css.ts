/** El marco y el control vienen de Field; aquí solo lo propio de varias líneas. */
import { createVar } from '@vanilla-extract/css';
import { recipe } from '@vanilla-extract/recipes';
import { fieldHeight } from '../Field/Field.css';

/** Líneas mínimas con autoajuste: `field-sizing: content` deja de leer el atributo `rows`. */
export const minRows = createVar();

export const control = recipe({
  base: {
    display: 'block',
    width: '100%',
    minHeight: fieldHeight,
    overflowWrap: 'anywhere',
    resize: 'vertical',
    selectors: { '&[data-disabled], &[readonly]': { resize: 'none' } },
  },
  variants: {
    /**
     * Con autoajuste el alto lo fija el contenido, en CSS y sin medir en JS: sin tirador ni scroll.
     * El mínimo son `rows` líneas más el relleno del marco (alto del marco − una línea).
     */
    autoResize: {
      true: {
        fieldSizing: 'content',
        minHeight: `max(${fieldHeight}, calc(${minRows} * 1lh + ${fieldHeight} - 1lh))`,
        overflow: 'hidden',
        resize: 'none',
      },
      false: {},
    },
  },
  defaultVariants: { autoResize: false },
});
