# ADR 0006: Materiales de la mesa y ámbitos de tokens

- **Fecha:** 2026-12-02
- **Estado:** Aceptada (la mesa sigue en evaluación visual)

## Contexto

La mesa (`Examples/Mesa`) pone el lienzo a pantalla completa y tres instrumentos encima: `SessionRail`, `TopBar` y `Dock`. Hacía falta un material para lo que flota y se queda en pantalla, distinto del vidrio de lo pasajero. Los primeros prototipos resolvían el hover, el halo de los puntos y el fondo del lienzo sobrescribiendo desde el patrón el interior de `Row`, `Disclosure`, `Button` y `Status`. Eso rompe la regla de que cada componente es la única fuente de su forma.

## Decisión

- **Tres materiales** con `data-material` en un ancestro: vidrio (lo pasajero: menús, popovers, avisos), satín (lo que se queda) y sólido (comparación). El satín tiene tono con `data-satin`: `deep` (por defecto: el índigo de Titi a negro azulado), `titi`, `ambient` o neutro. Tokens: `--ph-satin-*`, `--ph-canvas-deep`.
- **Ámbitos en `tokens.css`**, como `data-density`, que cambian roles en un subárbol:
  - `data-sheet`: `--ph-fill`, `--ph-fill-hover`, `--ph-fill-press` y `--ph-selection` pasan a los translúcidos `--ph-sheet-*`, y `--ph-state-relief` toma el relieve del Badge. Los componentes leen `--ph-state-relief` en hover y selección (`none` fuera de una hoja).
  - `data-dots="plain"`: `--ph-dot-halo` a 0 % (puntos sin halo en listas).
  - `data-canvas="deep"`: `--ph-canvas` sigue al satín profundo.
- **API transversal:** `DisclosureGroup` gana `variant="divided"` (línea entre secciones sin plano) y `Disclosure` gana `inset` (`title` | `none`).
- Tokens nuevos de medida: `--ph-size-dot`, `--ph-inset-float`, `--ph-measure-meta`, `--ph-titi-dot-inset`.
- `Patterns/Sidebar` queda `deprecated`; la sustituyen los tres instrumentos. Se retira en la siguiente major. El modelo de la barra lateral y sus fixtures siguen siendo la fuente de datos.
- **Actualización 2026-12-02:** `Patterns/Sidebar` se retira antes de la major por decisión de Carlos (no tenía consumidores fuera de Storybook). El modelo y los fixtures pasan a `packages/ui/src/patterns/mesa/` (`model.ts`, `__stories__/fixtures.ts`).

## Consecuencias

- Los patrones no tocan el interior de los componentes: cambian un ámbito y el componente decide.
- Todo componente con estado de hover o selección debe leer `--ph-state-relief` para verse bien dentro de una hoja.
- El halo de los puntos se ajusta en un solo token.
