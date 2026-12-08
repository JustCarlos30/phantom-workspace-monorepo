---
sources: [apps/desktop/src/renderer/data, apps/desktop/src/shared/harness.ts, apps/desktop/src/renderer/mesa/Mesa.tsx, packages/harness/src/task-protocol.mjs, packages/ui/src/patterns/task/model.ts, packages/ui/src/patterns/canvas/types.ts, packages/ui/src/patterns/canvas/TaskNode.tsx, packages/ui/src/patterns/canvas/Canvas.tsx]
---
# Datos de la mesa

<!-- 2026-12-07: `Mesa.tsx` monta la capa de páginas de agente junto al lienzo (navegador-agentes.md); los datos de la mesa no cambiaron. -->
<!-- 2026-12-07 (rendimiento): la fuente (`data/workspace.ts`) recibe incrementos (`workspace.onDelta`) y recompone la foto; `toSession` y `sessionsView` conservan la identidad de lo que no cambia, y `Mesa.tsx` guarda el nodo de cada sesión (`mesa/cells.ts`). El contrato `MesaSource`/`MesaSink` no cambió. Detalle y mediciones en sesiones-host.md. -->

## Qué es

La mesa (`Mesa.tsx`) recibe un `MesaSource`: la demo de Storybook, la fuente de tareas y, en Electron, la fuente real que combina host y harness. Proyectos y chats vienen del host; tareas y evidencia, del MCP. Los tipos de tarea usan el vocabulario del harness.

## Diagrama

