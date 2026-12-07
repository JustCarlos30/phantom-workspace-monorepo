# ADR 0012: Gobernanza en una sola capa, sin un proceso por llamada

- **Fecha:** 2026-12-05
- **Estado:** Aceptada (Carlos, 2026-12-07).
  - **Hecho en el harness:** §1, política de permisos única, y §6, huecos del harness (`720a517`, `packages/harness/src/permission-policy.mjs`). Los hooks `http` de Claude Code ya hablan con el servidor MCP compartido para la memoria y la compuerta de cierre (`/hooks/memory`, harness 0.8–0.9), sin lanzar procesos.
  - **Pendiente:** §2 a §5 en el host (hooks `http` de observación y `PermissionRequest`, «Te necesita» por evento, aprobación desde la app, ingesta barata).

## Qué es la gobernanza aquí

Todo lo que **observa, decide, aprueba o audita** lo que hacen los agentes (claude, codex, opencode):

| Función | Pregunta | Hoy lo hace |
| --- | --- | --- |
| Observar | ¿Qué está haciendo cada sesión? | Hooks de la app, lectura de la pantalla de la terminal y stream-json de los chats |
| Decidir | ¿Esta acción está permitida? | Gate del harness (corridas controladas) y clasificador de los chats |
| Aprobar | ¿Le pregunto a Carlos? | `--permission-prompt-tool` en chats; en terminales, el propio TUI del agente |
| Auditar | ¿Qué pasó y con qué prueba? | Evidencia del harness y trazas de la app |

Hay dos regímenes y deben seguir siendo dos:

- **Sesión libre:** una terminal donde Carlos trabaja con un agente. Se observa y se pide aprobación; no se encierra.
- **Corrida controlada:** una tarea o card del harness. Mandato cerrado: scope, checks, presupuesto, juez y *fail-closed*.

## Hallazgos

### App (`phantom-workspace`)

- **Los hooks solo observan.** El shim `scripts/agent-shims/claude` registra 8 eventos (SessionStart, SessionEnd, SubagentStart, Stop, SubagentStop, PreToolUse, PostToolUse, PostToolUseFailure), todos `type: command`, `async: true`, sin matcher y con el mismo comando: `node $PHANTOM_AGENT_CLI subagent`. Ninguno bloquea; los errores se tragan (`scripts/agent.mjs:100`).
- **Un `node` por evento.** Cada llamada a herramienta lanza al menos 2 (Pre y Post), de 48 a 55 ms de arranque cada uno, más 1 a 3 RPC por socket.
  - Últimas 24 h: 3.155 eventos de hooks, 2.940 de herramientas. Son al menos unos 3.500 procesos `node` al día, con un pico de 854 eventos en una hora (unos 14 por minuto).
- **Cada `PostToolUse` cuesta caro en el host.** `terminal.agent.report` hace un `mutate`: `structuredClone` del estado entero (`state.json`, unos 878 KB), valida, persiste y difunde `state.changed`, aunque nada cambie. Además reescribe `workspace-events.json` (unos 870 KB) completo (`host/workspace-events.mjs:200-212`). Son unas 1.465 veces al día.
- **Los permisos se detectan leyendo la pantalla.** El estado «Te necesita» sale de regex sobre el viewport cada 450 ms (`host/terminals.mjs:66-87`). El manejo de `Notification` (permission_prompt), `StopFailure` y `UserPromptSubmit` existe en `hookStatusPatch`, pero el shim nunca registra esos eventos: es código muerto.
- **Duplicaciones:**
  - El estado de una terminal tiene 3 fuentes: el `report` del agente, el hook y la pantalla.
  - Los subagentes se registran 2 veces: `node.data.subagents` y el registro de delegación de las trazas.
  - La política de permisos está 3 veces: el gate de chats de Claude, el `phantomRequest` de OpenCode y la regla del MCP. Codex no tiene ninguna (`approval_policy="never"`).
- **Lo que de verdad se hace cumplir:** el guard de merge (hooks de git `reference-transaction` y `pre-push`), `assertClientAllowed` y el gate de chats. El prompt de política, `phantom.policy.json`, `AGENT-IDENTITY.md` y `CONTRACT.md` son solo consejo.

