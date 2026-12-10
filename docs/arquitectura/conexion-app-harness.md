---
sources: [apps/desktop/src/main/harness.ts, apps/desktop/src/main/mcp-session.ts, apps/desktop/src/main/index.ts, apps/desktop/src/shared/harness.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/harness.ts, packages/harness/src/task-protocol.mjs, packages/harness/src/task-vocabulary.mjs, packages/harness/src/toolkit-http.mjs]
---
<!-- 2026-12-10: el hook Stop de toolkit-http acepta `transcript` en línea (plugin de OpenCode) además de `transcript_path`; la conexión de la app no cambió. -->
# Conexión de la app con el harness

<!-- 2026-12-07: `main/index.ts` y `preload/index.ts` ganaron los comentarios del lienzo, «Pegar aquí» y los controles de espacios (lienzo-seleccion-comentarios.md); lo que este documento explica no cambió. -->
<!-- 2026-12-07 (rendimiento): `main/index.ts` y `preload/index.ts` cambiaron el canal de la foto del host (`workspace:update` → `workspace:delta`, `workspace.onDelta`); la réplica de tareas del harness y su `onUpdate` no cambiaron. Detalle y mediciones en sesiones-host.md. -->

<!-- 2026-12-07: `main/index.ts` y `preload/index.ts` ganaron los canales del coordinador (coordinador.md), de las acciones de tarea (acciones-tarea.md) y del contexto (contexto.md); la réplica de tareas no cambió. -->

## Qué es

Electron lee tareas por MCP HTTP del servidor compartido, con el Node del sistema. No abre sus bases ni carga el runtime del harness. El main valida con el contrato puro `phantom-harness/task-protocol`; el renderer solo importa `task-vocabulary`, sin cargar Zod. La conexión sigue siendo de solo lectura: las acciones sobre una tarea van por el host ([acciones-tarea.md](acciones-tarea.md)). La hoja de Contexto usa el mismo transporte con sesiones propias ([contexto.md](contexto.md)).

## Diagrama

```mermaid
flowchart LR
  S[Servidor MCP HTTP] -- "JSON-RPC · tareas y cursor" --> C[McpSession]
  C --> H[connectHarness]
  H -- "foto reconciliada / lotes" --> M[réplica del main]
  M -- "IPC harness:update · revisión" --> P[preload]
  M -- "IPC harness:snapshot" --> P
  P --> R[réplica del renderer]
  R -- "CanvasTask" --> Mesa
  T[task-protocol.mjs] -. "esquema de lectura v1" .-> S
  T -. "validación" .-> H
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Servidor | `packages/harness/src/toolkit-http.mjs` | Loopback, Bearer, sesiones MCP y eventos durables; escribe descubrimiento. |
| Contrato puro | `packages/harness/src/task-protocol.mjs` | Vocabulario y esquema de `show detail:full` con `readVersion: 1`; tipos de consumidores inferidos. |
| Transporte | `apps/desktop/src/main/mcp-session.ts` | JSON-RPC, sesión HTTP, JSON/SSE, timeout y cancelación. Rechaza endpoints externos y redirecciones. |
| Sincronización | `apps/desktop/src/main/harness.ts` | Descubre servicio y repo; pagina todas las tareas, relee hasta seis en paralelo, aplica replay y reconecta. |
| Réplica del main | `apps/desktop/src/shared/harness.ts` y `main/index.ts` | Colección, estado y revisión monotónica por lote. La foto sustituye; el delta actualiza. |
| Puente | `apps/desktop/src/preload/index.ts` | `snapshot()` y `onUpdate()`; el token no cruza. Solo ventanas propias reciben datos. El mismo puente lleva `voice`, que no toca al harness ([voz.md](voz.md)). |
| Réplica de vista | `apps/desktop/src/renderer/data/harness.ts` | Ordena foto y eventos de IPC por revisión y traduce documentos ya validados. |
| Hojas del host | `main/index.ts`, `preload/index.ts` | Los canales `env:*` y `repo:*` (Entorno e Historial) comparten IPC y puente, pero hablan con el host por socket, no con el harness: ver [hojas-entorno-historial.md](hojas-entorno-historial.md). |

## Flujos

**Arranque y reconexión**

1. El proyecto seleccionado en el host inicia la conexión. Resuelve `PHANTOM_HOME` o XDG y lee `mcp-http.json` y el token. El repo es la carpeta seleccionada; el arranque usa `PHANTOM_WORKSPACE` o la raíz Git del cwd.
2. Inicializa MCP `2026-07-28` y toma un cursor antes de cargar nada.
3. Pagina `tasks list`, 100 por página, sin el antiguo tope de 100 tareas totales. Lee cada documento completo con concurrencia máxima de seis.
4. Reproduce los eventos desde aquel cursor y relee sus tareas. El cursor solo avanza después de leer y validar el lote.
5. Publica una sola foto reconciliada y `connected`. El main reemplaza su colección, retirando documentos ausentes.
6. Sigue el feed y publica lotes. Cada 15 segundos relee las tareas activas: la muerte de un controlador no escribe eventos.
7. Un error informa `off`, cancela el intento y reintenta a los cinco segundos con una carga completa nueva. Un feed truncado obliga a recargar.

**Entrega al renderer**

1. Se suscribe antes de pedir la foto y guarda temporalmente los lotes en vuelo.
2. Aplica la foto y después los lotes posteriores, publicando una sola vista inicial.
3. Ignora revisiones repetidas o anteriores; detecta huecos de revisión y versiones IPC incompatibles. Una foto `replace` retira tareas que ya no están.
4. El desmontaje impide publicar la foto pendiente y quita suscripciones. Los rechazos del puente se informan como desconexión.

**Salida**

1. `stop()` cancela la espera y los HTTP en curso, incluida la lectura del cuerpo.
2. Cada petición tiene un límite de 15 segundos. El cierre de la sesión tiene un límite separado de un segundo.
3. Se espera el fin del bucle sin publicar después de la cancelación.

## Límites y trampas

- `main/index.ts` y el preload también enganchan el shell de escritorio (`startShell`, `phantom.shell`); no cambia nada de la conexión con el harness (`docs/arquitectura/escritorio.md`).
- El servicio instalado debe publicar `readVersion: 1`; una forma incompatible se rechaza, no se traduce a un estado inventado. Cambiar el código del checkout no actualiza por sí solo el servicio global.
- El protocolo de lectura es aditivo; no cambia documentos guardados ni el esquema SQLite. Los campos extra de `full` se conservan.
- `tokensSpent: null` es consumo desconocido. Ausencia de `maxTokens` es sin tope declarado. Ninguno se convierte en cero ni produce una barra ficticia.
- Un controlador perdido no cambia el estado durable de la tarea: se conserva `running` hasta `recover`. Se muestra el aviso y la atención del lienzo.
- La reconexión requiere leer toda la colección del proyecto. El backend todavía pagina `list()` en memoria; este cambio no acredita latencias constantes con historiales grandes.
- Los chats ya vienen del host y la ficha puede ejecutar, cancelar, recuperar, verificar, detener y ampliar tareas, y leer su parche real. Los ajustes van por su propio puente ([ajustes.md](ajustes.md)). PTY todavía no está conectado. Ver [sesiones-host.md](sesiones-host.md).

## Cómo verificarlo

- `npm run test:desktop`: transporte, más de 100 tareas, replay, reemplazo, carreras, cancelación y recorrido con un servidor HTTP real en puerto libre.
- `npm run verify`: incorpora esas pruebas además de tipos, tokens y lint.
- `npm run build -w phantom-desktop`: construye main, preload y renderer.
