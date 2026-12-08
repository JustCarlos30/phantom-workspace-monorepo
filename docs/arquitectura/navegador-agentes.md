---
sources: [apps/desktop/src/shared/agent-browser.ts, apps/desktop/src/main/agent-browser-protocol.ts, apps/desktop/src/main/agent-browser.ts, apps/desktop/src/main/agent-browser-pages.ts, apps/desktop/src/preload/agent-browser.ts, apps/desktop/src/renderer/mesa/agent-browser, apps/desktop/src/main/canvas-objects.ts, apps/desktop/src/shared/canvas-objects.ts, apps/desktop/src/renderer/mesa/objects/ObjectView.tsx, apps/desktop/src/main/index.ts, apps/desktop/test/agent-browser.test.mjs, apps/desktop/e2e/agent-browser.spec.mjs]
---
# Navegador de agentes

## Qué es

Las páginas que una sesión del host (terminal o conversación) abre con `node "$PHANTOM_BROWSER_CLI" open <url>`, o con un `xdg-open` dentro de la sesión. Aparecen en el lienzo como nodos navegador con su dueña, y el agente las lee, las maneja y las captura. La app habla el protocolo que ya tenía el host con la app anterior; el host no cambia. Decisiones: ADR 0021 (propuesta).

**Está apagado por defecto.** Se enciende con `PHANTOM_DESKTOP_AGENT_BROWSER=on`.

## Diagrama

