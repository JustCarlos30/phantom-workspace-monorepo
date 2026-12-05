# ADR 0004: Enforcement estricto desde el inicio

- **Fecha:** 2026-12-02
- **Estado:** Aceptada

## Contexto

Las reglas del sistema (sin valores literales, tokens semánticos, tipos de API, a11y) son más baratas de cumplir desde el primer componente que de corregir después. Un sistema de diseño sin comprobación automática se degrada con rapidez.

## Decisión

Las reglas se aplican de forma estricta desde el inicio:

- `npm run verify` ejecuta `tokens:check` (ADR 0011), stylelint (prohíbe hex, `px` y literales) y typecheck.
- El build de Storybook se ejecuta en Docker.
- La regla a11y de Storybook es `'error'` global; `'todo'` solo con issue enlazada.
- La regresión visual con Playwright queda como siguiente paso.

## Alternativas

- **Enforcement gradual (avisos primero):** menos fricción inicial, pero la deuda se acumula y los avisos se ignoran.
- **Solo revisión manual:** no escala y es inconsistente.

## Consecuencias

- Mayor fricción al crear los primeros componentes; a cambio, no hay deuda inicial.
- Los incumplimientos bloquean la integración.
- Hasta que exista regresión visual, los cambios visuales dependen de revisión humana.
