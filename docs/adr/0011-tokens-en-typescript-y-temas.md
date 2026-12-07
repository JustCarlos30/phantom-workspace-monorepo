# ADR 0011: Tokens en TypeScript, vanilla-extract y sistema de temas

- **Fecha:** 2026-12-05
- **Estado:** Aceptada (Carlos, 2026-12-05)
- **Sustituye a:** ADR 0002 y la parte de fuente de tokens del ADR 0005

## Contexto

- Había dos sistemas de tokens. El vigente estaba escrito a mano en `foundations/tokens.css` (615 líneas). El otro eran los JSON DTCG con la paleta descartada: Style Dictionary los generaba en cada `verify` y nadie los importaba.
- El contrato (`--ph-*`) no tenía tipos, descripciones consultables ni estado. Nada avisaba de un token roto o sin uso.
- El tema solo existía como atributos sueltos (`data-theme`, `data-ambient`…). No había forma de elegirlo, guardarlo ni seguir al sistema operativo.

## Decisión

1. **Los tokens viven en TypeScript**, en `packages/ui/src/tokens/`, un módulo por categoría: `color`, `material`, `typography`, `space`, `shape`, `motion` y `layer`.
   - Cada token tiene valor (o `light`/`dark`), descripción y estado (`stable`, `beta`, `alpha`, `deprecated`).
   - La clave es el nombre CSS sin prefijo (`'ink-2'` → `--ph-ink-2`), así que el mismo grep encuentra el token en TS y en CSS.
2. **Los ejes del tema** (`packages/ui/src/tokens/axes.ts`) son los atributos `data-*` que sobrescriben valores en un subárbol. Nunca crean nombres.
   - De usuario: `ambient`, `sans`, `mono` y `density`.
   - De composición: `sheet`, `dots`, `canvas` y `press`.
   - Además, el movimiento reducido.
3. **vanilla-extract** compila los tokens a CSS en build (`packages/ui/src/theme/tokens.css.ts`). Es el único sitio que escribe `--ph-*` de fundamento.
   - Los estilos nuevos se escriben en `.css.ts` con `vars` tipadas (`vars.radiusControl`) y `recipe()` para las variantes.
   - Los CSS Modules existentes siguen valiendo, porque los nombres no cambian, y migran por piezas.
4. **Temas.**
   - `light` y `dark` son los esquemas base.
   - Un tema personalizado (`defineTheme`) parte de uno de ellos y solo cambia valores de tokens que ya varían con el tema. Se aplica con `data-theme-variant`.
   - Los de la librería se compilan (p. ej. `contrast`). Los que llegan en runtime se inyectan con `registerTheme()`.
5. **Runtime del tema** (`packages/ui/src/theme/store.ts`): un store fuera de React.
   - La preferencia puede ser `system`, `light`, `dark` o un tema propio. Se guarda en `localStorage` y sigue a `prefers-color-scheme`.
   - `applyStoredTheme()` se llama antes de montar React, para que no haya destello.
   - `useTheme()` solo re-renderiza a quien lo llama: el resto cambia por CSS.
   - En Electron, el renderer avisa al main, que ajusta `nativeTheme.themeSource` y el fondo de la ventana.
6. **`npm run tokens:check`** (dentro de `verify`):
   - Falla si algo usa un token inexistente o si un eje o un tema sobrescribe un nombre que no existe.
   - Avisa de los `deprecated` en uso e informa de lo que no se usa y de las variables definidas fuera del registro.

## Verificación de la migración

Se comparó declaración por declaración el CSS que emite vanilla-extract con el `tokens.css` original: las 398 declaraciones coinciden en selector, media y valor, con el mismo orden de cascada. Las únicas declaraciones nuevas son las del tema `contrast`.

## Consecuencias

- Un valor se cambia en un solo sitio, con tipos. Las tablas de Foundations pueden leer el registro en vez de copiarlo.
- El registro completo solo se evalúa en build y en docs. El runtime del tema importa `define` y `axes`, nunca el índice.
- Quedaba fuera del registro `canvas.tokens.css` del lienzo (47 variables). **Actualización:** migrado a `packages/ui/src/tokens/canvas.ts` (commit 69f6dd4); el archivo CSS ya no existe.
- No hay salida para React Native. Si hace falta, se genera desde el registro.