```mermaid
flowchart LR
  Agent["agente en una sesión<br/>(PTY o turno)"] -- "node $PHANTOM_BROWSER_CLI …<br/>o xdg-open (shim)" --> Cli["CLI del host"]
  Cli -- "lee" --> Desc[("&lt;datos&gt;/agent-browser.json")]
  Cli -- "una línea JSON por conexión<br/>(token, sesión, proyecto)" --> Sock["socket local 0600"]
  Sock --> Bridge["main/agent-browser.ts<br/>AgentBrowserBridge"]
  Bridge -- "lee" --> Cred[("browser-terminals/&lt;sesión&gt;.json")]
  Bridge -- "terminal.list, chat.browser.active,<br/>state.get, node.create, node.update" --> Host[(host)]
  Bridge -- "open, read, click, fill,<br/>screenshot, console" --> Pages["main/agent-browser-pages.ts<br/>AgentPages"]
  Pages -- "IPC agent-browser:update<br/>(vistas despiertas)" --> Layer["AgentPagesLayer<br/>(capa fija de la mesa)"]
  Layer -- "&lt;webview&gt; partición de agentes" --> Web((página))
  Layer -- "IPC agent-browser:attached<br/>(id del webContents)" --> Pages
  Pages -- "executeJavaScript, capturePage,<br/>console-message" --> Web
  Host -- "state.changed → objects" --> Node["nodo navegador<br/>(BrowserView + AgentAnchor)"]
  Node -. "coloca la página sobre su hueco" .-> Layer
  Bridge -- "PNG" --> Shots[("browser-artifacts/&lt;proyecto&gt;/")]
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Constantes y tope | `shared/agent-browser.ts` | Partición, tamaño fijo de página (1280×800), tope de vistas vivas (4), tope por sesión (8), la foto que cruza el IPC y `wakeView` (quién se duerme). Puro. |
| Protocolo | `main/agent-browser-protocol.ts` | Sin Electron: `parseRequest`, `authorize` (credencial de la sesión), `Registration` (descriptor y convivencia), `serveRpc`, `waitForHttp`, `saveCapture` y `pageScript` (la única función que corre en la página). |
| Puente | `main/agent-browser.ts` | `AgentBrowserBridge`: autentica cada petición, busca o crea el nodo `browser` del host y reparte la orden. Recibe el host y las páginas por interfaz (`AgentHost`, `AgentPagesPort`). |
| Páginas | `main/agent-browser-pages.ts` | `AgentPages`: qué vistas están despiertas, enlace con el `webContents` de cada `<webview>`, consola, y las operaciones de Electron. `registerAgentBrowser`: canales `agent-browser:*` y lo que engancha `main/index.ts`. |
| Puente del preload | `preload/agent-browser.ts` | `phantom.agentBrowser`: `snapshot`, `onUpdate`, `attached`, `wake`, `sleep`. |
| Capa y ancla | `renderer/mesa/agent-browser/AgentPages.tsx`, `store.ts` | `AgentPagesLayer` monta un `<webview>` por vista despierta; `AgentAnchor` (en el hueco del nodo) lo coloca y lo enseña; `useAgentView` y `agentViewOf` dan al nodo su estado. |
| Nodo | `renderer/mesa/objects/ObjectView.tsx`, `main/canvas-objects.ts` | El documento `browser` lleva `owner` y `agent {session, key}`; `BrowserView` pinta «Vista de la sesión», el chip de su dueña y la `OwnerLine`. |

Enganches en archivos compartidos: `main/index.ts` (registrar, admitir la partición en `will-attach-webview`, avisar del proyecto, cerrar), `preload/index.ts` (una línea), `Mesa.tsx` (montar la capa) y `useCanvasObjects.tsx` (`agentView`, `goOwner` para navegadores).

## Flujos

1. **Registro.** Con el interruptor puesto, al abrirse el primer proyecto el puente crea el socket y escribe `<datos del host>/agent-browser.json` (temporal + `rename`). Si ya había un descriptor (la app anterior), lo guarda. Vigila ese archivo: si otra app lo sustituye, cede; si desaparece, se vuelve a registrar. Al salir devuelve el guardado o borra el suyo.
2. **Autenticación, en cada petición.** Se lee la credencial de la sesión, se compara el token en tiempo constante y el proyecto; se pregunta al host si el PTY sigue `running` (o hay un turno en marcha); y el proyecto debe ser el abierto en la app. Se repite después de esperar al servidor y antes de tocar una página.
3. **`open` / `preview`.** Espera a que la URL conteste 2xx o 3xx (hasta `--timeout-ms`, 15 s por defecto). Busca el nodo de esa sesión y clave, o lo crea junto a su dueña (`node.create` con `url`, `agentTerminal`, `agentKey`, `owner` y el espacio de la dueña). `AgentPages.open` despierta la vista y publica la foto; la capa monta el `<webview>`, que al estar listo avisa con el id de su `webContents`; el main comprueba que es un `<webview>` de esa ventana en la partición de agentes, y navega si la dirección no es la pedida. El nodo toma el título de la página.
4. **`read`, `click`, `fill`.** `executeJavaScript` de la función fija, con selector y valor como JSON. `read` devuelve URL, título, hasta 32 768 caracteres de texto y 100 controles (las contraseñas, `[redacted]`).
5. **`screenshot`.** `capturePage` de la página a su tamaño fijo; el PNG se guarda en `<datos del host>/browser-artifacts/<proyecto>/<uuid>.png` y se devuelve la ruta.
6. **`console`.** Los últimos 100 mensajes desde que la página se enlazó.
7. **Ver la vista.** Con el nodo cerca, `AgentAnchor` sigue su hueco cuadro a cuadro y coloca la página encima, escalada para caber entera. La barra del nodo (atrás, adelante, recargar, dirección) maneja esa misma página. Lejos o fuera de vista, la página queda aparcada: invisible y sin puntero, pero viva.
8. **Dormir y despertar.** Con una quinta vista despierta, la que lleva más sin usarse se duerme: su página se desmonta y el nodo dice «Dormida». Para el agente, `status` da `available: false` y las demás órdenes fallan con «Panel browser no disponible (vista dormida): ejecuta preview». La despiertan `open`/`preview` o «Despertar» en el nodo. «Cerrar» la oculta y la duerme. Cambiar de proyecto duerme todas.

## Encenderlo

```sh
PHANTOM_DESKTOP_AGENT_BROWSER=on npm run app            # desarrollo
PHANTOM_DESKTOP_AGENT_BROWSER=on apps/desktop/packaging/launch.sh ~/proyecto
```

- No hace falta relanzar las sesiones: su `PHANTOM_BROWSER_ENDPOINT` ya apunta al descriptor.
- Con la app anterior abierta, la nueva pasa a ser el navegador mientras viva; al cerrarla, vuelve a serlo la anterior. Si la anterior arranca después, se lo queda ella.
- Para comprobar quién contesta, desde una terminal de Phantom: `node "$PHANTOM_BROWSER_CLI" context` (la app nueva responde con `"app": "phantom-desktop"`).
- Apagarlo: lanzar la app sin la variable.

## Límites y trampas

- **Un solo navegador a la vez.** El descriptor del host es único. No hay reparto por proyecto entre las dos apps.
- **Proyecto abierto.** Una sesión de otro proyecto recibe «El navegador requiere que el proyecto de la sesión esté abierto en la app».
- **La página enseñada es una capa sobre el lienzo:** tapa a los nodos que tenga encima, y la rueda sobre ella es de la página (para alejar el lienzo, el puntero fuera).
- **Ventanas nuevas.** El `<webview>` lleva `allowpopups` para que `window.open` y `target=_blank` lleguen al main, que carga la dirección en la misma vista (`adopt` en `web-contents-created`, antes de la primera carga). Sin el atributo, Chromium los descarta sin avisar. Nunca se crea otra ventana ni se llama al navegador del sistema.
- **Tamaño fijo.** La página mide 1280×800 y se escala al hueco: en un nodo pequeño el texto se ve pequeño. No hay vista móvil ni cambio de tamaño.
- **Sin foto cuando duerme.** El nodo dormido no enseña la última captura.
- **«Comparar vistas»** aparece en el nodo (es del patrón) y no está conectado: lo dice con un aviso.
- **Partición aparte:** un inicio de sesión hecho en un navegador de personas no vale en una vista de agente.
- **Si el host no borra la credencial** (caída), la sesión deja de valer igualmente: se exige que su PTY o su turno sigan vivos.
- **Vistas de la app anterior.** Con el interruptor apagado, un nodo con `agentTerminal` se pinta como un navegador de personas (con el chip de su dueña si la tiene).
- **Sin verificar:** con la ventana oculta en la bandeja (la captura puede salir vacía; el error lo dice); conversaciones reales de Claude, Codex u OpenCode (la E2E usa una terminal; la rama `chat.browser.active` solo tiene prueba de unidad); los shims `xdg-open` de extremo a extremo; convivencia con la app anterior real (solo con un descriptor de prueba); macOS.

## Cómo verificarlo

```sh
node --test apps/desktop/test/agent-browser.test.mjs
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm exec -w phantom-desktop -- playwright test agent-browser.spec.mjs
```

La prueba de unidad habla el protocolo por el socket con un cliente, un host y unas páginas de mentira: validación, autenticación, topes, capturas y convivencia del descriptor. La E2E (tras `npm run build -w phantom-desktop`) crea una terminal real en el host aislado y ejecuta la CLI real del host con las variables de esa terminal: abre una página local, comprueba las preferencias del `<webview>`, lee, rellena, pulsa, lee la consola, captura (cerca y lejos), comprueba que una ventana nueva se queda en la vista, prueba el tope de vistas y el rechazo de `file:` y de un token falso; después relanza la app sin el interruptor y comprueba que no se registra.
