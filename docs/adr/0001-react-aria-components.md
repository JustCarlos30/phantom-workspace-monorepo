# ADR 0001: React Aria Components como base de interactivos

- **Fecha:** 2026-12-02
- **Estado:** Aceptada

## Contexto

La app es de escritorio, densa y centrada en teclado, y convive con una terminal. Los componentes interactivos complejos (menús, selects, diálogos, tabs) requieren gestión de foco, teclado y ARIA correctas. El sistema debe cumplir WCAG 2.2 AA y estilarse solo con tokens.

## Decisión

Los interactivos complejos se construyen sobre React Aria Components. Los estados se exponen como atributos `data-*` (`data-hovered`, `data-pressed`, `data-focus-visible`, `data-disabled`) y se estilan con CSS Modules. NO se reimplementa foco ni teclado.

## Alternativas

- **Radix UI:** madura, pero con menos control del comportamiento de teclado y de los estados expuestos; el estilado por `data-*` es parcial.
- **Componentes propios:** control total, pero alto coste y riesgo de errores de accesibilidad en foco, teclado y lectores de pantalla.

## Consecuencias

- Accesibilidad y comportamiento de teclado heredados y mantenidos por la librería.
- Dependencia de la API y del calendario de versiones de React Aria.
- Los estados de estilo dependen de los `data-*` de la librería.
- Los componentes simples sin interacción compleja pueden seguir siendo propios.
