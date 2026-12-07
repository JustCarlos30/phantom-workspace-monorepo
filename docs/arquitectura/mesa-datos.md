---
sources: [apps/desktop/src/renderer/data, apps/desktop/src/shared/harness.ts, apps/desktop/src/renderer/mesa/Mesa.tsx, packages/harness/src/task-protocol.mjs, packages/ui/src/patterns/task/model.ts, packages/ui/src/patterns/canvas/types.ts, packages/ui/src/patterns/canvas/TaskNode.tsx, packages/ui/src/patterns/canvas/Canvas.tsx]
---
# Datos de la mesa

## Qué es

La mesa (`Mesa.tsx`) no sabe de dónde salen sus datos: habla solo con un `MesaSource`. Hoy hay dos implementaciones: la demo, que simula todo, y la del harness, que trae las tareas reales y deja el resto en la demo. Los tipos de tarea usan el vocabulario del harness: mismos estados, causas y nombres de campo.

## Diagrama

```mermaid
flowchart LR
  Mesa[Mesa.tsx] -- "lee y ordena" --> Src{{MesaSource<br/>data/source.ts}}
  Src -. "Electron" .-> H[createHarnessSource<br/>data/harness.ts]
  Src -. "sin puente" .-> D[createDemoSource<br/>data/demo.ts]
  H -- "tareas" --> B[window.phantom.harness]
  H -- "sesiones, revisión, Phantom, ajustes" --> D
  D -- "fixtures" --> F["@ds/demo"]
  H & D -- "MesaSink: patchSession, deliverReview,<br/>tasks, harness" --> Mesa
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Contrato | `apps/desktop/src/renderer/data/source.ts` | `MesaSource` (lectura, `connect`, órdenes a sesión, revisión, Phantom, ajustes) y `MesaSink` (lo que la fuente le cuenta a la mesa). |
| Elección | `apps/desktop/src/renderer/data/index.ts` | `createMesaSource()`: harness si existe `window.phantom.harness`; si no, demo. |
| Demo | `apps/desktop/src/renderer/data/demo.ts` | Fixtures de `@ds/demo` y el ritmo simulado (pensar, pasos, arreglos, integración, un bloqueo que llega solo). |
| Harness | `apps/desktop/src/renderer/data/harness.ts` | Tareas reales con `toCanvasTask`; el resto lo delega en la demo. |
| Vocabulario | `packages/harness/src/task-protocol.mjs` | Estados, carriles, causas y espera de la tarea, reexportados por la UI; los tipos se derivan de los esquemas de lectura. `TaskRecord` sigue siendo la proyección de presentación de la ficha. |
| Tarea del lienzo | `packages/ui/src/patterns/canvas/types.ts` | `CanvasTask`: recorte de `tasks.document` y del último run; `checkState` deduce «en curso» de `verifying`. |

## Qué sale de dónde

| Dato | Origen | Nota |
| --- | --- | --- |
| Tareas del lienzo | harness | `goal`, `status`, `lane`, `checks` con `passed`, `budget.tokensSpent`, `cause`, `next`, `waiting`, `supersedes`. |
| Estado de la conexión | harness (main) | `connecting`, `connected`, `off`. |
| Proyectos, espacios, objetos del mapa, ambiente | UI | El harness no agrupa tareas por espacio. |
| Sesiones (chat, permisos, preguntas, terminal) | demo | Su dueño será el host actual (ADR 0009 §1, aceptado); la conexión aún no está implementada. |
| Revisión e integración | demo | El harness nunca registra integración (`closure.integration` es siempre `not_recorded`). |
| Respuestas de Phantom | demo | `phantom ask` y `route` existen, pero no devuelven comandos de la mesa. |
| Proveedores | demo | La forma ya es la de `phantom board` (`usedPercent`, `windowMinutes`, `resetsAt`, avisos). |

## Flujos

1. Al cargar el módulo, `Mesa.tsx` crea la fuente una vez (`const data = createMesaSource()`).
2. El estado inicial sale de `data` (sesiones, tareas de `data.workspace`, `data.harness`).
3. Un `useEffect` le entrega a la fuente un `MesaSink` y guarda la desconexión. La fuente avisa por ahí: sesiones que cambian, revisiones nuevas, la lista de tareas y el estado del harness.
4. Las órdenes del usuario (enviar, parar, revisar, preguntar a Phantom) van a métodos de `data`; lo que pase después vuelve por el sink.
5. Para tareas, foto y actualizaciones de IPC llevan revisión. El adaptador aplica primero la foto y luego los lotes en vuelo posteriores; cada reemplazo sustituye la colección completa. No retrocede por una respuesta antigua.

## Límites y trampas

- **Sin `review` ni `draft` como estado de tarea.** «Esperando revisión» es de las sesiones (`CanvasAttention`), no de las tareas; `failed` es de un run.
- **Las fixtures llevan ids `task_…` legibles**, no uuids; los `flyTo` de la demo de Phantom apuntan a ellos.
- **`Mesa.stories.tsx` tiene su propia demo** y no usa `data/`.
- **Conectar algo nuevo es escribir otra fuente o extender la del harness**, nunca tocar `Mesa.tsx` para meter datos.
- **Desconocido no es cero:** `CanvasTask.budget` admite `null` para consumo no medido y para tope no declarado; el nodo lo dice y solo dibuja progreso cuando conoce ambos números.
- **Controlador perdido no es tarea fallida:** `controller` es una observación separada del estado durable. El nodo muestra el motivo y el lienzo lo incluye en la atención fuera de pantalla.

## Cómo verificarlo

- `npm run verify` desde la raíz: tipos, tokens, lint y pruebas de la conexión/réplica.
- `npm run app`: con el servicio del harness, el lienzo muestra las tareas del repo; sin él, el pie dice «Harness apagado» y el lienzo queda vacío.
