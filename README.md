# Phantom Workspace — Sistema de diseño

Storybook 11 + React 19 + Vite 8. Tokens DTCG en `tokens/` → `src/tokens/` (generado, no se commitea).

## npm

```sh
npm run tokens:build     # genera src/tokens/tokens.css y theme.native.ts
npm run storybook        # dev en http://127.0.0.1:6006 (corre tokens:build antes)
npm run build-storybook  # estático en storybook-static/ (corre tokens:build antes)
npm run lint:css         # stylelint: exige var(--ph-*)
npm run typecheck        # tsc --noEmit
npm run verify           # tokens:build + lint:css + typecheck
```

## Docker

```sh
docker build --target verify .                   # tokens + lint + typecheck
docker compose up storybook                      # dev en http://127.0.0.1:6006
docker compose up vista                          # Storybook de una sesión en un puerto libre del host (varias a la vez; la app detecta la URL)
docker compose --profile preview up preview      # estático en http://127.0.0.1:6007
```