### Harness (`packages/harness`)

- **El gate es la pieza buena.** Es un HTTP en loopback con token por corrida (`src/gate.mjs`). Claude Code entra por un plugin de mod (`integrations/claude-code-mod.mjs`) y OpenCode por un plugin (`integrations/opencode/guard.mjs`), los dos *fail-closed*.
  - **Escrituras:** solo dentro del scope exacto.
  - **Shell:** solo en una lista exacta de comandos.
  - **Presupuesto:** turnos, herramientas, tokens y tiempo, también agregados de la card.
  - **Detección:** bucles, inactividad y peticiones ocultas al modelo.
- **Prueba de «completed»:** evidencia aprobada sobre el snapshot final, el juez (si lo hay) sobre ese mismo snapshot, procesos callados y recibos de los hijos (`store.finish`).
- **Huecos:**
  1. Las herramientas del juez no tienen tope ni auditoría: `runJudge` arranca el gate sin `store` (`judge.mjs:105`).
  2. La política `engines` solo se aplica en `revise` (`store.mjs:296`).
  3. Las lecturas no se limitan al scope: Read, Grep y Glob ven toda la raíz.
  4. Codex no tiene gate.
  5. El runtime nunca lee las convenciones adoptadas.
  6. Documentación vieja: `README.md:597` y las referencias de línea de `RISK_LANES.md`.

### Claude Code, Codex y OpenCode (documentación oficial, comprobada aquí)

- **Claude Code tiene hooks `type: "http"`:** hace un POST del JSON del evento a una URL, con `headers` (admite `$VAR`), y lee la decisión de la respuesta 2xx. **Comprobado en esta máquina** con Claude Code 2.1.337:
  - el `PreToolUse` llegó con su `Authorization`;
  - el host contestó `deny` a `rm borrame.txt`;
  - Claude no lo ejecutó;
  - no se lanzó ningún proceso por llamada.
- **Lo que hay que saber de esos hooks:**
  - Los `http` son síncronos (`async` existe solo para `command`): el host debe contestar rápido y procesar después.
  - Por defecto, si el hook falla, la acción sigue (*fail-open*). Para gobernar hay que poner `onFailure: "block"`.
  - Los hooks de todas las fuentes se suman y se ejecutan en paralelo, y gana cualquier `deny`. Los hooks de usuario de Carlos (p. ej. `rtk`) se suman a los de Phantom.
- **Eventos que resuelven huecos de hoy:**
  - `PermissionRequest`: decide `allow`/`deny` en vez del diálogo, y su fallo deniega con `onFailure: "block"`.
  - `Notification` (permission_prompt), `StopFailure` y `UserPromptSubmit`.
  - `PreToolUse` con `permissionDecision` `allow`/`deny`/`ask`/`defer` y `updatedInput`.
- **Inyección por sesión sin tocar la configuración de Carlos:** `--settings <json>` (2 MiB como máximo; las listas se suman). Por encima de todo están los *managed settings* (`allowManagedHooksOnly`, `allowedHttpHookUrls`), que hoy no hacen falta para un solo usuario.
- **Codex:** hooks `command` y `mcp_tool`, sin `http`. Con `mcp_tool` un hook llama a una herramienta del servidor MCP compartido (ADR 0010 §3) sin lanzar proceso. `PreToolUse` puede negar; `PermissionRequest` decide `allow`/`deny`.
- **OpenCode:** plugins en proceso; el harness ya usa `tool.execute.before`/`after`. La documentación pública de su API de plugins no se pudo confirmar.

## Decisión

### 1. Una sola política, dos regímenes

- **Un módulo de decisión en el harness:** la función que hoy es `authorize()` del gate, más el clasificador de `chat-permissions.mjs` (ask/auto/full, secretos, comandos peligrosos), con un solo vocabulario.
- **La corrida controlada** lo usa como hoy, *fail-closed*.
- **La sesión libre** lo usa para decidir qué se aprueba solo, qué se pregunta y qué se niega.
- **Se retiran:** el `phantomRequest` de OpenCode y la regla duplicada del MCP.

### 2. Transporte sin procesos

