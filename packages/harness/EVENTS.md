# Actividad durable de tareas (MCP Events)

Phantom publica la actividad de sus tareas como un evento de la extensión MCP
**Events** ([visión general](https://modelcontextprotocol.io/extensions/events/overview),
[SEP-3415](https://modelcontextprotocol.io/seps/3415-events-extension): Final el
2026-11-19; la extensión sigue en Beta). El evento se llama `phantom.task.activity`.
Un suscriptor de otro proceso ve los commits del journal SQLite sin que ningún
LLM tenga que consultar `tasks`.

Este documento es el contrato para consumidores (p. ej. Workspace). No promete
compatibilidad con clientes MCP ajenos: la extensión es Beta y solo se acredita
lo que prueban los tests de este repositorio.

## Frontera Tasks / Events

| | `tasks` (herramienta) | `phantom.task.activity` (evento) |
|---|---|---|
| Superficie | `tools/call` | `events/list`, `events/poll`, `events/stream` |
| Modelo | Consulta puntual; `events` devuelve una ventana | Cursor, replay, filtros y suscripción |
| Quién consulta | Un LLM o cliente que decide cuándo | Un suscriptor de proceso, sin intervención del LLM |
| Autoridad | Lee el estado registrado | Lee el mismo journal; no crea ni modifica estado |

`tasks(operation: "events")` no cambia. El catálogo de herramientas sigue siendo
de 13 (ver [INSTALL.md](INSTALL.md)); los métodos Events no son herramientas.
Un cliente MCP 2025 que solo hace `initialize`, `tools/list` y `tools/call` no
necesita nada de esto.

## Negociación

Events requiere el protocolo MCP `2026-07-28`: `server/discover` y la capability
`extensions["io.modelcontextprotocol/events"]`. El servidor no anuncia soporte
del resto de MCP 2026. Un servidor sin esa capability no ofrece Events; el
consumidor de ejemplo falla de forma explícita en ese caso. La compatibilidad
con el handshake 2025 (`initialize`) se conserva para `tools/*`.

## Wire

### `events/list`

Anuncia un evento:

```json
{ "name": "phantom.task.activity", "delivery": ["poll", "push"],
  "inputSchema": { "required": ["workspace"], "properties": { "workspace": "ruta absoluta de un repo", "taskId": "string?", "includeChildren": "boolean (def. true)", "types": "string[]?" } },
  "payloadSchema": { "required": ["taskId", "runId", "parentTaskId", "type", "payload"] } }
```

`arguments` del evento: `{ workspace, taskId?, includeChildren?, types? }`.
Sin `taskId` cubre todo el proyecto del workspace; con `taskId`, esa tarea y, si
`includeChildren` es `true`, sus descendientes (resueltos en cada lectura: los
hijos creados después aparecen sin reconectar). `types` filtra por tipo del
journal; solo existen los tipos expuestos (lista cerrada en `ACTIVITY_TYPES` de
`src/task-events.mjs`; el resto del journal nunca sale).

### Evento

```json
{ "eventId": "<origen>-<seq>", "name": "phantom.task.activity",
  "timestamp": "2026-11-26T10:00:00.000Z", "cursor": "<opaco>",
  "data": { "taskId": "task_…", "runId": "run_…|null", "parentTaskId": "task_…|null",
            "type": "task.completed", "payload": { "reason": "…", "closure": { "execution": "ended", "acceptance": "accepted", "integration": "not_recorded" } } } }
```

- `eventId` es estable (origen del almacén + `seq` del journal): el mismo commit
  produce siempre el mismo id, también tras reconectar. Úsalo para deduplicar.
- `cursor` es opaco; no lo parsees. Va ligado al filtro y al almacén de origen.
- `task.blocked` incluye `next`: el siguiente paso con comandos `phantom` concretos.
- `task.budget_amended`, `task.contract_revised`, `task.expired` y `task.superseded`
  también se entregan: un consumidor debe invalidar y releer la tarea. Los dos primeros
  no incluyen campos privados del historial; `expired` lleva motivo y `superseded`, `supersededBy`.
- `payload` es una proyección acotada por lista blanca de claves del journal por
  tipo: textos de hasta 300 caracteres, rutas absolutas sustituidas por `<path>`,
  sin prompts, razonamiento ni contenido de archivos.

### `quota.queue`

Contrato de journal para el futuro productor:
`store.event(taskId, runId, 'quota.queue', payload)`.

```ts
{
  state: 'waiting' | 'rerouted' | 'resumed',
  taskId: string,
  from: { client: string, model: string },
  to: { client: string, model: string } | null,
  notBefore: string | null, // fecha/hora ISO 8601 con zona explícita
  nextTaskId?: string,
  attempt?: number          // entero seguro no negativo
}
```

`waiting` indica espera por cuota; `rerouted`, cambio de destino; `resumed`,
reanudación. Son estados de cola, no resultados de ejecución, aceptación ni
integración. El evento por sí solo no reintenta ni concede más presupuesto.

`data.taskId`, `runId` y `parentTaskId` conservan la identidad del asiento del
journal. `payload.taskId` debe coincidir con `data.taskId`, incluso al crear un
contrato sucesor: el productor registra su id en `nextTaskId` una vez creado en
el mismo proyecto. Esa referencia no cambia el linaje ni el filtro del evento.
En replay o reconexión, deduplica por `eventId`, no por `taskId`, `nextTaskId` ni
`state`: distintas filas del journal tienen ids distintos.

La proyección solo admite las claves indicadas, también dentro de `from` y `to`.
`client` y `model` son identificadores de hasta 300 caracteres; `model` puede
llevar el prefijo `proveedor/`. El productor debe enviar identificadores, no
texto libre, credenciales ni rutas. Las filas con campos requeridos inválidos
no se entregan; los opcionales inválidos se omiten, igual que referencias a
sucesores inexistentes o ajenos al proyecto.

### Escalado de modelo dentro del run

Un contrato con `escalation` (direct, inspect o cada hijo de coordinated) empieza
en `ladder[0]` y puede subir de peldaño **dentro del mismo run**: mismo lease,
base, originales, baseline, gate y contador de tokens. El escalado no amplía el
presupuesto del contrato; consume lo que queda. Sin `escalation` no se emite
ninguno de estos eventos y el run se comporta como siempre.

```ts
// model.escalated
{ from: { model: string, variant: string | null, rung: number },
  to:   { model: string, variant: string | null, rung: number },
  trigger: 'checks_exhausted' | 'judge_rejected',
  round: number,              // ronda que falló; la siguiente usa `to`
  tokensSoFar: number | null } // gasto del run al decidir
// model.escalation_denied
{ trigger: 'checks_exhausted' | 'judge_rejected',
  reason: 'no_rung' | 'budget' | 'not_escalable',
  round: number, rung: number, model: string, variant: string | null }
```

- **Disparadores** (decididos en código en el punto de fallo, nunca por el texto
  del motivo): checks fallidos con las rondas del peldaño agotadas, `judge_rejected`
  (solo en direct, que es donde hoy se repara) y "no hay cambio atribuible" con
  checks aún fallando (`trigger: 'checks_exhausted'`).
- `model.escalation_denied` se registra cuando ocurre un disparador y no se sube:
  `not_escalable` (el disparador no está en `escalation.on`, o `judge_rejected`
  fuera de direct), `no_rung` (`maxSteps` alcanzado o escalera agotada) o `budget`
  (sin turnos, tokens o tiempo; el run se bloquea por presupuesto).
- **No escalan ni registran nada**: cambio fuera del mandato, checks que modifican
  el artefacto, rechazos del gate, errores de proveedor o de cuota (siguen su ruta
  de cuota), `judge_failed`/`judge_invalid_verdict`, preflight/baseline y "sin
  cambio" con checks en verde.
- Cada peldaño escalado dispone de `roundsPerStep` rondas; el inicial conserva
  `1 + budget.maxRepairs`. Como máximo `maxSteps` subidas. Solo se admite
  `carry: "patch"` (el peldaño superior recibe el workspace con el parche y los
  diagnósticos o veredictos); `carry: "reset"` con `maxSteps > 0` se rechaza al
  iniciar con `escalation_carry_unsupported`.
- El judge nunca es más débil que el peldaño actual (tiers de la escalera o de
  `phantom.models.json`; con tier desconocido no cambia). `judge.started` lleva
  `elevatedFrom` cuando se elevó y `judge.verdict` añade `model` y `variant`
  (la variante que el judge dice haber ejecutado). En coordinated, el judge del
  padre usa como mínimo el tier máximo alcanzado por cualquier hijo.
- El run registra `models: [{ round, rung, model, variant, tokens }]` (delta de
  gasto por ronda; `interrupted: true` en la ronda cortada), `repairs`,
  `escalations`, `rung`, `finalModel` y `finalVariant`. `requestedModel` y
  `requestedVariant` conservan el modelo inicial. `rung` se persiste al escalar,
  antes de la siguiente ronda: `recover` lo informa en `escalation` y `verify --judge`
  eleva el judge a ese peldaño. `result.quota` añade `rung` y `escalations`; el
  sucesor por cuota continúa en el peldaño alcanzado con la escalera recortada.
- Son eventos del journal (`phantom events`, `store.events`); la proyección MCP
  `phantom.task.activity` aún no los incluye en su lista blanca.

### Judge ligero proporcional y rechazo dirigido

```ts
// judge.skipped (direct con judge.auto; el run guarda lo mismo en judgeSkipped)
{ reason: 'below_threshold', snapshot: string, changedLines: number, files: number,
  threshold: { minChangedLines: number, minFiles: number } }
// coordination.retry_denied (solo con coordination.retryChildren; el run se bloquea con judge_rejected)
{ reason: 'no_child' | 'all_children' | 'rounds_exhausted' | 'budget' | 'reused_child' | 'has_dependents' | 'tdd_growth',
  round: number, keys: string[], children?: string[], maxRounds?: number }
// child.retry_started
{ key: string, taskId: string, round: number, previousRunId: string, model: string | null, variant: string | null,
  rung: number | null, decision: 'same_rung' | 'next_rung' | 'no_rung' | 'same_model', objection: string }
// child.retry_settled
{ key: string, taskId: string, round: number, status: string, runId: string, reason: string | null }
// task.reopened (en el hijo)
{ parentRunId: string, key: string, round: number, rung: number | null }
```

- `judge.skipped`: el parche final verificado (líneas `+`/`-` sin cabeceras y
  archivos cambiados) no alcanza ninguno de los umbrales de `judge.auto`. No se
  omite con un parche binario, si la política exige judge para el alcance, ni si
  el judge ya dictó en ese run. El ledger lo expone como `judge: 'skipped_size'`
  (`'ran'` si hubo veredicto; `--by judge`).
- `judge.verdict` añade `retryRound` en las rondas de rechazo dirigido y
  `child.delivery_accepted` añade `retry`. Detalle en COORDINATION.md.
- Los runs guardan `judges: [{ round, passed, snapshot, model, variant, sessionId,
  unmet, usage }]` con todos los veredictos (`judge` sigue siendo el último); el
  ledger suma el `usage` de todos, también de los que rechazaron.
- No están en la lista blanca de `phantom.task.activity`.

### Judge en cascada

```ts
// judge.cascade (solo con judge.cascade en el contrato; una vez por ronda de judge)
{ round: number, outcome: 'saved' | 'confirmed' | 'overturned' | 'skipped',
  reason?: 'policy_required' | 'abstract_profile' | 'visual' | 'tier_unknown' | 'executor_above_first', // con skipped
  first?: { model: string, unmet: string[] },   // saved, confirmed, overturned
  final?: { model: string, unmet: string[] } }  // confirmed, overturned
```

- Con cascada, `judge.started`, `judge.verdict` y `judge.retry` llevan `role: 'first' | 'final'`; sin ella no cambian.
- `run.judges[]` añade `role` y, en el veredicto que decide la ronda, `cascade` (el desenlace); `run.judge` es el
  decisivo (el barato si aprobó, si no el fuerte). Archivos del barato: `judge-first.json`, `judge-first-prompt.txt`,
  `judge-first-response.txt`; `judge.json` es siempre el decisivo.
- Ledger: `judgeCascade: { saved, confirmed, overturned, skipped }` y `judgeCost: { first, final }` (estimado del
  motor o suma de `cost`; con tabla de precios, precio de lista); `aggregate` suma `judgeCascade` por grupo.

### Perfil de tarea

```ts
// profile.decided (en la tarea creada por do/card/create, o en la tarea de planificación de route)
{ profile: 'abstract' | 'spec', via: 'declared' | 'signals' | 'classifier' | 'default', reasons: string[],
  score?: number,                                   // solo vía classifier con respuesta válida
  classifier?: { taskId: string, runId: string | null, model: string, outcome: 'scored' | 'invalid' | 'failed' },
  command: 'do' | 'card' | 'create' | 'route',
  planner: { model: string, variant: string | null } | null,   // route: el planificador usado
  executor?: { model: string | null, variant: string | null, rung: number },   // do/card/create
  recommendation?: 'route' }                          // do/card/create con perfil abstract
```

- Solo se registra si hay `profiles` en `phantom.models.json` o un perfil declarado; sin ellos no aparece.
- El contrato guarda lo mismo en `profile` y `profileDecision`. El ledger lo expone en `--by profile`
  (`abstract`, `spec`, `classifier` para el run del clasificador).
- No está en la lista blanca de `phantom.task.activity`.

### `events/poll`

`params: { name, arguments, cursor, maxAgeMs?, maxEvents? }` (`maxEvents` 1–500,
def. 100). Resultado:
`{ resultType: "complete", events, cursor, truncated, hasMore, nextPollMs }`.

- `cursor: null` empieza **ahora**: `events: []` y un cursor al final del journal.
- Con un cursor válido hace replay desde ese punto. Persiste el `cursor` devuelto
  aunque `events` esté vacío.
- `hasMore: true` → vuelve a llamar enseguida (`nextPollMs: 0`).
- `truncated: true` si `maxAgeMs` descartó eventos coincidentes.

### `events/stream`

Petición larga. Funciona sobre stdio (`phantom mcp`) y sobre HTTP (`phantom mcp --http`,
un servidor por instancia, solo loopback y con token Bearer). Por HTTP la respuesta
pasa a SSE en cuanto el servidor emite la primera notificación. Orden de mensajes:

1. `notifications/events/active` `{ cursor, truncated, heartbeatMs, _meta }`.
2. `notifications/events/event` `{ eventId, name, timestamp, data, cursor, _meta }` por evento.
3. `notifications/events/heartbeat` `{ cursor, _meta }` si pasa `heartbeatMs` sin eventos.
4. `notifications/events/terminated` `{ error: { code, message }, _meta }` si el
   acceso se revoca o el filtro deja de ser válido; después el stream termina.

`_meta` lleva `"io.modelcontextprotocol/subscriptionId": <id de la petición>`.
Cancelación: `notifications/cancelled { requestId }`; el servidor responde a la
petición con `result: {}`. Con `cursor: null` el stream empieza ahora. No hay
webhook en esta primera versión.

### Errores

Código `-32602` (parámetros inválidos) con razón `invalid_params`,
`invalid_cursor` (cursor de otro filtro u origen, manipulado o futuro),
`not_found` (tarea inexistente o de otro proyecto) o `forbidden` (workspace no
autorizado). `not_found` y "otro proyecto" son indistinguibles a propósito.

## Feedback en vivo de un run

El gate emite tres eventos resumidos (también por `events/poll` y `events/stream`).
Nunca llevan argumentos ni salidas de herramientas, y solo avisan: no bloquean el run.

| Tipo | Campos | Cuándo |
|---|---|---|
| `run.progress` | `tools` (herramientas usadas), `lastTool`, `turns` | Al autorizar una herramienta; como mucho uno cada 5 s por run |
| `run.loop_suspected` | `tool`, `repetitions` | Una vez al llegar a 5 invocaciones seguidas de la misma herramienta con argumentos idénticos |
| `run.idle` | `idleMs` | 120 s sin actividad del gate, y de nuevo cada 120 s mientras siga así; el temporizador se limpia al cerrar el gate |

`phantom events ID --follow` imprime una línea compacta por evento nuevo de la
tarea y sus hijos hasta que la tarea llega a `completed`, `blocked` o `cancelled`.
Sin `--follow` devuelve el registro completo como siempre.

## Ciclo y garantías

- **Orden:** `seq` crece en orden de commit (los escritores usan
  `BEGIN IMMEDIATE`) y solo se ve lo confirmado.
- **Entrega:** al menos una vez. Tras un corte el consumidor reconecta con el
  último cursor persistido y puede recibir un evento ya visto: deduplica por
  `eventId`. El journal no descarta filas, así que un replay válido no tiene huecos.
- **Observación entre procesos:** el stream consulta `MAX(seq)` del SQLite
  compartido cada `pollIntervalMs` (def. 250 ms), una lectura barata y acotada.
  Es una observación interna de la base de datos, no un push en memoria: la
  latencia máxima de entrega está acotada por ese intervalo más el envío.
- **Backpressure:** el stream espera cada envío antes de leer más; las lecturas
  se acotan a `maxEvents` y 5000 filas.
- **Cierres distintos.** `payload.closure` separa tres cosas que no deben
  confundirse: `execution` (la ejecución terminó), `acceptance` (`accepted`,
  `rejected` o `not_applicable`, según el cierre registrado) e `integration`,
  que es **siempre `not_recorded`**: el harness no registra integración y nunca
  la infiere. `git.committed` e `integration.publication_intended` son hechos
  del journal, no una integración confirmada.
- **Sin pensamientos privados:** ningún evento incluye razonamiento del modelo.

## Autorización

El proyecto se deriva de `workspace` (identidad Git común, de modo que un
worktree y su repositorio principal son el mismo proyecto) y se **revalida antes
de cada entrega no vacía y en cada heartbeat**. Una tarea de otro proyecto no se
ve ni se confirma que exista. El cursor está ligado a (origen del almacén,
proyecto, `taskId`, `includeChildren`, `types`) y firmado con un checksum de
integridad (no secreto): reutilizarlo con otro filtro devuelve `invalid_cursor`.
Un hook `authorize(filter, project)` opcional puede añadir política (lanzar o
devolver `false` deniega). No hay fuga por payload: solo claves de lista blanca.

## Mapeo externo chat/terminal

Phantom no conoce `terminalId` ni `chatId`. Workspace mantiene ese mapeo fuera
del harness: asocia cada `taskId` (y su `parentTaskId`) con su terminal/chat al
crearlo o al verlo por primera vez y enruta los eventos por `taskId`. Una
tarea sin mapeo debe tratarse como desconocida, no asignarse a un chat por
adivinación.

## Consumidor de ejemplo

`examples/task-events-client.mjs` es un cliente stdio mínimo: negocia
(`server/discover`, con respaldo a `initialize`), comprueba la capability y
`events/list`, y consume con `events/stream` o `events/poll`. Persiste cursor y
los últimos `eventId` vistos en un archivo atómico (modo 0600) ligado al filtro,
y deduplica tras reconectar.

```sh
node examples/task-events-client.mjs --workspace /ruta/al/repo --state /tmp/cursor.json
node examples/task-events-client.mjs --workspace /ruta/al/repo --state /tmp/cursor.json --mode poll --once --task-id task_ID
```

Por defecto lanza `node bin/phantom.mjs mcp --workspace RUTA`; `-- COMANDO ARGS…`
sustituye el servidor. `--reset` descarta el estado. Es un ejemplo, no una
librería soportada.

## Medición

`scripts/benchmark-task-events.mjs` y [reports/task-events-benchmark.md](reports/task-events-benchmark.md)
describen cómo medir entrega y reconexión y cómo compararlas con OpenCode
virgen. Los resultados son sintéticos y solo cubren lo observado.

## Límites

- Extensión Beta; sin webhook; transporte stdio o HTTP/SSE local.
- El estado entre procesos depende de un SQLite local compartido.
- `integration` nunca se registra; la aceptación refleja el cierre del harness,
  no una revisión humana.
- Los textos del payload se truncan a 300 caracteres y las rutas se ocultan.
