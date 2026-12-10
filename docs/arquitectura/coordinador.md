---
sources: [apps/desktop/src/main/coordinator.ts, apps/desktop/src/main/coordinator-pending.ts, apps/desktop/src/main/attention.ts, apps/desktop/src/shared/coordinator.ts, apps/desktop/src/shared/mesa-orders.ts, apps/desktop/src/renderer/coordinator, apps/desktop/src/renderer/mesa/useCoordinatorDesk.ts, apps/desktop/e2e/coordinator.spec.mjs, apps/desktop/e2e/coordinator-history.spec.mjs, apps/desktop/src/renderer/mesa/palette.ts, packages/ui/src/patterns/mesa/palette.ts]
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
| Resumen pendiente | `main/coordinator-pending.ts` | `PendingSummaryFile`: el resumen de una compactación, apuntado en `userData/coordinator-pending.json` mientras no está en el hilo nuevo. Un pendiente por proyecto; no es memoria. |
| Avisos | `main/attention.ts` | `deriveAttention` (pura) y el controlador que relee solo lo que cambió. |
| Enlace | `main/index.ts` | Un segundo `HostRpc` para coordinador y avisos; canales `coordinator:*`, `attention:*` y `workspace:open-project`. |
| Puente de órdenes | `renderer/coordinator/desk.ts` | `MesaOrderPort`, `planOrder` (orden → paso con su acción) y `deskBlock` (estado de la mesa para el agente). |
| Seguimiento | `renderer/coordinator/conversation.ts` | Sigue la respuesta real: herramientas como pasos, órdenes al terminar, y los estados sin conexión o perdido. |
| Historial | `renderer/coordinator/history.ts` | `historyTurns`: de la conversación del host a los turnos de la isla, sin protocolo ni turnos automáticos. |
| Resultados de órdenes | `renderer/coordinator/outcomes.ts` | Registro de lo que pasó con cada orden (hecha, falló, espera el sí, rechazada, no válida) hasta que viaja al agente. |
| Avisos en la isla | `renderer/coordinator/alerts.ts` | De `AttentionItem` a `PhantomAlert`, con el proyecto y sin repetir lo que la mesa ya pinta. |
| Cableado | `renderer/mesa/useCoordinatorDesk.ts` | Lo único que `Mesa.tsx` monta: puerto, avisos, acciones de aviso y la línea de estado del hilo. |

## Flujos

1. **Pedido.** `Mesa.ask` llama a `data.ask`; con el host, `desk.ask` antepone `<mesa-estado turno="…">` (sesiones, tareas, proyectos y lo que espera a Carlos) y lo envía por `coordinator:send`. El main añade el preámbulo si el hilo está vacío y llama a `chat.send`.
2. **Respuesta.** Cada foto del main (`coordinator:update`) avanza el pedido: se localiza por su `turno`, las herramientas aparecen como pasos, y al terminar `parseReply` separa texto y órdenes. Cada orden válida es un paso con `run`; las que esperan el sí quedan en `approval`.
3. **Revisión por orden.** `review.open` con el id de una sesión abre su hoja; si aún no hay vuelta leída, la mesa la pide (`loadReview`) y falla con «no tiene cambios que revisar» si no hay nada. Con el id de una tarea abre la evidencia de su intento.
4. **Ejecución.** `Mesa.tsx` ejecuta `run` al hacerse el paso o al aprobarlo. La acción valida el id contra la mesa de ese momento y llama al puerto (`newSession`, `flyTo`, `closeSession`…), que usa los mismos caminos que los botones. Un fallo deja el paso en error y el motivo en el aviso de la mesa.
5. **Resultado de las órdenes.** Cada orden queda anotada en el registro con lo que le pasa: al planearla, al ejecutarla la mesa, al rechazarla Carlos (`PhantomPlanStep.reject`). El siguiente pedido lleva en `<mesa-estado>` la lista `resultadosDeOrdenes` con lo que el agente aún no sabe; solo se da por contado cuando `coordinator:send` se confirma, y una orden que cambia después (la que esperaba el sí y se aprueba) se vuelve a contar. El preámbulo le dice al agente que no dé una orden por hecha hasta verla ahí.
6. **Detener.** Mientras Phantom responde, el botón del campo pasa a «Detener a Phantom» (`Composer.onStop` → `desk.stop()` → `coordinator:stop` → `chat.stop`). La respuesta se cierra como detenida; si el host paró antes de crear la respuesta, el pedido se cierra con «Phantom se detuvo antes de responder».
7. **Historial al abrir.** La primera foto con conversación de cada proyecto pasa por `historyTurns` y `Mesa` la pone como turnos de la isla: lo que escribió Carlos (sin preámbulo ni `<mesa-estado>`) y el texto de cada respuesta. No se rehidrata al reconectar ni tras compactar.
8. **Avisos.** Al conectar, el main lee `state.get`, `global.feed`, `terminal.list` de los proyectos con terminales y `chat.get` de cada conversación. Después, cada evento ensucia solo su parte (`chat.update` una conversación, `session.changed` las terminales de un proyecto) y una pasada agrupada (400 ms) relee lo sucio. Un aviso de otro proyecto lleva a él con `workspace:open-project`; la ruta la pone el main.
9. **Compactación.** Tras ver terminar un turno, o antes de enviar, si `contextTokens / contextWindow ≥ 0,8` o `contextTokens` pasa el tope de contexto de 140k (`CONTEXT_CAP` en `shared/workspace.ts`, decisión del 2026-12-10), lo que ocurra antes; sin ventana conocida solo cuenta el tope: turno de consolidación (guardar en memoria por MCP y resumir entre `<resumen-hilo>`), `chat.clear`, y primer mensaje del hilo nuevo con preámbulo y resumen. Lo que Carlos escriba mientras tanto entra en la cola del host. Antes de `chat.clear` el resumen se apunta en el perfil y se quita cuando el hilo nuevo arrancó. Si la app muere (o el envío falla) en medio, el siguiente arranque no gasta un turno: el resumen viaja delante del primer mensaje que Carlos envíe (`carriedSummary`). Si el hilo ya lo tiene o no llegó a borrarse, el pendiente se descarta.
10. **Motor de la isla.** Al empezar un hilo (primer mensaje) y al reiniciarlo tras compactar, el main fija motor y modelo con `chat.configure {provider, model}`. Los da `CoordinatorOptions.engine`, que en la app es `ModelsConfig.coordinator()` (Ajustes › Modelos, [ajustes.md](ajustes.md)): Claude Haiku por omisión, u OpenCode con un modelo de OpenRouter. Si el configurador no se puede leer, vale Claude Haiku (`DEFAULT_COORDINATOR_ENGINE`). Cambiarlo no toca un hilo en curso.

