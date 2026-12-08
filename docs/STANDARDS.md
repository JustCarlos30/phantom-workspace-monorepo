# Lineamientos del sistema de diseño

Normas del sistema de diseño de Phantom Workspace. Palabras clave: **DEBE** (obligatorio), **DEBERÍA** (salvo razón documentada), **NO DEBE** (prohibido). Cada regla indica su porqué y cómo se verifica.

## 0. Dónde vive cada cosa

Cada dato tiene un solo sitio. Si dos documentos se contradicen, manda el de esta tabla.

| Qué | Dónde |
| --- | --- |
| Valores (color, tipo, espacio, radio, sombra, movimiento) | `packages/ui/src/tokens/` (TypeScript, ADR 0011) |
| Temas y su runtime | `packages/ui/src/theme/` |
| Porqué de cada decisión visual | `DESIGN.md` |
| Normas de construcción | este documento |
| Decisiones transversales y su historia | `docs/adr/` |
| Producto, usuarios y compromisos de marca | `PRODUCT.md` |
| Qué falta frente a la app y el harness | `docs/INVENTARIO.md` |
| Cómo funciona hoy el harness | `packages/harness/*.md` (README, CONVENTIONS, RECOVERY…) |
| Cómo funciona hoy cada sistema, con diagramas | `docs/arquitectura/<sistema>.md`, con `sources:` (skill `documentar`; `phantom docs-check` dice cuáles quedaron viejos) |
| Mediciones fechadas (pilotos, benchmarks) | `packages/harness/reports/` |
| Lo que un agente debe recordar al retomar | Phantom Knowledge vía MCP (`memory_*`), con evidencia en archivos de esta tabla |
| Registro de iconos | `packages/ui/src/components/Icon/icons.ts` |
| Componentes | `packages/ui/src/components/<Nombre>/` |

Un cambio de fundamento DEBE actualizar su sitio y, si cambia una regla, este documento en el mismo commit.

NO DEBEN crearse archivos de memoria, bitácoras ni diarios en Markdown. Una decisión va a un ADR; una medición, a `reports/`; lo que un agente debe recordar, a Knowledge (`rule`/`decision`/`fact`/`hypothesis`), citando como evidencia el archivo que lo sustenta. La historia la guarda `git log`. *Porqué:* una bitácora mezcla lo vigente con lo superado y nadie la poda. *Verificación:* revisión de PR.

## 1. Principios

- **Profundidad y vidrio.** Calma en lo grande y color fuerte en lo pequeño; oscuro por defecto con claro como par completo. *Porqué:* ver `DESIGN.md`. *Verificación:* cada página muestra oscuro y claro lado a lado.
- **Holgada por defecto, compacta opcional.** La densidad se cambia en un solo punto con `data-density="compact"`. *Porqué:* la app se usa durante horas; el aire reduce fatiga y la densidad queda a elección. *Verificación:* los componentes toman alturas y rellenos de tokens de tamaño, nunca fijos.
- **El teclado pertenece a la terminal.** Los componentes NO DEBEN capturar atajos globales ni robar teclas que la terminal necesite. Los atajos de la mesa se declaran en el registro de comandos (`packages/ui/src/patterns/mesa/commands.ts`) y solo los escucha `CommandProvider`, que calla dentro de `[data-keys]`: la terminal (`data-keys="terminal"`, ADR 0007), la hoja de revisión (`data-keys="review"`) y las hojas de Entorno e Historial (`data-keys="sheet"`), que son modales del teclado. *Porqué:* una tecla interceptada rompe el flujo del usuario. *Verificación:* revisión de API.
- **El color solo señala estado.** El color DEBE limitarse a un punto, un icono o una palabra de estado; NO DEBE pintar fondos de estado ni frases. La acción principal va en tinta. *Porqué:* el color es escaso y, si se usa de forma general, deja de significar algo. *Verificación:* revisión de diseño.
- **Cuatro planos.** Hundido, plano, elevado (sombra corta) y flotante (vidrio y sombra larga). Solo lo que flota lleva vidrio. *Porqué:* cada plano se lee sin explicación. *Verificación:* `--ph-shadow-float` y `--ph-glass-*` aparecen solo en menús, popovers, diálogos y avisos.

## 2. Tokens

