# Phantom Workspace

ADE (entorno de desarrollo agéntico) para Linux, y pronto Mac. Monorepo con npm workspaces (ADR 0009 y ADR 0010).

```
apps/
  desktop/        phantom-desktop   La app de escritorio: Electron + React (main, preload, renderer)
packages/
  ui/             phantom-ui        Sistema de diseño: tokens, componentes, patrones y Storybook
  harness/        phantom-harness   El cerebro: tareas, MCP, memoria, skills y coordinación
docs/             ADR, inventario y estándares
research/         Experimentos y mediciones (censo de procesos, avisos…)
PRODUCT.md        Qué es el producto y para quién
DESIGN.md         Línea visual (la leen los agentes de diseño)
compose.yaml      Servicios Docker del proyecto (Storybook, vista, preview)
```

La regla: `apps/` es lo que se ejecuta, `packages/` es lo que se importa, `docs/` es lo que se lee y `research/` es lo que se experimenta.

## Comandos

```sh
npm install              # instala todo; las dependencias quedan en node_modules de la raíz
npm run app              # app de escritorio en modo dev (HMR del renderer, reinicio del main)
npm run storybook        # Storybook en http://127.0.0.1:6006
npm run verify           # tokens + lint + tipos + pruebas de integración/arquitectura de desktop
npm run test:desktop     # pruebas sin abrir Electron, con servidor MCP aislado
npm run test:e2e         # Electron real; requiere PHANTOM_E2E_HOST_ROOT (ver docs/arquitectura/pruebas-electron.md)
npm run package -w phantom-desktop   # paquete de escritorio en apps/desktop/dist (ver apps/desktop/packaging/README.md)
npm run test:harness     # pruebas del harness
npm run phantom -- help  # la CLI del harness de este repo
```

## apps/desktop

Electron 45 con electron-vite. El renderer importa el sistema de diseño con el alias `@ds/…` (`packages/ui/src`). Cada proceso tiene dueño: al cerrar la última ventana la app se cierra entera (ADR 0010 §2).

El recorrido de sesiones usa el host actual por socket y el harness por MCP HTTP. El host debe estar corriendo; `PHANTOM_HOST_SOCKET` permite seleccionar otra instancia. La app no lo importa ni lo lanza detached. El perfil de Electron puede separarse con `PHANTOM_DESKTOP_DATA`. Detalle: `docs/arquitectura/sesiones-host.md`.

## packages/ui

Storybook 11 + React 19 + Vite 8 + vanilla-extract. Tokens tipados en `packages/ui/src/tokens/` (ADR 0011) y temas en `packages/ui/src/theme/` (`useTheme()`: sistema/claro/oscuro, ambiente, densidad, fuentes y temas propios). Reglas en `docs/STANDARDS.md`.

```sh
npm run tokens:check -w phantom-ui     # tokens rotos, sin uso o deprecated
npm run build-storybook -w phantom-ui  # estático en packages/ui/storybook-static/
npm run lint:css -w phantom-ui         # stylelint: exige var(--ph-*)
```

## packages/harness

Traído de `harness_engineer` con su historial (`git subtree`, desde `e38f1ce`). Su documentación vive en `packages/harness/README.md`.

## Docker

```sh
docker build --target verify .                   # tokens + lint + typecheck
docker compose up storybook                      # dev en http://127.0.0.1:6006
docker compose up vista                          # Storybook de una sesión en un puerto libre del host (varias a la vez; la app detecta la URL)
docker compose --profile preview up preview      # estático en http://127.0.0.1:6007
```