```mermaid
flowchart LR
  Mesa[Mesa.tsx] -- "lee y ordena" --> Src{{MesaSource<br/>data/source.ts}}
   Src -. "Electron" .-> W[createWorkspaceSource<br/>data/workspace.ts]
   W -- "proyecto y conversaciones" --> Host[window.phantom.workspace]
   W -- "tareas" --> H[createHarnessSource<br/>data/harness.ts]
  Src -. "sin puente" .-> D[createDemoSource<br/>data/demo.ts]
  H -- "tareas" --> B[window.phantom.harness]
   H -. "eventos demo desactivados en la fuente real" .-> D
  D -- "fixtures" --> F["@ds/demo"]
  H & D -- "MesaSink: patchSession, deliverReview,<br/>tasks, harness" --> Mesa
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Contrato | `apps/desktop/src/renderer/data/source.ts` | `MesaSource` (lectura, `connect`, órdenes a sesión, revisión, Phantom, ajustes) y `MesaSink` (lo que la fuente le cuenta a la mesa). `desk` es el coordinador real (solo con el host) y un `PhantomPlanStep` puede traer su acción (`run`); ver [coordinador.md](coordinador.md). |
| Elección | `apps/desktop/src/renderer/data/index.ts` | `createMesaSource()`: harness si existe `window.phantom.harness`; si no, demo. |
| Demo | `apps/desktop/src/renderer/data/demo.ts` | Fixtures de `@ds/demo` y el ritmo simulado (pensar, pasos, arreglos, integración, un bloqueo que llega solo). |
| Harness | `apps/desktop/src/renderer/data/harness.ts` | Tareas reales con `toCanvasTask`; el resto lo delega en la demo. |
| Host | `apps/desktop/src/renderer/data/workspace.ts` | Proyecto y sesiones reales, comandos async y acceso a ficha/revisión, acciones de tarea (`taskActions`, `taskAction`) y contexto real (`liveContext`). No conecta los temporizadores de la demo. |
| Contexto | `apps/desktop/src/renderer/data/context.ts` | Traduce lo que el main leyó del harness al modelo de la hoja; ver [contexto.md](contexto.md). |
| Sesión completa | `apps/desktop/src/renderer/data/session-adapter.ts`, `session-ops.ts` | `toSession` y la vista de sesiones (`MesaSink.sessionsView`: proveedores, catálogos, árboles, archivadas); `MesaSource.sessionOps` son las órdenes fuera del turno. Detalle en [sesiones-host.md](sesiones-host.md). |
| Vocabulario | `packages/harness/src/task-protocol.mjs` | Estados, carriles, causas y espera de la tarea, reexportados por la UI; los tipos se derivan de los esquemas de lectura. `TaskRecord` sigue siendo la proyección de presentación de la ficha. |
| Tarea del lienzo | `packages/ui/src/patterns/canvas/types.ts` | `CanvasTask`: recorte de `tasks.document` y del último run; `checkState` deduce «en curso» de `verifying`. |

## Qué sale de dónde

| Dato | Origen | Nota |
| --- | --- | --- |
| Tareas del lienzo | harness | `goal`, `status`, `lane`, `checks` con `passed`, `budget.tokensSpent`, `cause`, `next`, `waiting`, `supersedes`. |
| Estado de la conexión | harness (main) | `connecting`, `connected`, `off`. |
| Proyecto | host + Git | Identidad y carpeta del host, rama consultada a Git. |
| Objetos del lienzo | host (`MesaSink.objects`) | Notas, imágenes, navegadores y grupos: ver [objetos-lienzo.md](objetos-lienzo.md). En la demo, memoria. |
| Comentarios del lienzo | host (`MesaSink.comments`, `MesaSource.comments`) | Hilos clavados en el lienzo o en un nodo: ver [lienzo-seleccion-comentarios.md](lienzo-seleccion-comentarios.md). En la demo no hay `comments`: la herramienta Comentario no se ofrece. |
| Posiciones, cámara, espacios y proyectos recientes | host (`MesaSink.layout`, `MesaSource.layout`) | Ver [layout-mesa.md](layout-mesa.md). En la demo no hay `layout`: rejilla y espacios de muestra, sin guardar. |
| Terminales | `terminals` (`withTerminals`, `data/terminal.ts`) | PTY del host; entran como sesiones `provider: 'terminal'`. Ver `terminal.md`. En la demo no hay PTY y no se ofrece. |
| Copia de trabajo | `setups` (`createSetupSource`, `data/worktree-setup.ts`) | Qué nodos preparan su worktree o instalan dependencias, cuáles fallaron y reintentar. Ver `sesion-worktree.md`. En la demo no existe y no hay banda. |
| Chats, permisos y preguntas | host | La conversación se relee y sus órdenes esperan confirmación. PTY/xterm sigue pendiente. |
| Modelos por proveedor | host (`chat.models`) | `MesaSource.models` y el cuarto argumento de `sink.workspace`. Sin catálogo, el nodo no ofrece elegir modelo; la demo trae los alias de Claude. |
| Revisión de tarea | artefacto del harness | Parche histórico de solo lectura. No registra integración de ramas. |
| Revisión de sesión | host (`repo.*`, `branch.*`, `merge.*`) | `data/review.ts` relee al terminar cada turno y entrega la vuelta por `deliverReview`/`dropReview`; la sesión llega con `changes`, `integration` y `chores`. Ver [revision-sesiones.md](revision-sesiones.md). |
| Respuestas principales de Phantom | pendientes | La fuente real indica abrir una sesión; no simula una respuesta de IA. |
| Uso de proveedores | harness (herramienta `limits`, vía main) | El main la lee cada minuto (`main/limits.ts`) y la reparte por `limits:update`; la mesa la pasa a la barra de sesiones y al pie de Phantom. Sin dato (servicio sin la herramienta, sin conexión o lectura en curso) llega `null`: la barra dice «Sin dato del harness» y no pinta porcentajes. |
| Contexto (memoria, documentos, skills) | harness, vía main | `MesaSource.liveContext`; se lee al abrir la hoja. `MesaSource.context` son los datos de demo y solo se usan sin esa fuente. |
| Acciones de tarea | host (`phantom.control`) | La oferta la calcula el main; ver [acciones-tarea.md](acciones-tarea.md). |
| Ajustes | host y perfil de Electron | `useSettingsDesk` y `data/settings.ts`; ver [ajustes.md](ajustes.md). Teléfono y Conexiones no están conectadas y lo dicen. |
| Entorno (Docker) e Historial (Git) | host, a demanda (`MesaSource.environment`, `MesaSource.history`) | Sin eventos: cada hoja lee al abrirse. Sin puente (la demo) no hay fuente y la barra superior no las ofrece: ver [hojas-entorno-historial.md](hojas-entorno-historial.md). |

## Flujos

1. Al cargar el módulo, `Mesa.tsx` crea la fuente una vez (`const data = createMesaSource()`).
2. El estado inicial sale de `data` (sesiones, tareas de `data.workspace`, `data.harness`).
3. Un `useEffect` le entrega a la fuente un `MesaSink` y guarda la desconexión. La fuente avisa por ahí: sesiones que cambian, revisiones nuevas, la lista de tareas y el estado del harness.
4. Las órdenes del usuario (enviar, parar, revisar, preguntar a Phantom) van a métodos de `data`; lo que pase después vuelve por el sink.
5. Para tareas, foto y actualizaciones de IPC llevan revisión. El adaptador aplica primero la foto y luego los lotes en vuelo posteriores; cada reemplazo sustituye la colección completa. No retrocede por una respuesta antigua.
6. Las decisiones de la revisión (`requestChanges`, `discard`, `integrate`, `askToResolve`) pueden devolver una promesa: si falla, la mesa avisa y vuelve a montar la hoja para que no afirme lo que no pasó. En modo host las revisiones no salen de `data.reviews` (vacío) sino de las vueltas que entrega la fuente.
7. Las órdenes de sesión son async y se ejecutan fuera de actualizadores de React; la creación conserva el UUID del host. Los errores se muestran como avisos reales.

## Límites y trampas

- `Mesa.tsx` engancha dos hooks del shell de escritorio (`useShellNavigation`, `useHostStart`) que no pasan por la fuente de datos (`docs/arquitectura/escritorio.md`).
- **Sin `review` ni `draft` como estado de tarea.** «Esperando revisión» es de las sesiones (`CanvasAttention`), no de las tareas; `failed` es de un run.
- **Las fixtures llevan ids `task_…` legibles**, no uuids; los `flyTo` de la demo de Phantom apuntan a ellos.
- **`Mesa.stories.tsx` tiene su propia demo** y no usa `data/`.
- **Conectar algo nuevo es escribir otra fuente o extender la del harness**, nunca tocar `Mesa.tsx` para meter datos. Los objetos del lienzo siguen esa regla: `Mesa.tsx` solo cablea `useCanvasObjects`.
- **Desconocido no es cero:** `CanvasTask.budget` admite `null` para consumo no medido y para tope no declarado; el nodo lo dice y solo dibuja progreso cuando conoce ambos números.
- **Controlador perdido no es tarea fallida:** `controller` es una observación separada del estado durable. El nodo muestra el motivo y el lienzo lo incluye en la atención fuera de pantalla.
- **El uso de proveedores depende del servicio instalado.** La herramienta `limits` existe desde el commit b28db94; un servicio del harness arrancado con un paquete anterior responde «Unknown tool» y la barra se queda en «Sin dato del harness» aunque diga la misma versión (0.10.1). Hay que reinstalar y reiniciar el servicio.
- **`limits` es una lectura lenta.** Recorre las transcripciones de Claude de la semana (medido 2,7–13,5 s con 2 GB, 2026-12-07); por eso `main/limits.ts` espera hasta 60 s y no los 15 s del transporte.
- **La barra de la app abre también «En reposo».** Con el `defaultExpanded` de Storybook (solo lo que te necesita y lo que trabaja), una mesa real con sesiones en reposo parecía vacía.
- **La voz no es un dato de la fuente.** `data/voice.ts` solo crea el motor que `Mesa.tsx` inyecta en `useVoice`; el dictado está en [voz.md](voz.md).
- **La fuente real es una vertical acotada**, descrita en [sesiones-host.md](sesiones-host.md); la demo permanece solo para Storybook y no acredita capacidades del host.

## Cómo verificarlo

- `npm run verify` desde la raíz: tipos, tokens, lint y pruebas de la conexión/réplica.
- `npm run app`: con el servicio del harness, el lienzo muestra las tareas del repo; sin él, el pie dice «Harness apagado» y el lienzo queda vacío.
