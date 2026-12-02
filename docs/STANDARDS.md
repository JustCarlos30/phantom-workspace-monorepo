# Lineamientos del sistema de diseño

Normas del sistema de diseño de Phantom Workspace. Palabras clave: **DEBE** (obligatorio), **DEBERÍA** (salvo razón documentada), **NO DEBE** (prohibido). Cada regla indica su porqué y cómo se verifica.

## 1. Principios

- **Densa y oscura.** La interfaz es una app de escritorio para terminales y agentes. *Porqué:* se usa durante horas con mucha información en pantalla. *Verificación:* revisión de diseño y stories en tema oscuro.
- **El teclado pertenece a la terminal.** Los componentes NO DEBEN capturar atajos globales ni robar teclas que la terminal necesite. *Porqué:* una tecla interceptada rompe el flujo del usuario. *Verificación:* `play()` de teclado y revisión de API.
- **El color solo señala estado.** El color DEBE limitarse a un punto, un ícono o una palabra de estado; NO DEBE pintar frases ni bloques de texto. *Porqué:* el color es escaso y, si se usa de forma general, deja de significar algo. *Verificación:* revisión de diseño; tokens de estado usados solo en esos elementos.
- **Sombra solo en flotantes.** Solo menús, popovers y diálogos DEBEN tener sombra. *Porqué:* en un fondo oscuro denso, la sombra indica elevación real. *Verificación:* revisión; el token de sombra aparece solo en componentes flotantes.

## 2. Tokens

- La fuente única DEBE ser DTCG en `tokens/*.tokens.json`, y los artefactos DEBEN generarse con Style Dictionary. *Porqué:* evita duplicar valores a mano. *Verificación:* `npm run tokens:build` sin cambios sin commitear en la salida.
- Los tokens DEBEN tener tres niveles: primitivo → semántico → componente. *Porqué:* separa la paleta del significado y del uso. *Verificación:* revisión de referencias `{...}` en los JSON.
- Los componentes DEBEN consumir solo tokens semánticos o de componente, con prefijo `--ph-`. NO DEBEN usar primitivos. *Porqué:* permite cambiar de tema sin tocar componentes. *Verificación:* stylelint (patrón de variables permitidas).
- Los temas DEBEN cambiar valores, nunca nombres. *Porqué:* un nombre estable es contrato de API. *Verificación:* build de tokens falla si un tema define nombres ausentes en la base.
- Un token retirado DEBE marcarse con `$deprecated` y mantenerse hasta la siguiente major. *Porqué:* da tiempo a migrar. *Verificación:* revisión de PR y CHANGELOG.

## 3. Estilos

- Cada componente DEBE usar CSS Modules más variables `--ph-*`. *Porqué:* aísla estilos y centraliza valores. *Verificación:* stylelint y typecheck.
- NO DEBEN usarse hex, `px` ni otros valores literales en CSS de componentes. *Porqué:* los literales esquivan los tokens. *Verificación:* stylelint (`npm run verify`).
- Los estados DEBEN estilarse con atributos `data-*` de React Aria (`[data-hovered]`, `[data-pressed]`, `[data-focus-visible]`, `[data-disabled]`…), no con clases manuales. *Porqué:* garantiza coherencia con el comportamiento real. *Verificación:* revisión; stylelint sobre selectores.

## 4. API de componentes

- `variant`, `size` y `tone` DEBEN ser uniones de strings. NO DEBEN usarse booleanos excluyentes (`primary` + `danger`). *Porqué:* evitan combinaciones imposibles. *Verificación:* typecheck y revisión de API.
- `ref` DEBE recibirse como prop (React 19), sin `forwardRef`. *Porqué:* es el patrón vigente. *Verificación:* typecheck.
- Los componentes DEBEN aceptar `className` y atributos nativos del elemento base. *Porqué:* permiten integrarlos sin envoltorios. *Verificación:* typecheck (props extienden los del elemento).
- Los campos DEBEN soportar modo controlado y no controlado (`value`/`defaultValue`/`onChange`). *Porqué:* cubre uso simple y uso con estado externo. *Verificación:* stories de ambos modos.
- Los interactivos complejos (menús, selects, diálogos, tabs…) DEBEN construirse sobre React Aria Components. NO DEBE reimplementarse foco ni teclado. *Porqué:* es fuente de errores de accesibilidad. Ver ADR 0001. *Verificación:* revisión de imports.
- Si hay más de dos regiones, DEBERÍA usarse composición (`Card.Header`, `Card.Body`) en lugar de props. *Porqué:* evita APIs con muchos props de contenido. *Verificación:* revisión de API.

## 5. Storybook

- La taxonomía DEBE ser Introducción / Foundations / Components / Patterns / Examples, con máximo dos subniveles. *Porqué:* navegación predecible. *Verificación:* build de Storybook y revisión de `title`.
- Las stories DEBEN ir en este orden: `Default`, `Playground`, una story fija por estado o variante en PascalCase (`Loading`, `Disabled`, `Danger`…) y una `Matrix` variante×estado. *Porqué:* cada estado queda documentado y listo para regresión visual. *Verificación:* revisión.
- Los args compartidos DEBEN ir en `meta`. *Porqué:* evita repetición. *Verificación:* revisión.
- `play()` DEBE usarse solo para comportamiento (teclado, foco, menús) y consultar por rol (`getByRole`). *Porqué:* las pruebas por rol validan lo que percibe el usuario. *Verificación:* revisión; Storybook ejecuta los `play`.
- La regla de a11y DEBE ser `'error'` global. `'todo'` solo se admite con una issue enlazada en un comentario. *Porqué:* evita deuda silenciosa. *Verificación:* `.storybook/preview` y revisión.

## 6. Página de componente

Toda página de componente DEBE seguir el orden de `docs/templates/ComponentPage.mdx`: propósito y estado; Default con controles; cuándo usar y cuándo no; anatomía; variantes y estados (Matrix); accesibilidad; props; tokens usados; hacer / no hacer. *Porqué:* documentación uniforme. *Verificación:* revisión de PR.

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

- `npm run verify` DEBE ejecutar `tokens:build`, stylelint y typecheck, y DEBE pasar antes de integrar. *Verificación:* CI y local.
- El build de Storybook DEBE pasar en Docker. *Verificación:* `docker compose` con el Dockerfile del repositorio.
- La regresión visual con Playwright queda como **siguiente paso**; aún no se aplica.

Ver [ADR 0004](adr/0004-enforcement-estricto.md).