- La fuente única DEBE ser el registro de `packages/ui/src/tokens/` (ADR 0011). Solo `packages/ui/src/theme/tokens.css.ts` emite `--ph-*` de fundamento. *Porqué:* un valor, un sitio, con tipos. *Verificación:* `npm run tokens:check`.
- Todo token DEBERÍA llevar descripción, y su estado DEBE ser explícito si no es `stable`. Un token `deprecated` NO DEBE usarse en archivos nuevos. *Porqué:* la librería se lee desde su registro. *Verificación:* `tokens:check` avisa de los deprecated en uso.
- Los estilos nuevos DEBERÍAN escribirse en `.css.ts` (vanilla-extract) con `vars` y `recipe()`; los CSS Modules existentes migran por piezas. *Porqué:* tokens y variantes tipados. *Verificación:* typecheck.
- Los componentes DEBEN consumir solo tokens con prefijo `--ph-`, y DEBERÍAN preferir el de rol (`--ph-action`, `--ph-focus-ring`, `--ph-inset-control`) al de escala (`--ph-space-16`). *Porqué:* el rol sobrevive a un cambio de valor. *Verificación:* stylelint y revisión.
- Si a un componente le falta un token, DEBE añadirse al registro (`src/tokens/`), no escribirse el valor en el componente. *Porqué:* el valor suelto no sigue al tema. *Verificación:* stylelint.
- Los temas DEBEN cambiar valores, nunca nombres. *Porqué:* un nombre estable es contrato de API. *Verificación:* revisión.
- Un token retirado DEBE mantenerse hasta migrar todos sus usos. *Porqué:* da tiempo a migrar. *Verificación:* búsqueda del nombre.

## 3. Estilos

- Cada componente DEBE usar CSS Modules más variables `--ph-*`. *Porqué:* aísla estilos y centraliza valores. *Verificación:* stylelint y typecheck.
- NO DEBEN usarse hex, `px` ni otros valores literales en CSS de componentes. *Porqué:* los literales esquivan los tokens. *Verificación:* stylelint (`npm run verify`).
- Un valor que cambia en un subárbol (densidad, hoja, puntos, lienzo) DEBE declararse como eje `[data-*]` en `src/tokens/axes.ts`. NO DEBE sobrescribirse el interior de un componente desde otro (`.padre .hijo [data-x]`, `--btn-*` ajenos). *Porqué:* el componente sigue siendo la única fuente de su forma. Ver ADR 0006. *Verificación:* revisión.
- Los estados DEBEN estilarse con atributos `data-*` de React Aria (`[data-hovered]`, `[data-pressed]`, `[data-focus-visible]`, `[data-disabled]`…), no con clases manuales. *Porqué:* garantiza coherencia con el comportamiento real. *Verificación:* revisión; stylelint sobre selectores.

## 4. API de componentes

- `variant`, `size` y `tone` DEBEN ser uniones de strings. NO DEBEN usarse booleanos excluyentes (`primary` + `danger`). *Porqué:* evitan combinaciones imposibles. *Verificación:* typecheck y revisión de API.
- `ref` DEBE recibirse como prop (React 19), sin `forwardRef`. *Porqué:* es el patrón vigente. *Verificación:* typecheck.
- Los componentes DEBEN aceptar `className` y atributos nativos del elemento base. *Porqué:* permiten integrarlos sin envoltorios. *Verificación:* typecheck (props extienden los del elemento).
- Los campos DEBEN soportar modo controlado y no controlado (`value`/`defaultValue`/`onChange`). *Porqué:* cubre uso simple y uso con estado externo. *Verificación:* stories de ambos modos.
- Los interactivos complejos (menús, selects, diálogos, tabs…) DEBEN construirse sobre React Aria Components. NO DEBE reimplementarse foco ni teclado. *Porqué:* es fuente de errores de accesibilidad. Ver ADR 0001. *Verificación:* revisión de imports.
- Si hay más de dos regiones, DEBERÍA usarse composición (`Card.Header`, `Card.Body`) en lugar de props. *Porqué:* evita APIs con muchos props de contenido. *Verificación:* revisión de API.

## 5. Storybook

