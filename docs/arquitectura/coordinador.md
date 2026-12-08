---
sources: [apps/desktop/src/main/coordinator.ts, apps/desktop/src/main/attention.ts, apps/desktop/src/shared/coordinator.ts, apps/desktop/src/shared/mesa-orders.ts, apps/desktop/src/renderer/coordinator, apps/desktop/src/renderer/mesa/useCoordinatorDesk.ts, apps/desktop/e2e/coordinator.spec.mjs]
---
# El coordinador (la sesión de abajo)

## Qué es

La isla de Phantom habla con un agente real: la conversación principal del proyecto en el host (`phantom:<proyecto>`). Ese agente puede mover la mesa con un catálogo cerrado de órdenes, la isla avisa de lo que espera a Carlos en todos los proyectos del host, y el hilo se compacta solo al acercarse al límite de contexto. El diseño está en el [ADR 0016](../adr/0016-coordinador-sesion-del-host.md), que sigue en propuesta.

## Diagrama

```mermaid
flowchart LR
  Isla[Phantom + Composer] -- "ask(texto)" --> Desk[createCoordinatorDesk<br/>renderer/coordinator]
  Desk -- "texto + mesa-estado" --> P[preload: coordinator.*]
  P -- "IPC validado" --> C[CoordinatorController<br/>main/coordinator.ts]
  C -- "chat.get / send / clear" --> Host[host: phantom:proyecto]
  Host -- "ejecuta" --> Motor[Claude Code]
  Motor -- "mcp__phantom__*" --> K[Knowledge del harness]
  A[AttentionController<br/>main/attention.ts] -- "state.get, terminal.list,<br/>chat.get, global.feed" --> Host
  A -- "attention:update" --> Desk
  Desk -- "pasos con run()" --> Mesa[Mesa.tsx: MesaOrderPort]
  Desk -- "avisos con proyecto" --> Isla
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Documentos | `shared/coordinator.ts` | Avisos, foto de la conversación, uso de contexto (`contextOf`), umbral `COMPACT_AT` y las marcas del protocolo de texto. |
| Catálogo de órdenes | `shared/mesa-orders.ts` | Las once órdenes, cuáles esperan el sí, `parseReply` y `validateOrder`. Puro: lo usan main y renderer. |
| Conversación | `main/coordinator.ts` | Envía, lee y compacta el hilo `phantom:<proyecto>`. Añade el preámbulo al primer mensaje de cada hilo. |
| Avisos | `main/attention.ts` | `deriveAttention` (pura) y el controlador que relee solo lo que cambió. |
| Enlace | `main/index.ts` | Un segundo `HostRpc` para coordinador y avisos; canales `coordinator:*`, `attention:*` y `workspace:open-project`. |
| Puente de órdenes | `renderer/coordinator/desk.ts` | `MesaOrderPort`, `planOrder` (orden → paso con su acción) y `deskBlock` (estado de la mesa para el agente). |
| Seguimiento | `renderer/coordinator/conversation.ts` | Sigue la respuesta real: herramientas como pasos, órdenes al terminar, y los estados sin conexión o perdido. |
| Avisos en la isla | `renderer/coordinator/alerts.ts` | De `AttentionItem` a `PhantomAlert`, con el proyecto y sin repetir lo que la mesa ya pinta. |
| Cableado | `renderer/mesa/useCoordinatorDesk.ts` | Lo único que `Mesa.tsx` monta: puerto, avisos, acciones de aviso y la línea de estado del hilo. |

## Flujos

1. **Pedido.** `Mesa.ask` llama a `data.ask`; con el host, `desk.ask` antepone `<mesa-estado turno="…">` (sesiones, tareas, proyectos y lo que espera a Carlos) y lo envía por `coordinator:send`. El main añade el preámbulo si el hilo está vacío y llama a `chat.send`.
2. **Respuesta.** Cada foto del main (`coordinator:update`) avanza el pedido: se localiza por su `turno`, las herramientas aparecen como pasos, y al terminar `parseReply` separa texto y órdenes. Cada orden válida es un paso con `run`; las que esperan el sí quedan en `approval`.
3. **Revisión por orden.** `review.open` con el id de una sesión abre su hoja; si aún no hay vuelta leída, la mesa la pide (`loadReview`) y falla con «no tiene cambios que revisar» si no hay nada. Con el id de una tarea abre la evidencia de su intento.
4. **Ejecución.** `Mesa.tsx` ejecuta `run` al hacerse el paso o al aprobarlo. La acción valida el id contra la mesa de ese momento y llama al puerto (`newSession`, `flyTo`, `closeSession`…), que usa los mismos caminos que los botones. Un fallo deja el paso en error y el motivo en el aviso de la mesa.
5. **Avisos.** Al conectar, el main lee `state.get`, `global.feed`, `terminal.list` de los proyectos con terminales y `chat.get` de cada conversación. Después, cada evento ensucia solo su parte (`chat.update` una conversación, `session.changed` las terminales de un proyecto) y una pasada agrupada (400 ms) relee lo sucio. Un aviso de otro proyecto lleva a él con `workspace:open-project`; la ruta la pone el main.
6. **Compactación.** Tras ver terminar un turno, o antes de enviar, si `contextTokens / contextWindow ≥ 0,8`: turno de consolidación (guardar en memoria por MCP y resumir entre `<resumen-hilo>`), `chat.clear`, y primer mensaje del hilo nuevo con preámbulo y resumen. Lo que Carlos escriba mientras tanto entra en la cola del host.

```mermaid
stateDiagram-v2
  [*] --> off: sin proyecto o sin host
  off --> idle: chat.get responde
  idle --> running: chat.send
  running --> idle: turno terminado
  running --> compacting: turno terminado y contexto ≥ 80 %
  idle --> compacting: pedido nuevo y contexto ≥ 80 %
  compacting --> running: resumen, chat.clear y arranque
  compacting --> idle: sin resumen (el hilo queda entero)
