# ADR 0005: Profundidad y vidrio, y fuente vigente de tokens

- **Fecha:** 2026-12-02
- **Estado:** Aceptada. La fuente de tokens la sustituye el ADR 0011 (tokens en TypeScript).
- **Sustituye a:** ADR 0003

## Contexto

La paleta v3 dirección A (ADR 0003) se descartó el 2026-12-02 por genérica. Carlos aprobó la dirección «Profundidad y vidrio» (referencias: iOS, macOS y One UI recientes) y, sobre ella, forma, elevación, espaciado, foco, movimiento e iconografía. Esos valores se escribieron en `packages/ui/src/foundations/tokens.css`, mientras `packages/ui/tokens/*.tokens.json` (ADR 0002) conservaba la paleta vieja con otros nombres. Había dos sistemas de tokens a la vez.

## Decisión

- La dirección visual vigente es «Profundidad y vidrio»; el porqué está en `DESIGN.md`.
- **`packages/ui/src/foundations/tokens.css` es la única fuente de tokens vigente.** Sus nombres (`--ph-ink`, `--ph-surface`, `--ph-fill`, `--ph-tint`…) son el contrato: los componentes solo usan esos.
- Los tokens DTCG de `packages/ui/tokens/primitive.tokens.json` y `packages/ui/tokens/semantic.tokens.json` quedan como **legado**. Solo los usan el patrón Canvas, `global.css` y `docs-kit/TokenTable`. Ningún archivo nuevo los usa.
- Cuando los componentes estén completos, se migra lo legado a los nombres vigentes y se decide si los valores vuelven a DTCG (conservando los nombres) para generar el tema nativo. Hasta entonces el ADR 0002 queda en suspenso.

## Consecuencias

- Un cambio de valor se hace en un solo archivo y lo ven todos los componentes y páginas.
- Mientras exista lo legado, Canvas no sigue el tema claro ni el ambiente.
- No hay salida para React Native hasta que se retome DTCG.
