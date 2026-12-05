/**
 * Materiales y elevación. Cuatro planos; en oscuro la altura se lee por la luz:
 * hundido (`well`, `well-shadow`) → plano (`surface` + `border`, o `shadow-raised` sobre el lienzo)
 * → elevado (`bg-elevated` + `shadow-raised`) → flotante (vidrio o satín + `shadow-float`).
 * Vidrio: lo pasajero (menús, popovers, avisos). Satín: lo que flota y se queda (barra, dock). ADR 0006.
 */

import { group, themed } from './define.ts';

/** Valores por tema: `light` (también el de `:root`) y `dark`. */
export const materialByTheme = themed('material', {
  'satin-tint': { light: '6%', dark: '7%' },
  'satin-base': { light: 'var(--ph-bg-elevated)', dark: 'var(--ph-bg-elevated)', description: 'Misma regla que en claro: lo que flota parte del plano elevado, nunca por debajo de él.' },
  'satin-titi': { light: 'oklch(0.955 0.022 290)', dark: 'oklch(0.23 0.05 287)', description: 'Tonos del satín: índigo de Titi (lavanda pálida en claro) y cuánto tiñe el color del proyecto.' },
  'satin-ambient-amount': { light: '9%', dark: '18%' },
  'satin-deep': { light: 'linear-gradient(to bottom, oklch(0.95 0.025 288), oklch(0.99 0.006 288) 75%)', dark: 'linear-gradient(to bottom, oklch(0.25 0.06 284), oklch(0.13 0.022 284) 78%)', description: 'Profundo: en claro, lavanda que baja a blanco.' },
  'satin-deep-base': { light: 'oklch(0.99 0.006 288)', dark: 'oklch(0.13 0.022 284)' },
  'satin-edge': { light: 'linear-gradient(to bottom, oklch(1 0 0 / 0.9), oklch(0 0 0 / 0.06))', dark: 'linear-gradient(to bottom, oklch(1 0 0 / 0.11), oklch(1 0 0 / 0.02))' },
  'glass-bg': { light: 'oklch(1 0 0 / 0.46)', dark: 'oklch(0.24 0.006 265 / 0.34)' },
  'glass-edge': { light: 'linear-gradient(to bottom, oklch(1 0 0 / 0.9), oklch(0 0 0 / 0.08))', dark: 'linear-gradient(to bottom, oklch(1 0 0 / 0.24), oklch(1 0 0 / 0.06))' },
  'glass-highlight': { light: 'inset 0 1px 0 oklch(1 0 0 / 0.7)', dark: 'inset 0 1px 0 oklch(1 0 0 / 0.14)' },
  'glass-shadow': { light: '0 10px 36px oklch(0 0 0 / 0.14)', dark: '0 10px 36px oklch(0 0 0 / 0.38)' },
  'control-highlight': { light: 'inset 0 1px 0 oklch(1 0 0 / 0.6)', dark: 'inset 0 1px 0 oklch(1 0 0 / 0.09)', description: 'Relieve de control: brillo superior, canto y sombra de contacto.' },
  'control-edge': { light: 'inset 0 0 0 1px oklch(0 0 0 / 0.06)', dark: 'inset 0 0 0 1px oklch(1 0 0 / 0.05)' },
  'control-shadow': { light: '0 1px 2px oklch(0 0 0 / 0.14)', dark: '0 1px 2px oklch(0 0 0 / 0.45)' },
  'action-highlight': { light: 'inset 0 1px 0 oklch(1 0 0 / 0.2)', dark: 'inset 0 -1px 0 oklch(0 0 0 / 0.12)' },
  'well-shadow': { light: 'inset 0 1px 2px oklch(0 0 0 / 0.07), inset 0 0 0 1px oklch(0 0 0 / 0.08)', dark: 'inset 0 1px 2px oklch(0 0 0 / 0.45), inset 0 0 0 1px oklch(1 0 0 / 0.06)', description: 'Hundido: sombra interior de lo que queda bajo la superficie (campos, pistas, pozos).' },
  'shadow-raised': { light: '0 1px 2px oklch(0 0 0 / 0.1), 0 0 0 1px oklch(0 0 0 / 0.04)', dark: '0 1px 2px oklch(0 0 0 / 0.5), 0 0 0 1px oklch(1 0 0 / 0.04)' },
  'node-highlight': {
    light: 'inset 0 1px 0 oklch(1 0 0 / 0.85)',
    dark: 'inset 0 1px 0 oklch(1 0 0 / 0.07)',
    description: 'Nodo del lienzo: brillo superior, el mismo lenguaje que el satín de los instrumentos. Sin coste de pintado.',
  },
  'shadow-node': {
    light: '0 0 0 1px oklch(0 0 0 / 0.06), 0 1px 2px oklch(0 0 0 / 0.06), 0 8px 20px -6px oklch(0 0 0 / 0.14)',
    dark: '0 0 0 1px oklch(1 0 0 / 0.05), 0 1px 2px oklch(0 0 0 / 0.5), 0 8px 20px -6px oklch(0 0 0 / 0.6)',
    description: 'Nodo del lienzo apoyado en el plano: canto, contacto y una caída corta que se sigue viendo al 60 % (el plano escala con el zoom). Más corta que shadow-float: con 500 nodos, una sombra amplia se repinta con cada zoom.',
  },
  'shadow-float': { light: '0 18px 44px oklch(0 0 0 / 0.16), 0 2px 6px oklch(0 0 0 / 0.1)', dark: '0 0 0 1px oklch(0 0 0 / 0.6), 0 18px 44px oklch(0 0 0 / 0.6), 0 2px 6px oklch(0 0 0 / 0.4)', description: 'Sobre casi negro la sombra sola no se ve: un contorno oscuro por fuera separa lo que flota.' },
});

