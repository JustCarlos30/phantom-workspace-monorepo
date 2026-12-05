# ADR 0002: Tokens en DTCG con Style Dictionary

- **Fecha:** 2026-12-02
- **Estado:** Sustituida por el ADR 0011 (tokens en TypeScript con vanilla-extract).

## Contexto

El sistema necesita una fuente única de tokens, con tres niveles (primitivo → semántico → componente), temas que cambien valores sin cambiar nombres, y salida a variables CSS con prefijo `--ph-`.

## Decisión

La fuente única es `packages/ui/tokens/*.tokens.json` en formato DTCG (Design Tokens Community Group). Style Dictionary genera los artefactos con `npm run tokens:build`. Los componentes consumen solo tokens semánticos o de componente.

## Alternativas

- **`tokens.ts` escrito a mano:** simple al inicio, pero ata los tokens a TypeScript, obliga a mantener a mano las salidas y no usa un formato estándar.
- **Terrazzo:** nativo de DTCG y más ligero, pero con menos ecosistema y transformaciones que Style Dictionary.

## Consecuencias

- Formato estándar, interoperable con herramientas de diseño.
- Hay un paso de build que debe correr antes de typecheck y de Storybook.
- **Riesgo:** una futura salida a React Native requerirá un formato propio; Style Dictionary lo permite, pero no está implementado hoy.
- Los tokens retirados usan `$deprecated` hasta la siguiente major.
