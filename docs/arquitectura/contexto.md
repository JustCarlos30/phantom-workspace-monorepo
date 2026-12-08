---
sources: [apps/desktop/src/main/context.ts, apps/desktop/src/shared/context.ts, apps/desktop/src/renderer/data/context.ts, apps/desktop/src/renderer/mesa/ContextInspector.tsx, packages/ui/src/patterns/context/model.ts, packages/ui/src/patterns/context/ContextSheet.tsx, apps/desktop/test/context.test.mjs]
---
# Contexto: memoria, documentos y skills

## Qué es

La hoja «Contexto» enseña lo que el harness tiene del proyecto abierto: su memoria con vigencia, los documentos que quedaron viejos y las skills activas. El main lo lee por el MCP HTTP del harness al abrir la hoja. Lo único que escribe es corregir o retirar una memoria vigente, con la revisión que se ve, un motivo y una confirmación.

## Diagrama

```mermaid
sequenceDiagram
  participant S as ContextInspector
  participant M as ContextReader (main)
  participant H as MCP HTTP del harness
  S->>M: IPC context:read
  M->>H: initialize
  par
    M->>H: memory_query list (páginas de 100)
  and
    M->>H: docs
  and
    M->>H: skills_resolve
  end
  M-->>S: ContextDocument validado, por secciones
  S->>M: IPC context:history (al desplegar una memoria)
  M->>H: memory_query history
  M-->>S: revisiones con su motivo
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Lector | `main/context.ts` | `ContextReader`: una sesión MCP por lectura, esquemas Zod de cada respuesta y paginación con guarda de avance. |
| Documentos | `shared/context.ts` | Tipos de lo que cruza el IPC. Cada sección es `{ok, value}` o `{ok: false, message}`. |
| Traducción | `renderer/data/context.ts` | `toContextView`: documento → `ContextData` de la hoja y avisos por pestaña. Sin Zod. |
| Vista | `renderer/mesa/ContextInspector.tsx` | Lee al abrir, pide el historial al desplegar una memoria y, sin fuente real (la demo), enseña los datos de demo. |
| Hoja | `packages/ui/src/patterns/context` | `ContextSheet` y su modelo. Para lo real ganó `body` en la memoria, `drift` (documentos con `sources:`), `problems` y `onOpenMemory`. |

## Flujos

1. `/contexto` o `G, C` abre la hoja. El renderer pide `context:read`; el main localiza el servicio (`mcp-http.json` y token) y abre una sesión MCP con 30 s por petición.
2. Las tres lecturas van en paralelo. Cada una se valida; la que falla deja su mensaje y no tapa las otras.
3a. Corregir y retirar. Cada memoria vigente ofrece «Corregir…» (título y texto) y «Retirar…». El formulario exige el motivo y pide confirmar antes de enviar. El renderer manda `{id, revision, …}` por `context:memory-edit` o `context:memory-retire`; el main valida (`memoryEditSchema`, `memoryRetireSchema`) y llama a `memory_edit` o `memory_retire` con esa revisión. `memory_edit` exige la memoria entera: el main relee el registro en la misma sesión MCP y conserva clave, tipo, alcance, espacio, fuentes y caducidad; solo cambian título y texto. Al corregir, Knowledge vuelve a observar las fuentes, así que una memoria «Revisar la fuente» pasa a vigente: corregirla es afirmar que vale con el código de ahora. Si la revisión ya no es la leída (otra sesión escribió antes), no se escribe nada: vuelve `{ ok: false, conflict: true }`, la hoja se recarga y un aviso en la pestaña lo dice. Tras una escritura correcta también se recarga. Otro rechazo del harness (una fuente que ya no existe, por ejemplo) se enseña en el formulario y lo escrito no se pierde.
3. La memoria llega completa: vigentes, con evidencia cambiada o perdida (`validity.changedEvidence`) y retiradas. La hoja las agrupa en «Revisar la fuente», «Vigentes» y «Retiradas».
4. Al desplegar una memoria se pide su historial y se añade a esa entrada.
5. Los documentos son los que declaran `sources:`. Arriba van los que hay que actualizar, con los commits y los archivos sin commit que los dejaron viejos; plegados, los que siguen al día.
6. Cerrar y volver a abrir relee todo. No hay caché ni conexión permanente.

## Límites y trampas

- Solo el proyecto abierto. La vista «Todos» de la hoja tiene un único proyecto.
- Las skills se enumeran con `skills_resolve` y `list: true`, por páginas de 100 (`offset`), hasta el final. Hace falta un harness 0.11.0 o posterior en el servicio: uno anterior rechaza `list` y la pestaña enseña ese error. Una paginación que no avanza también se dice en la pestaña.
- El harness no guarda propuestas por consolidar, quién lee cada documento ni de qué tarea salió una memoria. Esas partes de la hoja van vacías; no se rellenan con demo.
- No se crean memorias desde la hoja y «Guardar propuesta» no tiene datos detrás. No se cambian clave, tipo, alcance, espacio ni fuentes: para eso, `memory_edit` desde una terminal. Una memoria retirada no se reactiva. Recargar tras escribir cierra las entradas desplegadas.
- No se enseñan convenciones (`conventions_query`): la hoja no tiene dónde.
- Cada lectura queda en el ledger de uso del harness (`usage.sqlite`) con cliente `phantom-desktop`.
- El id del proyecto en la hoja es su nombre, porque la hoja lo pinta junto a las skills de proyecto.
- El enlace a «Ajustes › Agentes» no se ofrece con el host: los ajustes reales aún no están conectados.

## Cómo verificarlo

- `node --test apps/desktop/test/context.test.mjs`: servidor MCP falso (paginación, fallo parcial, formas inválidas, sin servicio) y servidor real del monorepo (vigencia por evidencia, retiro con historial, documento viejo; corregir y retirar con la revisión leída, choque de revisión sin escritura, validación de lo que manda el renderer). `e2e/task-context.spec.mjs` corrige, choca y retira desde la hoja contra el harness aislado.
- `PHANTOM_E2E_HOST_ROOT=/ruta/al/host npm run test:e2e`: `e2e/task-context.spec.mjs` abre la hoja en Electron contra un harness aislado, antes y después de cambiar el código citado.