/** Se redeclaran en cada `[data-theme]`: resuelven con los valores del tema local. */
export const materialRoles = group('material', 'theme', {
  'node-material': {
    value: 'var(--ph-node-highlight), var(--ph-shadow-node)',
    description: 'Material del nodo del lienzo (sesión, tarea, objeto): brillo superior y sombra de nodo.',
  },
  'node-needs': {
    value: 'inset 0 2px 0 var(--ph-attention), var(--ph-node-highlight), 0 16px 28px -14px color-mix(in oklab, var(--ph-attention) 28%, transparent), var(--ph-shadow-node)',
    description: 'Nodo que te necesita: acento arriba en su color y una caída teñida debajo (luz de color en el plano), en vez de un contorno. Un punto más alto que el nodo en reposo.',
  },
  'node-failed': {
    value: 'inset 0 2px 0 var(--ph-danger), var(--ph-node-highlight), 0 16px 28px -14px color-mix(in oklab, var(--ph-danger) 28%, transparent), var(--ph-shadow-node)',
    description: 'Nodo que falló: como node-needs, en rojo.',
  },
  'sheet-relief': { value: 'var(--ph-control-highlight), var(--ph-control-edge)', description: 'Relieve de la hoja: brillo arriba y canto fino, el mismo del Badge.' },
  'state-relief': { value: 'none', description: 'Relieve de un estado (hover, selección): ninguno por defecto; la hoja le pone el del Badge.' },
  'control-sheen': { value: 'linear-gradient(to bottom, oklch(1 0 0 / 0.1), oklch(1 0 0 / 0) 60%)', description: 'Brillo vertical de los rellenos con peso (primario, destructivo).' },
  'thumb-shadow': { value: '0 1px 3px oklch(0 0 0 / 0.32), 0 0 0 0.5px oklch(0 0 0 / 0.1)' },
  'titi-shadow': { value: 'drop-shadow(0 1px 2px oklch(0 0 0 / 0.28)) drop-shadow(0 0 0.5px oklch(0 0 0 / 0.2))' },
  'glass-blur': { value: '32px' },
  'glass-saturate': { value: '1.7' },
});

/** Derivados del ambiente: se redeclaran donde cambian tema o ambiente. */
export const materialAmbient = group('material', 'ambient', {
  'glass-tinted-bg': { value: 'color-mix(in oklab, var(--ph-ambient) 15%, var(--ph-glass-bg))' },
  'satin-sheen': { value: 'linear-gradient(to bottom, color-mix(in oklab, var(--ph-ambient) var(--ph-satin-tint), transparent), transparent 70%)', description: 'Satín: el sólido de lo que flota y se queda (barra, dock). Opaco; recoge el ambiente en un brillo arriba en lugar de dejarlo ver a través.' },
  'satin-ambient': { value: 'color-mix(in oklab, var(--ph-ambient) var(--ph-satin-ambient-amount), var(--ph-satin-base))' },
  'satin-bg': { value: 'linear-gradient(to bottom, color-mix(in oklab, var(--ph-ambient) var(--ph-satin-tint), transparent), transparent 70%), var(--ph-bg-elevated)' },
});

/** Fijos: iguales en todos los temas. */
export const material = group('material', 'root', {
  'satin-size': { value: '100% 100vh', description: 'Tamaño del brillo del satín: el alto de la ventana, para que los instrumentos de la mesa compartan la misma luz sea cual sea su alto.' },
  'float-offset': { value: '6px' },
});
