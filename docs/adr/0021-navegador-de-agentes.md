# ADR 0021: El navegador de los agentes pasa a la app nueva con el protocolo del host, detrás de un interruptor

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos. Implementada en la rama `feat/navegador-agentes`, apagada por defecto.
- **Relacionados:** ADR 0009 (opción A: la app habla con el host actual), ADR 0010 (dueños de procesos, un MCP para todos, vistas que se duermen), ADR 0012 (gobernanza en una capa)

## Contexto

En `phantom-workspace` un agente abre y maneja páginas dentro de la app. Es la única pieza de los agentes atada al Electron anterior: mientras la app nueva no la tenga, la anterior no se puede retirar. La app nueva ya tiene un nodo navegador para personas (`docs/arquitectura/objetos-lienzo.md`).

### El protocolo que existe (leído en `phantom-workspace` 9a1dab9)

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Credencial | `host/agent-browser.mjs` (`provisionBrowserTerminal`), llamado por `host/terminals.mjs` y `host/chats.mjs` | Al lanzar un PTY, o un turno de conversación, el host escribe `<datos>/browser-terminals/<sesión>.json` (`{token, workspaceId, nodeId}`, 0600) y la borra cuando termina. |
| Variables | las mismas | La sesión recibe `PHANTOM_BROWSER_CLI`, `PHANTOM_BROWSER_ENDPOINT` (`<datos>/agent-browser.json`), `PHANTOM_BROWSER_TOKEN`, `PHANTOM_BROWSER_SESSION`, `PHANTOM_BROWSER_WORKSPACE`, y además `BROWSER` y un `PATH` que empieza por `scripts/browser-shims`. |
| Shims | `scripts/browser-shims/*` | `xdg-open`, `gio open`, `sensible-browser`… con una sola URL http(s) llaman a `$PHANTOM_BROWSER_CLI open`; lo demás va al comando real. `PHANTOM_BROWSER_EXTERNAL=1` los salta. |
| CLI | `scripts/workspace-browser.mjs` | `context`, `status`, `preview`/`open <url>`, `read`, `click`, `fill`, `screenshot`, `console`; opciones `--key`, `--selector`, `--value`, `--timeout-ms`. JSON por stdout. Los agentes la usan directa o por la herramienta `phantom` del MCP del host. |
| Transporte | `createBrowserClient` | Lee el descriptor (`{socketPath, instanceId, version: 1}`), abre el socket Unix y envía **una** línea JSON (`{command, payload, token, sessionId, workspaceId}`); recibe `{result}` o `{error}`. |
| Servidor | `desktop/agent-browser.mjs` | Vive en el main del Electron anterior: socket en un directorio temporal 0700, descriptor publicado con `rename` después de escuchar, y borrado al cerrar solo si sigue siendo el suyo. |
| Páginas | `desktop/browser-manager.mjs` | Un `WebContentsView` por nodo `browser` (`data: {url, agentTerminal, agentKey}`), como mucho 8 vivos. |

Garantías que tenía, y que se conservan:

- Cada petición se vuelve a autenticar: token comparado en tiempo constante, proyecto de la credencial, y sesión **viva** (PTY `running` o turno de conversación en marcha) preguntada al host.
- Solo http(s), sin credenciales en la URL. No existe un comando que evalúe código ni uno que elija rutas: `read`, `click` y `fill` ejecutan una función fija con el selector y el valor como JSON; las contraseñas se leen como `[redacted]`.
- Partición propia, sin Node, con sandbox y aislamiento; permisos, dispositivos, compartir pantalla y descargas denegados; las ventanas nuevas se cargan en la misma vista y nunca salen al sistema.
- Topes: una petición por conexión, 64 KiB por petición, 16 conexiones, una operación a la vez por sesión, 8 vistas por sesión, 100 mensajes de consola, capturas de 8 MiB (16 o 64 MiB por proyecto) en una carpeta privada cuya ruta no elige quien llama.

### Lo que condiciona el diseño

- **El host da un único descriptor a todas las sesiones.** Su ruta está fija en el host: solo una app puede ser «el navegador» a la vez, y gana la última que lo escribe. La app anterior solo lo escribe al arrancar; al cerrar lo borra si es el suyo.
- **El lienzo desmonta los nodos lejanos** (culling). Una página que viva dentro de su nodo muere cuando Carlos mira a otro lado, que es justo cuando el agente la usa.
- El host es de solo lectura en este trabajo, y el main no carga su implementación ni lanza daemons (ADR 0009, 0010).

## Decisión propuesta

1. **Se habla el protocolo que ya existe, sin tocar el host.** La app nueva implementa el lado servidor de ese socket. Las credenciales, las variables, la CLI y los shims siguen siendo del host: una sesión no distingue qué app le contesta. No hay un MCP por sesión ni una herramienta nueva (ADR 0010 §3, ADR 0012).
2. **El servidor vive en el main, dentro del proceso.** Es un `net.Server` en un directorio temporal 0700; no hay daemon ni proceso aparte, y muere con la app. Del host solo se leen archivos privados (descriptor y credencial) y se le pregunta por RPC lo mismo que preguntaba la app anterior (`terminal.list`, `chat.browser.active`, `state.get`, `node.create`, `node.update`).
3. **Registro y convivencia.** Registrarse es escribir el descriptor. Para no romper la app anterior:
   - al registrarse, la app nueva guarda el descriptor que hubiera;
   - si otra app lo escribe después, cede y no pelea; si el descriptor desaparece (la otra cerró), se vuelve a registrar;
   - al salir, si el descriptor sigue siendo suyo, devuelve el que guardó, o lo borra si no había.
   Con las dos apps abiertas, el navegador es la última que arrancó; al cerrarla, vuelve a serlo la otra.
