---
sources: [apps/desktop/src/main/harness.ts, apps/desktop/src/main/index.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/harness.ts, packages/harness/src/toolkit-http.mjs]
---
# Conexión de la app con el harness

## Qué es

La app de escritorio (Electron) no carga el harness: le habla por HTTP al servidor MCP compartido de la instancia (`phantom mcp --http`), que corre como servicio de systemd de usuario con el Node del sistema. Hoy la conexión es de solo lectura: las tareas del lienzo y su actividad en vivo.

## Diagrama

```mermaid
flowchart LR
  subgraph App[Electron]
    R[renderer<br/>data/harness.ts] -- "IPC harness:snapshot (invoke)" --> M
    M[main<br/>main/harness.ts] -- "IPC harness:status / harness:task" --> R
    P[preload<br/>phantom.harness] --- R
  end
  M -- "lee mcp-http.json + mcp-http.token" --> F[(~/.local/state/phantom)]
  M -- "HTTP POST /mcp, Bearer<br/>tools/call tasks · events/poll" --> S[phantom mcp --http<br/>127.0.0.1:47817]
  S -- "SQLite" --> DB[(store.sqlite)]
  A[agentes / CLI phantom] -- "SQLite" --> DB
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Servidor MCP HTTP | `packages/harness/src/toolkit-http.mjs` | Solo loopback, token Bearer, rechaza Host/Origin ajenos. Sirve `/mcp` (herramientas y `events/*`) y `/hooks/memory`. Escribe `mcp-http.json` (url, puerto, pid) al arrancar. |
| Cliente del main | `apps/desktop/src/main/harness.ts` | Sesión MCP mínima (`initialize` con protocolo `2026-07-28`, respuestas JSON o SSE). Bucle de conexión: carga, sigue la actividad, reintenta. |
| Reparto en el main | `apps/desktop/src/main/index.ts` | Una conexión por app. Guarda el último estado y los documentos de tarea; los envía a las ventanas propias. `harness:snapshot` solo responde al frame principal de una ventana propia. |
| Puente | `apps/desktop/src/preload/index.ts` | `phantom.harness.snapshot()`, `onStatus`, `onTask`. El token no cruza. |
| Traducción | `apps/desktop/src/renderer/data/harness.ts` | `toCanvasTask(documento)` → `CanvasTask` con los nombres del harness. `createHarnessSource` mezcla tareas reales con la demo para lo que el harness no tiene. |

## Flujos

**Arranque**

1. `app.whenReady` llama a `connectHarness` antes de crear la ventana; el estado empieza en `connecting`.
2. El main resuelve el directorio de estado igual que la CLI: `PHANTOM_HOME`, luego `$XDG_STATE_HOME/phantom`, luego `~/.local/state/phantom`. Lee `mcp-http.json` (url) y `mcp-http.token`.
3. El repo que se muestra es `PHANTOM_WORKSPACE` o la raíz git del directorio de arranque (`git rev-parse --show-toplevel`).
4. `initialize` → `notifications/initialized`.
5. Pide primero un cursor con `events/poll` y `cursor: null` (empieza «ahora»), para no perder lo que pase durante la carga.
6. `tasks list` (100 más recientes del proyecto) y, por cada una, `tasks show detail:full`. Cada documento sale por `harness:task`.
7. Estado `connected` con la versión del servidor.

**En vivo**

1. `events/poll` con el cursor guardado (`maxEvents` 200).
2. Por cada `taskId` distinto en los eventos, vuelve a pedir `show detail:full` y lo envía.
3. Espera `nextPollMs` (mínimo 500 ms) si no hay más; si `hasMore`, sigue enseguida.

**Fallo**

1. Cualquier error (sin archivo de descubrimiento, conexión rechazada, sesión caducada) → estado `off` con un mensaje. Si el servidor no está: «inicia el servicio con `phantom mcp-service install`».
2. Cierra la sesión y reintenta desde el arranque cada 5 s.

**Renderer**

1. `createMesaSource` usa la fuente con harness si existe `window.phantom.harness`; fuera de Electron (Storybook) todo es demo.
2. Al conectar pide la foto (`snapshot`) y se suscribe; mantiene un mapa id → `CanvasTask` y entrega la lista completa a la mesa (`MesaSink.tasks`).
3. El pie de Phantom muestra `Harness <versión>`, `Harness apagado` o `Conectando con el harness…`.

## Límites y trampas

- **No meter el harness en el main.** Bajo Electron `process.execPath` es el binario de Electron, el main compila a CommonJS y el harness es síncrono (un `board` con 10 000 corridas tarda ~176 ms). Por eso va por HTTP.
- **Solo las 100 tareas más recientes** en la carga inicial; las demás llegan si cambian.
- **Una tarea `running` puede estar huérfana.** Si su controlador murió, el registro no cambia hasta `phantom recover`; el servidor lo informa en `controller` (`gone`, `reused`) y la traducción pone ese aviso como `reason`.
- **`maxTokens` 0** cuando el contrato no fija tope: el nodo muestra `0 / 0` sin barra.
- **Sesiones, revisión, Phantom y ajustes siguen en la demo.** El harness no los conoce (ver [mesa-datos.md](mesa-datos.md)).
- **Sin acciones.** `cancel`, `amend` y `recover` aún no tienen camino desde la app.

## Cómo verificarlo

- Servicio: `systemctl --user status phantom-mcp-9e9c9168` y `phantom --version`.
- App: `npm run app` desde la raíz; el pie de Phantom debe decir `Harness <versión>` y el lienzo mostrar las tareas del repo.
- Sin ventana: compilar `apps/desktop/src/main/harness.ts` con esbuild y llamar a `connectHarness` con un listener que imprima; con `PHANTOM_HOME` apuntando a una instancia de prueba (`phantom --data <dir> mcp --http --port <p>`) y un `phantom --data <dir> create contrato.json`, la tarea debe llegar en vivo.
