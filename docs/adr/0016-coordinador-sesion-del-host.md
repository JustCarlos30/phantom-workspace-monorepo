# ADR 0016: El coordinador es la conversación principal del proyecto en el host

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos. Lo implementado en la rama `feat/phantom-coordinador` sigue esta propuesta y se puede cambiar sin tocar la mesa.
- **Relacionados:** ADR 0008 (Titi organiza: avisos por estado y niveles de autonomía), ADR 0009 (opción A: la app habla con el host actual), ADR 0015 (harness por MCP HTTP), ADR 0013 (memoria con una sola implementación)

## Contexto

Carlos pidió (2026-12-07): «la sesión de abajo, que es la que puede mover canvas, mover proyectos, avisarme de qué proyectos y/o terminales necesitan de mí, y poder abrir una conversación que se va limpiando al llegar a un contexto y guarda todo en memoria para que no lo pierda».

En la app nueva la isla (`Phantom.tsx`) existía, pero en modo host contestaba un texto fijo y sus avisos solo miraban las sesiones del proyecto abierto.

Lo que se encontró al investigar (leído en el código del host, `phantom-workspace` en `9a1dab9`, y comprobado contra el host en marcha):

- El host ya tiene una **conversación principal por proyecto**: el nodo sintético `phantom:<workspaceId>` («The project's own conversation with Phantom», `host/chats.mjs`). No es un nodo del lienzo, trabaja en la carpeta del proyecto y usa los mismos RPC que cualquier chat (`chat.get`, `chat.send`, `chat.stop`, `chat.clear`, permisos y preguntas).
- También tiene una **sesión global** (`workspaceId: 'global'`, nodo `phantom:global`): Claude sin herramientas, con `--strict-mcp-config` y solo el MCP `phantom_global` (feed, detalle y un catálogo cerrado de cinco acciones). No puede usar la memoria de Phantom ni conoce la mesa.
- El host reporta el uso de contexto de cada hilo (`meta.contextTokens`, `meta.contextWindow`), leído del propio motor.
- El gate de permisos del host deja pasar sin preguntar las herramientas `mcp__phantom__*` (`phantomTool`, `host/chat-permissions.mjs`), y el MCP `phantom` del harness está instalado a nivel de usuario: una conversación normal de Claude en la carpeta del proyecto lo carga.
- `state.get` sin proyecto devuelve todos los proyectos con sus nodos; `terminal.list` da el estado vivo de cada terminal (permiso pendiente, `screenState`) y `global.feed` las tareas que el host dejó para el operador.
- `chat.continue` (reinicio con resumen) solo existe para Codex; `chat.compact` es la compactación nativa del motor y no guarda nada en memoria.

## Decisión propuesta

1. **Dónde vive.** El coordinador es la conversación principal del proyecto abierto en el host (`phantom:<proyecto>`), por el mismo socket y los mismos RPC que el resto de chats. La ejecuta el motor (Claude Code); Phantom no trae un runtime de agente al main de Electron ni al renderer. Es la recomendación de partida («una sesión más del host») con una precisión: el host ya la tiene y no ocupa sitio en el lienzo.
2. **Memoria.** El agente usa las herramientas MCP de Phantom que ya existen (`context`, `memory_query`, `memory_add`, `memory_edit`, `memory_retire`). La app no escribe memoria ni guarda conversaciones: el hilo es del host y lo que debe durar es de Knowledge.
3. **Órdenes de mesa.** Un catálogo cerrado (`shared/mesa-orders.ts`): `view.fit`, `view.flyTo`, `session.open`, `session.new`, `task.open`, `review.open` sin preguntar; `space.go`, `project.switch`, `session.send`, `session.stop`, `session.close` con el sí de Carlos en la isla. El agente las escribe en un bloque ```phantom-mesa``` al final de su respuesta; el renderer las valida una a una y las ejecuta contra un puerto que implementa la mesa (`MesaOrderPort`). Lo que escribe el agente es dato no confiable: lo que no encaja se rechaza y se dice.
4. **Estado de la mesa.** Cada pedido lleva un bloque `<mesa-estado>` con lo que la mesa ya enseña (sesiones, tareas, proyectos, lo que espera a Carlos), para que el agente use ids reales.
5. **Avisos de todos los proyectos.** El main lee del host proyectos, terminales, conversaciones y feed, y deriva un aviso por sesión o terminal y uno por proyecto para las tareas del feed. Interrumpen los permisos, las preguntas y los bloqueos; esperan sin interrumpir las revisiones y el feed (niveles del ADR 0008). Cada aviso dice de qué proyecto es.
6. **Compactación.** Cuando el motor reporta que el hilo pasó del 80 % de su ventana y termina un turno (o antes del siguiente pedido), la app envía un turno que pide guardar en memoria lo que no deba perderse y entregar un resumen entre marcas; con el resumen en la mano hace `chat.clear` y arranca el hilo nuevo con el preámbulo y ese resumen. Si no hay resumen, no se borra nada. Sin dato de ventana del motor no se compacta.

## Por qué no las otras opciones

- **Agente dentro de la app (SDK en el main o el renderer):** contradice «el runtime no vive en el main» y «el motor ejecuta, Phantom controla»; duplicaría permisos, cola y persistencia que el host ya tiene.
- **La sesión global del host:** es la única que mira todos los proyectos, pero no tiene memoria ni herramientas y su catálogo es otro. Usarla exige cambiar el host.
- **Una sesión corriente del lienzo:** funcionaría igual, pero ocuparía un nodo, se podría cerrar por accidente y habría que marcarla aparte.
- **Herramientas MCP de mesa en lugar del bloque de texto:** es la forma correcta a largo plazo (llamadas tipadas, resultado de vuelta al agente), pero necesita que el host inyecte un servidor MCP en esa conversación o que el harness aprenda de la interfaz. Hoy ninguna de las dos cosas es posible sin tocar el host o mezclar capas.

## Consecuencias

- El coordinador es **por proyecto**: al cambiar de proyecto cambia de hilo. Los avisos sí son de todos los proyectos, y el agente los recibe en `<mesa-estado>`.
- Las reglas del agente viajan dentro del primer mensaje del hilo (el RPC del host solo admite texto), entre marcas que la interfaz no enseña.
- El agente no recibe el resultado de sus órdenes en el mismo turno: lo ve en el estado de la mesa del siguiente pedido.
- Entre `chat.clear` y el primer mensaje del hilo nuevo hay una ventana: si la app muere ahí, se pierde el resumen (no lo guardado en memoria).
- Una compactación gasta dos turnos (resumen y arranque).

## Decisiones abiertas (para Carlos)

1. **¿Un coordinador por proyecto o uno global?** Recomendación: por proyecto ahora (funciona con el host tal cual y tiene memoria); global cuando el host se traiga a este repo, dándole a su sesión global el MCP de Phantom y las órdenes de mesa.
2. **¿Bloque de texto o herramientas MCP para las órdenes?** Recomendación: aceptar el bloque como transporte provisional y pasar a herramientas MCP cuando el host pueda inyectarlas; el catálogo y el puerto no cambian.
3. **Umbral de compactación.** Recomendación: 80 % (`COMPACT_AT`), por debajo de la compactación automática del motor.
4. **El feed del host en los avisos.** Hoy trae tareas antiguas de la app anterior; se muestran agrupadas por proyecto y sin interrumpir. Recomendación: mantenerlas así y limpiar el feed, en vez de ocultarlas por antigüedad.
5. **`project.switch` y `space.go` con tu sí.** Recomendación: mantenerlo; cambiarte de sitio sin avisar desorienta (ADR 0008: «no cambia de página por su cuenta»).
