/** Claves y palabras de estado, sin React: las usan componentes, patrones y modelos. */

export type StatusKey = 'working' | 'attention' | 'error' | 'done' | 'paused';

export const STATUS_LABEL: Record<StatusKey, string> = {
  working: 'Trabajando',
  attention: 'Necesita atención',
  error: 'Error',
  done: 'Listo',
  paused: 'En pausa',
};

/**
 * Si algo debe moverse: solo lo que trabaja y se pidió vivo. Un sitio para la regla que repetían
 * Status, Titi y Row.
 */
export function isLiveStatus(status: string, live: boolean | undefined): boolean {
  return live === true && status === 'working';
}
