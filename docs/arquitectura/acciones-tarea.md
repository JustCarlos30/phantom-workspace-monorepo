---
sources: [apps/desktop/src/shared/task-actions.ts, apps/desktop/src/main/task-actions.ts, apps/desktop/src/main/task-record.ts, apps/desktop/src/renderer/mesa/TaskInspector.tsx, apps/desktop/test/task-actions.test.mjs, apps/desktop/e2e/task-context.spec.mjs]
---
# Acciones de tarea y ficha de card

## Qué es

La ficha de una tarea del harness ofrece lo que esa tarea admite ahora: ejecutar, cancelar, recuperar, verificar, detener o ampliar presupuesto. La orden va a `phantom.control` del host, que lanza la CLI del harness con su política y su controlador; el MCP `tasks` solo lee. La ficha de una card trae además la de cada entrega hija.

## Diagrama

```mermaid
flowchart LR
  F[TaskInspector] -- "IPC workspace:task-actions" --> O[offerTaskActions]
  F -- "IPC workspace:task-action {action, reason?}" --> P[taskControlPayload]
  P -- "solo una acción ofrecida" --> W[WorkspaceController.controlTask]
  W -- "RPC phantom.control" --> Host[host actual]
  Host -- "CLI run / cancel / recover / verify / amend · SIGINT" --> H[harness]
  H -- "eventos de tarea" --> Feed[connectHarness]
  Feed -- "harness:update" --> F
  C[cardChildren] -- "hijas de la colección leída" --> R[toTaskRecord]
  R -- "IPC workspace:task" --> F
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Oferta | `shared/task-actions.ts` | `offerTaskActions(documento)`: función pura que decide las acciones, cuál es la del `next` (`primary`), su motivo, si pide confirmación o motivo escrito, y una nota cuando el paso siguiente no puede darse desde la ficha. |
| Guarda del main | `main/task-actions.ts` | Valida la petición del renderer (`{action, reason?}` estricto) y solo deja pasar una acción que la oferta contiene. Arma la orden para el host. |
| Envío | `main/workspace.ts` (`controlTask`) | `phantom.control` con el proyecto abierto. `runTask` usa el mismo camino. |
| Ficha | `main/task-record.ts` | `toTaskRecord(documento, todas)`: proyección validada. En una card añade `children` con `cardChildren`. |
| Vista | `renderer/mesa/TaskInspector.tsx` | Pinta los botones con su motivo, confirma las destructivas, pide el motivo de `amend` y relee cuando el feed cambia la tarea. |

## Qué se ofrece

| Estado de la tarea | Acción principal | Otras |
| --- | --- | --- |
| `ready` | Ejecutar (no en `live`) | Cancelar |
| `running`, `verifying`, `recovering` con controlador vivo | — | Detener |
| Igual, con controlador `gone` o `reused` | Recuperar | — |
| `blocked`, último intento reconciliado por `recover` y con checks | Verificar | Reintentar, Cancelar |
| `blocked` por `budget` (tokens o turnos) | Ampliar presupuesto (con motivo) | Reintentar, Cancelar |
| `blocked` por `budget` de tiempo | — (nota: contrato nuevo) | Reintentar, Cancelar |
| `blocked` por `contract` o `judge` | — (nota: `revise` desde una sesión) | Reintentar, Cancelar |
| `blocked` por `work`, `provider`, `harness`, `interrupted`, `unknown` | Reintentar | Cancelar |
| `completed`, `cancelled`, `expired`, `superseded` | — | — |
| Entrega hija de una card (`parentTaskId`) | — (nota: se gobierna desde su card) | — |

## Flujos

1. Al abrir la ficha, el renderer pide la proyección (`workspace:task`) y la oferta (`workspace:task-actions`). Las dos salen del documento que el main ya tiene del feed.
2. Un botón sin riesgo envía la orden. Cancelar y Detener abren antes una confirmación que dice qué se pierde; Ampliar pide un motivo de una línea (8 a 300 caracteres), con la misma regla que aplica el host.
3. El main vuelve a calcular la oferta con el documento vigente. Si la acción ya no está, rechaza; si está, llama a `phantom.control`.
4. El host ejecuta: `cancel` y `amend` de forma síncrona con la CLI; `run`, `recover` y `verify` lanzan un controlador y responden al arrancarlo; `stop` envía SIGINT al controlador que ese host lanzó.
5. La ficha no deduce el resultado de la respuesta. El cambio llega por el feed de tareas; entonces se releen proyección y oferta. Si en 20 s no cambia nada, el botón vuelve a ofrecerse.
6. Para una card, las hijas son las tareas con ese `parentTaskId` que el último intento enlaza en `run.children`, ordenadas por el plan (`contract.coordination.children`). Sin intento, todas las que la nombran como padre.

## Límites y trampas

- El harness clasifica el bloqueo que deja `phantom recover` («Controlador interrumpido…») como `unknown`, no `interrupted`, y su `next` dice «causa desconocida». Por eso Verificar se decide mirando `run.recovery.state === 'reconciled'`, no la causa.
- `amend` no deja elegir la cifra: el host amplía ×1,5 el tope de tokens o de turnos según lo que nombre el motivo del bloqueo.
- `revise` no está: exige el contrato nuevo completo y el host no lo acepta por `phantom.control`. La ficha lo dice y deja copiar el comando del `next`.
- `stop` solo alcanza a controladores lanzados por el host en marcha. Para uno lanzado desde una terminal, el host responde que no es suyo y ese error se muestra.
- Si un controlador de `run`, `recover` o `verify` falla sin cambiar la tarea, la ficha no lo sabe: el host lo anuncia por `tool.status` y `phantom.controllers`, que la app aún no lee.
- La muerte de un controlador no escribe eventos. La oferta pasa de Detener a Recuperar cuando el main revalida las tareas activas, cada 15 s.
- Una hija que no está en la colección leída no se inventa. Las hijas no ofrecen acciones propias.

## Cómo verificarlo

- `node --test apps/desktop/test/task-actions.test.mjs`: oferta por estado, guarda del main, orden por socket real y ficha de card.
- `PHANTOM_E2E_HOST_ROOT=/ruta/al/host npm run test:e2e`: `e2e/task-context.spec.mjs` mata un controlador real y recorre Detener → Recuperar → Verificar → Cancelar con confirmación.