```

## Límites y trampas

- Cada foto de avisos va también al shell de escritorio, que cuenta «N te necesitan» en la bandeja y notifica lo que interrumpe; el clic vuelve a la isla por `desk.onAlert` (`attentionAlertId`, `docs/arquitectura/escritorio.md`).
- **Qué no está comprobado con un modelo real:** que Claude siga el preámbulo (escribir el bloque de órdenes, guardar en memoria antes del resumen) y que el MCP `phantom` esté disponible en esa conversación. La E2E usa un modelo determinista; el resto del camino (host, IPC, órdenes, compactación) es real.
- El coordinador es por proyecto. No hay conversación global: la del host no tiene memoria ni órdenes de mesa.
- La isla no recupera los turnos anteriores al reabrir la app: el hilo sigue en el host y el agente lo recuerda, pero la lista de la isla empieza vacía.
- El agente no ve el resultado de sus órdenes hasta el siguiente pedido.
- Las terminales (PTY) aún no se pintan en la mesa: su aviso dice el proyecto y lleva a él, pero no hay nodo al que volar ni forma de contestar su permiso desde aquí.
- Un permiso de otro proyecto no se contesta desde el aviso: primero se va al proyecto.
- El feed del host se agrupa en un aviso por proyecto y no interrumpe. Hoy trae tareas antiguas de la app anterior.
- Cada pasada relee conversaciones completas (`chat.get`); con muchas conversaciones largas transmitiendo a la vez no hay presupuesto medido. Una pasada completa contra el host real (16 proyectos, 13 conversaciones) tardó 0,5 s el 2026-12-07.
- Si la app muere entre `chat.clear` y el arranque del hilo nuevo, el resumen se pierde; lo guardado en memoria, no.
- `Mesa.tsx` solo cablea: la lógica está en `renderer/coordinator` y en el hook.

## Cómo verificarlo

```sh
npm run verify
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e
```

- `test/mesa-orders.test.mjs`: catálogo, validación, aprobación y ejecución contra un puerto.
- `test/attention.test.mjs`: avisos entre proyectos, relectura por eventos y cortes.
- `test/coordinator.test.mjs`: preámbulo, umbral, compactación completa y sus fallos.
- `test/coordinator-desk.test.mjs`: seguimiento de la respuesta, cola, pérdida y desconexión.
- `e2e/coordinator.spec.mjs`: Electron y host reales; conversación, sesión creada por orden, cierre con aprobación, compactación y reinicio del host.