4. **Interruptor apagado por defecto: `PHANTOM_DESKTOP_AGENT_BROWSER=on`.** Sin él la app no abre socket, no toca el descriptor y no monta vistas de agente. Motivo: activarlo escribe en la carpeta de datos del host real y, con la app anterior abierta, le quita el navegador hasta que la nueva se cierre.
5. **La página de un agente es un `<webview>` en una capa fija de la mesa, no dentro de su nodo.** Así sobrevive al culling y a cualquier zoom. Tiene tamaño fijo (1280×800): lo que el agente lee y captura no depende de dónde mire Carlos. El nodo navegador lleva un ancla que, cuando está cerca, coloca esa misma página sobre su hueco, escalada; Carlos ve y toca la página que maneja el agente.
6. **Partición propia, `persist:phantom-agentes`,** distinta de la del navegador de las personas (`persist:phantom-lienzo`): un agente no hereda las sesiones web que Carlos tenga abiertas en sus pestañas. Mismo endurecimiento que el `<webview>` de personas, más permisos de dispositivo y compartir pantalla denegados, y ventanas nuevas dentro de la misma vista.
7. **La vista es un nodo `browser` del host con dueña.** `data: {url, agentTerminal, agentKey, owner}`: `agentTerminal` y `agentKey` son los de la app anterior (la reconoce como vista suya); `owner` es el nodo de la sesión, como en notas e imágenes, y es lo que pinta el chip «de <sesión>» y la `OwnerLine`. Nace a la derecha de su dueña, sin pisar otros nodos. La app nueva **no** roba la cámara ni el foco al abrir.
8. **Tope de vistas vivas: 4** (`LIVE_VIEW_CAP` del sistema de diseño). Lo decide el main. Al superarlo se duerme la que lleva más sin usarse: su página se desmonta y el nodo queda «Dormida». La despierta el agente con `open`/`preview`, o Carlos con «Despertar». Al cambiar de proyecto se duermen todas.
9. **El proyecto de la sesión debe ser el abierto en la app** (la app anterior exigía el «proyecto activo»): las vistas solo existen en el lienzo de su proyecto.

## Consecuencias

- La app anterior deja de ser necesaria para que un agente use el navegador, en cuanto se encienda el interruptor.
- Las sesiones ya lanzadas sirven sin reiniciarlas: su variable apunta al mismo descriptor.
- La app nueva depende de dos archivos del host (`agent-browser.json` y `browser-terminals/<sesión>.json`) y de `browser-artifacts/` para las capturas. Es el mismo contrato que usaba la app anterior; cuando el host se traiga a este repo conviene cambiarlo por un RPC (`browser.register`, `browser.authorize`) y varios navegadores registrados a la vez.
- Una vista de agente consume un proceso de página mientras está despierta, aunque nadie la mire; el tope lo acota a 4.
- La página enseñada va por encima de los demás nodos del lienzo (es una capa), y la rueda sobre ella es de la página.
- Si la app nueva muere sin cerrar bien, el descriptor queda apuntando a un socket muerto: el agente recibe un error de conexión, igual que hoy con la app anterior. Se corrige al arrancar cualquiera de las dos.

## Alternativas

- **`WebContentsView` del main, como la app anterior.** Una vista nativa no se puede escalar ni recortar con el lienzo: obliga a enseñar una sola a la vez, encima de todo. Se descartó por el lienzo con zoom.
- **El `<webview>` dentro del nodo, como el navegador de personas.** Lo más simple, pero la página muere con el culling y no se puede capturar fuera de la vista.
- **Página oculta en el main y solo una foto en el nodo.** Robusto, pero Carlos no podría tocar la página (por ejemplo, iniciar sesión para el agente).
- **Otro descriptor u otra variable para la app nueva.** Permitiría convivir sin turnos, pero exige cambiar el host y relanzar sesiones.
- **Una herramienta MCP del harness.** El harness no conoce las sesiones libres del host ni sus credenciales; duplicaría la autenticación y dejaría fuera los shims.
- **CDP o Playwright contra el navegador del sistema.** Sale de la app, pierde el dueño en el lienzo y usa el perfil real de Carlos.

## Decisiones para Carlos

1. **Encender el interruptor.** Recomendación: probarlo unos días con `PHANTOM_DESKTOP_AGENT_BROWSER=on` y la app anterior cerrada; después, encendido por defecto y retirar la variable.
2. **Partición aparte para agentes** (punto 6). Recomendación: sí. El coste es que un inicio de sesión hecho en una pestaña de Carlos no vale en la vista del agente: hay que hacerlo en la propia vista.
3. **No traer la ventana al frente ni mover la cámara al abrir** (punto 7). Recomendación: sí; el chip y la barra ya enseñan la vista nueva.

Detalle: `docs/arquitectura/navegador-agentes.md`.