- La taxonomía DEBE ser Foundations / Components / Patterns / Examples, con máximo dos subniveles. *Porqué:* navegación predecible. *Verificación:* revisión de `title`.
- El selector de tema DEBE ofrecer oscuro y claro, y toda story se pinta sobre `--ph-canvas`. *Porqué:* el claro es par completo. *Verificación:* `packages/ui/.storybook/preview.ts`.
- Las stories DEBEN ir en este orden: `Default`, `Playground`, una story fija por estado o variante en PascalCase (`Pending`, `Disabled`, `Danger`…) y una `Matrix`. *Porqué:* cada estado queda documentado y listo para regresión visual. *Verificación:* revisión.
- Los args compartidos DEBEN ir en `meta`. *Porqué:* evita repetición. *Verificación:* revisión.
- La regla de a11y es `'error'` global, pero hoy no la ejecuta ningún runner: por decisión del 2026-12-02 no se añaden pruebas todavía. Las violaciones se ven en el panel Accessibility de cada story.

## 6. Carpeta y página de componente

Cada componente vive en `packages/ui/src/components/<Nombre>/` con cinco archivos:

| Archivo | Contenido |
| --- | --- |
| `<Nombre>.tsx` | El componente, con JSDoc y `@status`. |
| `<Nombre>.module.css` | Estilos, solo tokens. |
| `<Nombre>.stories.tsx` | Stories con controles. `title: 'Components/<Nombre>'` y `tags: ['!autodocs']`. |
| `<Nombre>.docs.tsx` | Espécimen, Uso y Tokens de la página. |
| `<Nombre>.mdx` | La página. |

La página DEBE seguir el mismo orden que las de Foundations, según `packages/ui/templates/ComponentPage.mdx`: estado; **Regla** (un párrafo); espécimen con oscuro y claro lado a lado; **Uso** (Sí / No con ejemplos reales); **Pruébalo** (story con controles); **Accesibilidad**; **Tokens**. *Porqué:* una sola forma de leer todo el sistema. *Verificación:* revisión.

Las piezas de página (`Section`, `ThemePair`, `Uso`, `TablaTokens`, `Cases`) se importan de `packages/ui/src/components/docs/Specimen.tsx`. Una página NO DEBE recrear un componente con clases propias: importa el real. *Porqué:* lo que se documenta es lo que se usa. *Verificación:* revisión de imports.

## 7. Accesibilidad

- DEBE cumplirse WCAG 2.2 AA. *Verificación:* addon a11y en `'error'`.
- El contraste mínimo DEBE ser 4.5:1 para texto y 3:1 para componentes de UI. *Porqué:* legibilidad en fondo oscuro. *Verificación:* addon a11y y revisión de pares de tokens (ADR 0003).
- El foco DEBE ser siempre visible y usar los tokens de foco. *Porqué:* se navega por teclado. *Verificación:* `play()` de foco y revisión visual.
- Las animaciones DEBEN respetar `prefers-reduced-motion`. *Porqué:* evita malestar vestibular. *Verificación:* revisión del CSS (media query) en componentes con movimiento.

## 8. Gobernanza

- Todo componente DEBE declarar su estado `alpha`, `beta`, `stable` o `deprecated`, visible en la página de docs y en el JSDoc. *Verificación:* revisión.
- Para pasar a `stable` DEBEN cumplirse: tokens completos; a11y sin violaciones; docs completas; una story por estado; API revisada; regresión visual. *Porqué:* `stable` es un compromiso de compatibilidad. *Verificación:* checklist en el PR.
- Las decisiones de tokens, tema o API transversal DEBEN registrarse en un ADR en `docs/adr/`. *Porqué:* conserva el contexto de la decisión. *Verificación:* revisión de PR.
- La deprecación DEBE hacerse en dos pasos: (1) marcar `$deprecated`/`@deprecated` y documentar la alternativa; (2) retirar en la siguiente major. *Porqué:* migración sin sorpresas. *Verificación:* revisión y CHANGELOG.

## 9. Enforcement

- `npm run verify` DEBE ejecutar `tokens:check`, stylelint y typecheck, y DEBE pasar antes de integrar. *Verificación:* local, dentro del contenedor de Storybook.
- La iteración de diseño va por el carril live de Phantom (`phantom.policy.json`): se edita contra el Storybook dev y se registra después, sin build de Docker por ronda.
- El build de Storybook DEBE pasar en Docker. *Verificación:* `docker compose` con el Dockerfile del repositorio.
- La regresión visual con Playwright queda como **siguiente paso**; aún no se aplica.

Ver [ADR 0004](adr/0004-enforcement-estricto.md).