```mermaid
stateDiagram-v2
  [*] --> off: sin proyecto o sin host
  off --> idle: chat.get responde
  idle --> running: chat.send
  running --> idle: turno terminado
  running --> compacting: turno terminado y contexto ≥ 80 % o > 140k
  idle --> compacting: pedido nuevo y contexto ≥ 80 % o > 140k
  compacting --> running: resumen, chat.clear y arranque
  compacting --> idle: sin resumen (el hilo queda entero)
```

## El campo como paleta

Ctrl K (`palette.open`) enfoca el campo de Phantom. Con `/` lista los comandos del registro. Con texto libre sugiere a dónde ir con lo que la mesa ya tiene en memoria: sesiones del proyecto, objetos del lienzo, tareas del harness y los demás proyectos del host (`renderer/mesa/palette.ts` arma la lista; `paletteMatches`, en `packages/ui/src/patterns/mesa/palette.ts`, filtra y ordena). Elegir una sugerencia selecciona la sesión y vuela a ella, enseña el objeto, vuela a la tarea o cambia de proyecto. Nada de esto pasa por `coordinator:send`: sugerir e ir no gastan un turno del agente. Enter sin elegir una sugerencia envía el texto a Phantom, como antes.

## Límites y trampas

- Cada foto de avisos va también al shell de escritorio, que cuenta «N te necesitan» en la bandeja y notifica lo que interrumpe; el clic vuelve a la isla por `desk.onAlert` (`attentionAlertId`, `docs/arquitectura/escritorio.md`).
- **Qué no está comprobado con un modelo real:** que Claude siga el preámbulo (escribir el bloque de órdenes, guardar en memoria antes del resumen) y que el MCP `phantom` esté disponible en esa conversación. La E2E usa un modelo determinista; el resto del camino (host, IPC, órdenes, compactación) es real.
- El coordinador es por proyecto. No hay conversación global: la del host no tiene memoria ni órdenes de mesa.
- El historial de la isla es el hilo vigente del host: tras una compactación empieza en el resumen, y el host recorta cada conversación a 400 mensajes. Las órdenes de turnos antiguos se nombran («Pidió una orden de mesa»), no se vuelven a ofrecer ni se dan por hechas; los pasos de herramientas no se reconstruyen.
- El agente ve el resultado de sus órdenes en el siguiente pedido, no antes: no hay turno automático tras ejecutar. El registro vive en la ventana: si la app se cierra con resultados sin contar, esos se pierden (la mesa sigue diciendo su estado real en cada bloque).
- Las terminales (PTY) aún no se pintan en la mesa: su aviso dice el proyecto y lleva a él, pero no hay nodo al que volar ni forma de contestar su permiso desde aquí.
- Un permiso de otro proyecto no se contesta desde el aviso: primero se va al proyecto.
- El feed del host se agrupa en un aviso por proyecto y no interrumpe. Hoy trae tareas antiguas de la app anterior.
- Cada pasada relee conversaciones completas (`chat.get`); con muchas conversaciones largas transmitiendo a la vez no hay presupuesto medido. Una pasada completa contra el host real (16 proyectos, 13 conversaciones) tardó 0,5 s el 2026-12-07.
- El resumen pendiente se entrega con el siguiente mensaje de Carlos, no al abrir: hasta entonces el hilo nuevo está vacío. Si el archivo del perfil se borra o se daña en ese intervalo, el resumen se pierde; lo guardado en memoria, no.
- `Mesa.tsx` solo cablea: la lógica está en `renderer/coordinator` y en el hook.

## Cómo verificarlo

```sh
npm run verify
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e
```

- `test/mesa-orders.test.mjs`: catálogo, validación, aprobación y ejecución contra un puerto.
- `test/attention.test.mjs`: avisos entre proyectos, relectura por eventos y cortes.
- `test/coordinator.test.mjs`: preámbulo, umbral (ventana y tope de 140k), compactación completa y sus fallos.
- `test/coordinator-pending.test.mjs`: muerte de la app antes y después de `chat.clear`, entrega en el siguiente arranque, envío fallido y sin doble entrega.
- `test/coordinator-desk.test.mjs`: seguimiento de la respuesta, cola, pérdida y desconexión.
- `test/coordinator-history.test.mjs`: historial desde el hilo, registro de resultados, qué viaja en el siguiente pedido y detener.
- `e2e/coordinator-history.spec.mjs`: Electron y host reales; resultados de órdenes en el turno siguiente, detener y reabrir la app con el historial.
- `e2e/coordinator.spec.mjs`: Electron y host reales; conversación, sesión creada por orden, cierre con aprobación, compactación y reinicio del host.
