/**
 * Tipografía: roles como shorthand `font`, más su tracking. Las familias son ejes (`sans`, `mono`
 * en `axes.ts`), por eso estos roles se redeclaran donde cambia la familia.
 */

import { group } from './define.ts';

/** Se redeclaran donde cambia la familia (`data-sans`, `data-mono`). */
export const typographyRoles = group('typography', 'font', {
  'type-display': { value: '600 1.75rem/2.125rem var(--ph-font-display)' },
  'type-title': { value: '600 1.25rem/1.625rem var(--ph-font-display)' },
  'type-headline': { value: '600 1rem/1.375rem var(--ph-font-sans)' },
  'type-body': { value: '400 0.875rem/1.25rem var(--ph-font-sans)' },
  'type-control': { value: '500 0.875rem/1.25rem var(--ph-font-sans)' },
  'type-support': { value: '400 0.8125rem/1.125rem var(--ph-font-sans)' },
  'type-micro': { value: '500 0.75rem/1rem var(--ph-font-sans)' },
  'type-code': { value: '400 0.8125rem/1.25rem var(--ph-font-mono)' },
  'tracking-display': { value: '-0.02em' },
  'tracking-title': { value: '-0.015em' },
  'tracking-headline': { value: '-0.01em' },
  'tracking-body': { value: '0' },
  'tracking-control': { value: '0' },
  'tracking-support': { value: '0' },
  'tracking-micro': { value: '0.01em' },
  'tracking-code': { value: '0' },
});
