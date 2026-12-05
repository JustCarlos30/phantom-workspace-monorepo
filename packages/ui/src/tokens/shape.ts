/**
 * Forma. Regla concéntrica: radio interior = radio exterior − relleno
 * (menú de radio 14 con relleno 4 → ítem de radio 10).
 */

import { group } from './define.ts';

/** Fijos: iguales en todos los temas. */
export const shape = group('shape', 'root', {
  line: { value: '1px', description: 'Grosor de línea de bordes y separadores.' },
  'radius-mark': { value: '0.375rem' },
  'radius-control': { value: '0.625rem' },
  'radius-group': { value: '0.875rem' },
  'radius-panel': { value: '1.125rem' },
  'radius-window': { value: '1.375rem' },
  'radius-pill': { value: '9999px' },
});