| Cliente | Cómo llega al host | Fallo |
| --- | --- | --- |
| Claude Code | Hooks `http` a `POST /hooks/<evento>` del host, inyectados con `--settings` y con token por sesión | Observación: *fail-open*. `PreToolUse`/`PermissionRequest` que deciden: `onFailure: "block"` |
| Codex | Hooks `mcp_tool` al MCP compartido; si no alcanza, un `curl` mínimo | Igual |
| OpenCode | El plugin en proceso que el harness ya tiene | Igual |

- **El host contesta en milisegundos.** Para la observación: anota en una cola de solo añadir y responde `{}`. Para una decisión: aplica la política y, si toca preguntar, espera la respuesta de Carlos con un tope.
- **Go o Rust no hacen falta.** El hook nativo `http` es el binario cero.

### 3. «Te necesita» sale de los hooks, no de la pantalla

`PermissionRequest` y `Notification` (permission_prompt) marcan `needs-you` con el dato exacto: herramienta, comando y ruta. La lectura de pantalla queda solo como respaldo para agentes sin hooks, y se apaga para las sesiones que los tienen.

### 4. Aprobar desde la app también en terminales

`PermissionRequest` → el host → la misma tarjeta de aprobación que usan los chats (allow / always / deny), en la app y en el móvil. Si Carlos no contesta dentro del tope, el diálogo vuelve al TUI.

### 5. Ingesta barata

- Un evento de hook nunca clona el estado.
- Las trazas van a un log de solo añadir.
- Se hace `mutate` solo si el estado de la sesión cambia de verdad.
- `state.changed` se agrupa por ventana (p. ej. 250 ms).
- Esto se junta con la persistencia incremental del ADR 0010 §6.

### 6. Huecos del harness, en orden

1. El juez con `store`: tope de herramientas y auditoría.
2. `engines` también al crear y al correr.
3. Lecturas opcionalmente limitadas al scope en corridas de riesgo alto.
4. Gate para Codex mediante sus hooks (`PreToolUse` + `mcp_tool`).
5. Corregir `README.md` y `RISK_LANES.md`.

## Metas

| Qué | Hoy | Meta | Cómo se mide |
| --- | --- | --- | --- |
| Procesos por llamada a herramienta | 2 o más `node` | 0 | Contar hijos `node` de `claude` durante una sesión |
| Latencia del hook | 48–55 ms de arranque más RPC | p95 < 10 ms | Tiempo de respuesta de `/hooks/*` en el host |
| Clones del estado por llamada | 1 (unos 878 KB) | 0 | Contador en `store.transaction` |
| Fuentes del estado de una terminal | 3 | 1 (hooks), más la pantalla como respaldo | Lectura del código |
| Implementaciones de la política de permisos | 3, y Codex sin ninguna | 1 | Lectura del código |
| «Te necesita» detectado | Regex sobre la pantalla | Evento `PermissionRequest`/`Notification` | Diario de eventos |

## Orden

1. `POST /hooks/*` en el host, con cola de solo añadir, y el shim con hooks `http`. Solo observación, sin decisiones: quita los 3.500 procesos diarios sin cambiar el comportamiento.
2. `PermissionRequest` y `Notification`: «Te necesita» por evento y aprobación desde la app.
3. El módulo de política único en el harness y su uso en chats, terminales y corridas.
4. Codex con `mcp_tool` y el gate para Codex.
5. Huecos del juez, `engines` y documentación.

## Fuentes

- Informes de lectura del código de `phantom-workspace` y de `packages/harness`, 2026-12-05.
- Documentación de Claude Code: [hooks](https://code.claude.com/docs/en/hooks.md), [permissions](https://code.claude.com/docs/en/permissions.md), [managed settings](https://code.claude.com/docs/en/managed-settings.md), [CLI](https://code.claude.com/docs/en/cli-reference.md).
- Codex: [hooks](https://learn.chatgpt.com/docs/hooks). OpenCode: [permissions](https://opencode.ai/docs/permissions/), [plugins](https://opencode.ai/docs/plugins/).
- Prueba local: hooks `http` con `PreToolUse` que niega `rm`, Claude Code 2.1.337.
