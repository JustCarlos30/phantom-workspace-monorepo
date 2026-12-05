/**
 * Movimiento: duraciones, curvas, escalas y presión. Salir es más rápido que entrar.
 * Con `prefers-reduced-motion` todo se vuelve instantáneo (`reducedMotion` en `axes.ts`).
 */

import { group } from './define.ts';

/** Fijos: iguales en todos los temas. */
export const motion = group('motion', 'root', {
  'duration-press': { value: '100ms' },
  'duration-control': { value: '180ms' },
  'duration-float': { value: '280ms' },
  'duration-exit': { value: '140ms' },
  'ease-out': { value: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  'ease-in-out': { value: 'cubic-bezier(0.65, 0, 0.35, 1)' },
  'ease-spring': { value: 'linear(0, 0.2 5%, 0.58 12%, 0.88 20%, 1.04 30%, 1.05 36%, 1.02 46%, 1 58%, 0.998 75%, 1)' },
  'press-scale': { value: '0.97' },
  'press-dim': { value: '0.6' },
  'toast-shift': { value: '1.5rem' },
  'duration-spin': { value: '840ms', description: 'Actividad: giro, pulso y barrido lentos.' },
  'duration-pulse': { value: '2240ms' },
  'duration-sweep': { value: '1960ms' },
  'duration-drift': { value: '3200ms', description: 'Flotar de Titi mientras trabaja y parpadeo de sus ojos.' },
  'duration-blink': { value: '5600ms' },
  'titi-drift': { value: '6%', description: 'Recorrido vertical del flotar, en proporción a su tamaño.' },
  'scale-in': { value: '0.92', description: 'Escala con la que lo flotante entra y sale, y con la que crece un pulgar al arrastrar.' },
  'scale-out': { value: '0.96' },
  'scale-grab': { value: '1.15' },
  'press-opacity': { value: '1', description: 'Lo que aplica un control al pulsarse; lo cambia data-press en un ancestro.' },
  'press-transform': { value: 'none' },
  'motion-state': { value: 'running', description: 'animation-play-state de toda animación infinita. El eje `motion` la pausa en un subárbol (lienzo fuera de vista, ventana oculta).' },
});
