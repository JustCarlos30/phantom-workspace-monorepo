# ADR 0003: Paleta v3 dirección A, ink-3 #909090 y working lima #c6f135

- **Fecha:** 2026-12-02
- **Estado:** Sustituida por [ADR 0005](0005-profundidad-y-vidrio-fuente-de-tokens.md) (2026-12-02)

## Contexto

La base visual es la paleta v3, dirección A, sobre fondo oscuro `#141414`. El texto terciario (`ink-3`) debe cumplir WCAG 2.2 AA (4.5:1 para texto). El estado «working» necesita un color distintivo que solo se use en punto, ícono o palabra de estado.

## Decisión

- Se adopta la paleta v3 dirección A.
- `ink-3` es **`#909090`**: contraste 5.8:1 sobre `#141414`.
- El color de estado working es lima **`#c6f135`**.

## Alternativas

- **`ink-3` `#737373`:** da 3.9:1 sobre `#141414`; no pasa AA para texto. Descartada.
- Otras direcciones de la paleta v3: descartadas en favor de la A.

## Consecuencias

- El texto terciario cumple AA sin excepciones.
- `ink-3` es menos tenue de lo previsto: la jerarquía se apoya más en tamaño y peso.
- Cualquier cambio de estos valores requiere un ADR nuevo y revisar el contraste.
- Los valores se definen como primitivos en `packages/ui/tokens/` y se exponen solo mediante tokens semánticos.
