/** Apilado. Un solo orden para toda la app: nada usa un z-index fuera de esta escala. */

import { group } from './define.ts';

/** Fijos: iguales en todos los temas. */
export const layer = group('layer', 'root', {
  'z-raised': { value: '1' },
  'z-sticky': { value: '10' },
  'z-float': { value: '100' },
  'z-scrim': { value: '200' },
  'z-modal': { value: '210' },
  'z-toast': { value: '300' },
  'z-tooltip': { value: '400' },
});
