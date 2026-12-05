# Phantom

Toolkit local instalable en **Claude Code, Codex y OpenCode**, con ejecución controlada sobre **OpenCode** o **Claude Code** (modelos `claude-code/`) y uso desde la terminal de **Paradev**.

**Estado: prototipo 0.5, con recuperación explícita y referencias de contexto verificadas, además de memoria, índice, skills y coordinación de hijos aislados.** Ejecuta conversación, inspección, cambios directos y cards con plan explícito. Phantom conserva la autoridad sobre sus tareas/cards, intentos y aceptación. El núcleo usa JavaScript ESM y SQLite/FTS5 nativo de Node; los esquemas de herramientas de OpenCode usan Zod.

## Instalar en los clientes

```sh
npm ci
npm run package
npm install -g ./.phantom/packages/phantom-harness-0.7.0.tgz
phantom install --target all --user
```

Instala un MCP común y una skill de entrada pequeña. Los tres clientes comparten memoria, índice, catálogo y consulta de tareas; los trabajos controlados con `phantom do/run` utilizan OpenCode o, con modelos `claude-code/<modelo>`, Claude Code. También admite `--project`, selección individual de cliente, `--dry-run`, `install-status` y `uninstall`. Reinicia los clientes para cargar la configuración. Guía completa: [INSTALL.md](INSTALL.md).

### Activar memoria y workflows en la instalación local existente

```sh
node scripts/deploy-memory-workflows.mjs --apply
```

Actualiza exclusivamente los módulos y archivos toolkit autorizados del paquete
`/home/carlosj/.local/lib/node_modules/phantom-harness`, con un parche aditivo que
conserva conventions. Ejecuta primero sus pruebas y un preflight MCP aislado;
rechaza integraciones parciales, rutas con symlinks y conflictos de versión en
el catálogo global `/home/carlosj/.local/state/phantom/skills.sqlite` antes de
sustituir el runtime. Publica explícitamente `phantom-card` y `phantom-memory`
con la CLI instalada y actualiza el bootstrap con `install --target all --user`.
Conserva bytes previos, copia consistente del catálogo y receipt con rutas,
hashes y checks en `.phantom/deploy-memory-workflows/`; un fallo posterior al
preflight queda registrado allí para recuperación, sin resetear bases.

Los procesos MCP ya abiertos requieren **reconexión para las herramientas nuevas**;
el script no los termina. El catálogo actualizado de skills sí se puede consultar
desde esos MCP abiertos mediante `skills_resolve` y `skills_load`.

### convencions: base madre y decisiones por proyecto

El MCP portable ofrece `conventions_register`, `conventions_integrate` y
`conventions_query`: bases versionadas inmutables, adaptación explícita por
identidad Git y consulta de reglas adoptadas con historial y control de revisión.
Las nuevas versiones de una base no actualizan proyectos automáticamente.
Registrar una comprobación es declarativo: no ejecuta comandos ni acredita su
resultado. Contrato, límites y ejemplos completos: [CONVENTIONS.md](CONVENTIONS.md).

## Probarlo ahora

Requisitos de ejecución gestionada: Linux con `/proc` e identidad de máquina accesibles, Node >=24, Git y `opencode` en PATH. Integración comprobada con OpenCode **1.19.0** y Node **26.11.1**.

Desde esta carpeta:

```sh
npm ci
npm run demo
```

La demo crea un repositorio de ensayo dentro de `.phantom/demo-*`, arranca **OpenCode real con un proveedor local determinista**, corrige una suma y ejecuta su comprobación. Conserva la tarea, el parche y la evidencia. No mide la calidad de un modelo comercial ni su coste; el proveedor de pruebas solo se activa en demos/tests explícitos.

Validación de 0.5: **116 pruebas del núcleo y 38 de integración pasadas**, sin omisiones. Incluye interrupciones reales de procesos y compatibilidad del paquete instalado en perfiles aislados.

```sh
npm test                 # Contratos, estados, alcance, presupuesto y verificadores
npm run test:opencode    # Integración real con el binario instalado y proveedor local
npm run test:knowledge   # Memoria, índice y sus herramientas
npm run test:coordination # Hijos, dependencias, integración y cancelación
npm run test:recovery    # Interrupciones, procesos registrados y verificación sin modelo
npm run test:integration # Integraciones en serie: evita competir por arranque/cachés
npm run phantom -- --help
```

## Desde Paradev

Abre una terminal del workspace que quieras usar y ejecuta:

```sh
node /home/carlosj/Carlos_World/harness_engineer/bin/phantom.mjs \
  inspect "Explica cómo se valida la entrada" \
  --workspace "$PWD" --model proveedor/modelo
```

Para un cambio acotado, define los archivos editables y la comprobación que acredita el resultado:

```sh
node /home/carlosj/Carlos_World/harness_engineer/bin/phantom.mjs \
  do "Corrige la suma" --workspace "$PWD" \
  --scope src/sum.mjs \
  --check '["node","--test","test/sum.test.mjs"]' \
  --protect test/sum.test.mjs --model proveedor/modelo
```

`--scope`, `--check` y `--protect` se pueden repetir. Los comandos de comprobación son arrays de argumentos, sin interpretación de shell. Sus archivos deben existir y sus prerrequisitos estar preparados en el workspace. Usa la raíz exacta de un repositorio o worktree Git.

La integración de esta versión es **por terminal**. Paradev proporciona el workspace, terminal y revisión de cambios; las cards se consultan en la CLI de Phantom. La sincronización con el tablero/estado visual de Paradev sigue pendiente.

### Bash opcional en tareas direct

Bash está denegado por defecto. Solo un contrato `direct` puede autorizar comandos exactos mediante `shell.commands`; `inspect` y `coordinated` (incluidos sus planes de hijos) no admiten esta opción. Por ejemplo, este contrato completo permite consultar el estado Git durante un cambio:

```json
{
  "goal": "Corregir la suma y consultar el estado del trabajo",
  "lane": "direct",
  "model": "openai/gpt-6-astra",
  "variant": "medium",
  "workspace": "/ruta/absoluta/al/repo",
  "scope": ["src/sum.mjs"],
  "checks": [{
    "name": "Suma correcta",
    "argv": ["node", "--test", "test/sum.test.mjs"],
    "protect": ["test/sum.test.mjs"],
    "timeoutMs": 30000
  }],
  "shell": { "commands": ["git status --short"] }
}
```

Guárdalo como `contrato.json`, ajustando rutas y archivos a tu proyecto, y usa `phantom create contrato.json` y `phantom run task_ID --model proveedor/modelo`. `create` y `run` conservan la autorización del JSON. En `do` también puedes declararla con el flag repetible:

```sh
phantom do "Corrige la suma y consulta el estado" --workspace "$PWD" \
  --scope src/sum.mjs --check '["node","--test","test/sum.test.mjs"]' \
  --protect test/sum.test.mjs --shell-command 'git status --short' \
  --model proveedor/modelo
```

La llamada Bash debe usar `command: "git status --short"` exactamente: añadir espacios, argumentos, `&&` u otra cadena se rechaza salvo que esa cadena completa también esté declarada. `workdir` debe resolver a la raíz real del run, sin traversal ni symlinks; puede omitirse y su default es esa raíz. Se admiten 1–32 strings no vacíos, sin NUL, hasta 8192 bytes cada uno y 65536 bytes en total; no hay campos adicionales en `shell`.

Estas son **autorizaciones explícitas a contenido arbitrario**, sin análisis de shell ni inferencia de seguridad. Permitir un comando exacto **no aísla procesos ni impide efectos externos o scripts que escriben**: usa solo comandos confiables. El gate trata Bash como posible escritura, comprueba autoridad, política y skills, consume el presupuesto y registra intención/resultado; después invalida el conocimiento de todo el scope. Se mantienen los checks finales y las restricciones de alcance, índice y HEAD. Los contratos antiguos sin `shell` conservan su comportamiento y las demás herramientas conservan sus permisos.

#### Dependencias con autorización exacta

La instalación usa el mismo `shell.commands`, sin instalador ni capacidad adicional. Este ejemplo autoriza expresamente **solo** `npm ci --ignore-scripts --no-audit --no-fund` para reponer dependencias de un proyecto con `package-lock.json` existente y coherente con `package.json`:

```json
{
  "goal": "Corregir la suma; se autoriza reponer dependencias con npm ci --ignore-scripts --no-audit --no-fund",
  "lane": "direct",
  "workspace": "/ruta/absoluta/al/repo",
  "model": "openai/gpt-6.1-sol",
  "scope": ["src/sum.mjs"],
  "checks": [{
    "name": "Suma correcta",
    "argv": ["node", "--test", "test/sum.test.mjs"],
    "protect": ["test/sum.test.mjs", "package.json", "package-lock.json"],
    "timeoutMs": 60000
  }],
  "shell": { "commands": ["npm ci --ignore-scripts --no-audit --no-fund"] }
}
```

Los checks se ejecutan en preflight **antes de que el ejecutor pueda usar Bash**. Node, npm, archivos de tests y dependencias necesarias para esos checks deben estar disponibles previamente; esta autorización no repara un preflight no ejecutable. La preparación inicial corresponde al entorno/controlador. El lockfile se conserva: `npm install`, quitar `--ignore-scripts`, reordenar flags, añadir argumentos o encadenar otro comando no coinciden con la cadena autorizada.

El ejemplo presupone un `node_modules` local y no compartido. `npm ci` puede reemplazar su contenido y necesita acceso al registro o caché; `--ignore-scripts` omite scripts de instalación, por lo que paquetes que los necesiten pueden quedar sin preparar. `--no-audit` y `--no-fund` no aíslan procesos ni suprimen la descarga. El gate valida el `workdir` real, pero no inspecciona las rutas internas que npm usa: un `node_modules` compartido o enlazado puede tener efectos fuera del worktree. Los snapshots no acreditan integridad de dependencias ignoradas por Git. No uses esta autorización como permiso para escribir dependencias mediante herramientas de archivos: esas escrituras siguen requiriendo scope exacto y rechazan symlinks/hardlinks.

## Conversación, tareas y cards

```sh
npm run phantom -- ask "¿Qué pasaría si cambiamos la validación?" \
  --workspace /ruta/al/repo --model proveedor/modelo

npm run phantom -- card "Añadir búsqueda en API y cliente" \
  --workspace /ruta/al/repo --scope api/search.js --scope client/search.js

npm run phantom -- list
npm run phantom -- list --cards
npm run phantom -- show task_ID
npm run phantom -- events task_ID
npm run phantom -- cancel task_ID
```

- `ask`: conversación sin herramientas, sin tarea ni card ejecutiva.
- `inspect`: registro ligero, herramientas de lectura y comprobación de que el workspace no cambió.
- `do`: registro ligero, edición limitada y aceptación mediante checks.
- `card`: contrato de coordinación durable. Con `--plan PLAN.json` y checks del conjunto, `run` ejecuta sus hijos aislados; sin plan conserva un borrador.
- `cancel`: cancela tareas/cards pendientes o bloqueadas. Durante una ejecución, **Ctrl+C** aborta la sesión y termina su proceso gestionado.

En este prototipo el comando expresa la intención. La selección automática de carril a partir de conversación libre queda pendiente de evaluación.

## Ledger de consumo

```sh
phantom ledger
phantom ledger --source phantom,opencode,codex,claude --by source --json
phantom ledger --since 2026-11-01 --workspace /ruta/al/repo --alerts
```

`phantom board [--since YYYY-MM-DD] [--workspace RUTA] [--json]` es un tablero de solo
lectura sobre lo que `ledger` no dice: gasto frente a `maxTokens` por tarea, runs
fallidos/bloqueados por causa (provider, budget, judge, contract, harness, work, interrupted),
tiempo por fase, costo por objetivo (intentos y tokens hasta lograrlo) y límites. De
Codex muestra su cuota; de Claude solo **avisos observados** ("You've hit your … limit")
en los runs y en registros de error reales de los transcripts (no en respuestas que citan
la frase), por clase con su último visto, reinicio y si sigue activo; nunca un porcentaje. Un dato ausente se informa como `null`/`n/d`,
no como 0, y una fuente ausente avisa por stderr y deja su sección en `null`.

En espera por límite: una tarea bloqueada por un aviso de límite del proveedor ("You've hit your
5-hour limit · resets 2pm (America/Mexico_City)") guarda `task.waiting = { kind, resetsText,
resetsAt, since }` (se elimina al dejar `blocked`); `resetsAt` es la próxima ocurrencia de esa hora
en esa zona IANA, o `null` si no hay hora o la zona no es válida (nunca se inventa).
`phantom waiting [--workspace RUTA] [--json]` (solo lectura) las lista ordenadas por `resetsAt` con
`due` (`true` si ya pasó, `null` sin hora) y no relanza nada; `board` añade `limits.waiting`.

Estados honestos: al bloquearse, la tarea y su run guardan `cause` (la misma clasificación de
`board`; `blockAdmission` sin causa reconocida usa `contract`) y se elimina al dejar `blocked`.
`phantom create CONTRATO.json --supersedes ID` registra que la tarea nueva sustituye a una
`blocked` o `cancelled` del mismo proyecto; solo cuando la nueva llega a `completed`, la anterior
pasa a `superseded` (terminal, evento `task.superseded`) y `board` las cuenta como un objetivo.
`phantom expire --older-than Nd [--workspace RUTA] [--dry-run]` pasa a `expired` (terminal) las
tareas `ready` o `blocked` sin cambios hace más de N días (N >= 1), nunca con run activo o lease
ni hijos de una card no caducada, y lista las afectadas; `--dry-run` no escribe.

`ledger` consulta en solo lectura los intentos de Phantom, la base local de OpenCode
(`~/.local/share/opencode/opencode.db`), las sesiones de Codex (`~/.codex/sessions`)
y los transcripts de Claude Code (`~/.claude/projects`). Las rutas externas se
sobreescriben con `--opencode-db`, `--codex-dir` y `--claude-dir`; `--data` elige el
estado de Phantom. Las fuentes ausentes se omiten con aviso. Las sesiones de
OpenCode asociadas a runs de Phantom se excluyen de OpenCode para evitar duplicados.
Se conserva esa exclusión histórica al seleccionar únicamente OpenCode. Al combinar
Phantom y Claude, se excluye de Claude solo el `sessionId` explícitamente vinculado
al run (o a su judge con sesión registrada); `--source claude` conserva su significado
de fuente individual. La correlación distingue motores y nunca usa hora, modelo o
texto similares. Los descendientes OpenCode se vinculan por `parent_id` explícito.
En vistas combinadas, las copias de rollup de Phantom se excluyen del consumo del
padre solo si `report.runId` identifica otro run con `sessionId` y ese run conserva
el mismo `messageId`; la fuente Phantom individual mantiene sus rollups históricos.
La atribución de Phantom usa primero `run.workspace`; solo los runs legacy sin esa
ruta usan `task.project` string o, en su defecto, `task.contract.workspace`.

Por defecto incluye todas las fuentes desde hace 30 días y agrupa por día.
`--source` admite una lista separada por comas o `all`; `--by` admite
`day|source|model|project|session|status|kind`. `--since YYYY-MM-DD` es inclusivo y
`--workspace` filtra por la ruta resuelta del proyecto y sus descendientes.
La tabla muestra registros, llamadas, completados y fallidos, tokens de entrada,
caché leída/escrita, salida y razonamiento, `wasted` (entrada + caché leída + salida
de desenlaces fallidos, cancelados o interrumpidos) y el máximo contexto observado.
Los contadores conservan la semántica reportada por cada cliente; los desenlaces
desconocidos no cuentan como éxito o fallo. Cada fila añade `knownOutcomes`,
`unknownOutcomes` y `outcomeCoverage` (0..1). `wastedTokens` sigue siendo numérico por
compatibilidad, pero **solo cubre desenlaces conocidos**: `0` con `knownOutcomes=0`
significa «sin datos», no «sin desperdicio». La tabla muestra `unknown` y `wasted=n/d`
si ningún registro del grupo tiene desenlace, y un aviso de cobertura parcial si algún
grupo tiene desconocidos. Los transcripts de Claude Code y de Codex no declaran
desenlace: nunca se infiere de `stop_reason` ni del final del archivo.
La compactación permanece `null` si no hay evidencia positiva o un booleano
explícito; un timestamp de compactación ausente en OpenCode no prueba `false`.
La alerta `long_session` indica `compacted=unknown` cuando corresponde: no acredita
ausencia de compactación. Los campos y contadores JSON existentes se conservan;
los ceros de consumo sin reports no acreditan consumo real cero. El usage del judge
directo se incluye en el run, sin volver a sumar un rollup ya marcado `role=judge`.

Claude Code: el uso (`usage`) se suma una vez por `message.id`/`requestId`; las
herramientas se cuentan en todos los fragmentos assistant (un mensaje dividido puede
llevar `tool_use` en bloques posteriores) deduplicadas por `tool_use.id`, y los
`tool_result` y lecturas de imagen se cuentan una vez por ID. Si el primer fragmento no
trae `usage` y uno posterior sí, se usa el primero que lo trae. Un `tool_use` sin ID solo
colapsa repeticiones exactas (nombre y entrada) dentro del mismo mensaje/request, y no
recibe `tool_result`, porque no hay forma de asociarlo. Las líneas JSONL corruptas se
omiten. `--alerts` lista sesiones largas,
polling, esfuerzo alto, fallos y muchas lecturas de imágenes. `--json` devuelve
`{ rows, alerts?, quota, sources }`, con `rows` vacío al pedir alertas y `sources`
como lista de fuentes disponibles seleccionadas.

Si existe una captura local de cuota Codex/OpenAI, se muestra después de la tabla:
la cuota la comparten Codex, OpenCode y Phantom cuando usan la misma cuenta OpenAI.
Se conserva la ventana reportada por el cliente. El costo disponible en los datos
es el **reportado, no una factura**. El ledger solo observa datos locales: no
consulta proveedores ni reconstruye sesiones eliminadas o consumo de otros equipos;
los campos ausentes y las diferencias de formato limitan las métricas.

## Flujo operativo proporcional

Son **instrucciones operativas** para quien redacta el encargo. Phantom solo enruta
cuando se invoca `phantom route` (ver abajo); no clasifica conversaciones libres. Las
sesiones correlacionadas siguen pendientes. Detalle de coordinación en
[COORDINATION.md](COORDINATION.md#flujo-operativo-proporcional).

- **Consulta / inspect**: sin escritura; no abre tarea de cambio.
- **Direct**: cambio acotado y verificable, con presupuesto explícito en los nuevos encargos
  (los históricos no se modifican) y checks preparados antes de la inferencia.
- **Exploración acotada**: cuando falte contexto, con límite de turnos/tokens y sin escritura.
- **Coordinated**: solo con entregas separables, interfaces definidas, un único propietario
  por archivo, `dependencies` y checks conjuntos. Un cambio complejo pero acoplado puede
  seguir en direct.
- **Judge**: proporcional a los requisitos del cambio, salvo que la política lo exija;
  nunca se retira un judge obligatorio por política.
- **Reintentos**: conservar ID e historia, y distinguir fallos de contrato, entorno,
  implementación y presupuesto antes de reintentar.
- **Aceptación e integración** son pasos separados.
- **Benchmark**: el check comparativo OpenCode virgen vs harness (`scripts/benchmark-check-reuse.mjs`)
  es un control de regresión; no demuestra mejora de calidad ni latencia reales, ni mide la
  exactitud del ledger, que se acredita con fixtures.

### `phantom route` (v1)

```sh
# Solo propone: registra la planificación inspect y devuelve decisión + contrato válido
phantom route "Corregir sum para sumar ambos números" --workspace . \
  --model claude-code/sonnet --max-tokens 120000 \
  --scope sum.mjs --check '["node","--test","test/sum.test.mjs"]'

# Autoriza crear y ejecutar ese contrato (solo dentro del scope y checks dados)
phantom route "..." --workspace . --model claude-code/sonnet --max-tokens 120000 \
  --scope sum.mjs --check '["node","--test","test/sum.test.mjs"]' --execute
# Si queda blocked, reintenta con el mismo ID: phantom run TASK_ID
```

- Una tarea `inspect` registrada (modelo `--planner-model`, por defecto `claude-code/haiku`, solo lectura,
  sin shell ni subtareas) lee la petición, el scope y los checks autorizados y devuelve un JSON estricto.
  El código lo valida: rechaza claves desconocidas, rutas fuera del scope, solapes, ciclos y checks que no
  vengan de `--check`. El plan nunca aporta argv, checks, shell, git, workspace ni modelos.
- Decisión: `inspect` (respuesta sin escrituras), `need_context` (preguntas; sin scope y checks autorizados
  no se admite escribir), `direct` (modelo económico si es simple, `--model` si es complejo) o `coordinated`
  (≥2 hijos con scopes únicos, interfaz, criterios, dependencias y checks asignados; el padre conserva los
  checks conjuntos). El contrato resultante pasa por `contract` + `lintContract`.
- Sin `--execute` no se crea tarea de cambio: solo existen la tarea inspect y los eventos `routing.decision`
  vinculados a ella. Con `--execute` se crea la tarea (evento `routing.origin` enlaza ambas) y se ejecuta con
  el controlador nativo. El JSON devuelto incluye `stage`, `reason`, IDs, contrato y estado observado;
  el código de salida es distinto de cero si requiere entrada, falla, se bloquea o se cancela.
- Presupuesto: `--max-tokens N` es obligatorio y se reparte en planificación (10 %, entre 4 000 y 40 000)
  y ejecución (el resto). El tope se aplica por turno de forma aproximada: un turno puede sobrepasarlo y no
  es un límite exacto vitalicio. Si el plan exige judge (política o petición del plan con requisitos
  concretos), este usa un presupuesto propio de 90 000 tokens que **no** se descuenta de N.
- Límites v1: solo modelos `claude-code/*`; comandos explícitos (no hay hook de conversación libre en
  terminales); el ledger no alimenta el routing (sin aprendizaje adaptativo); la planificación consume tokens
  y queda registrada; no establece confianza global; **aceptación no es integración**.

El judge recibe además un resumen estructurado del recibo verificado por el controlador (snapshot y, por
check, `name`, `argv`, `passed`, `exitCode` y conteos de tests si existen), nunca stdout/stderr ni rutas
absolutas de artefactos. Sirve para acreditar que el check declarado corrió; no prueba calidad semántica.
Aplica a nuevas ejecuciones con este código, no a binarios ya instalados ni a runs anteriores.

## Precarga del alcance

Al arrancar, `context()` añade a `sources` los archivos de `scope` que existan (kind `scope_file`, con `path`, `hash` y `text`), en el orden del contrato, para que el ejecutor no gaste turnos leyéndolos. Límites (`SCOPE_PRELOAD` en `src/workspace.mjs`): 16000 bytes por archivo y 40000 en total. Se omiten los binarios (byte NUL), los demasiado grandes y los que harían pasar el total; estos se listan en `profile.scopeSkipped` como `{ path, bytes, reason: 'too_large'|'binary'|'budget' }` y el ejecutor debe leerlos él mismo (los inexistentes no se listan). Los archivos de `scope` que ya figuran como instrucciones (`AGENTS.md`, `package.json`) no se duplican, el límite de 48 KB de instrucciones no cuenta la precarga y un archivo problemático se omite sin fallar el arranque. El contrato no admite hoy un interruptor `preloadScope` (rechaza campos desconocidos), así que no se añadió.

## Admisión de contratos

Antes de registrar con `create`, `do` o `card`, Phantom valida el contrato y ejecuta
`lintContract(input, normalizado)`. Admite archivos exactos nuevos aunque falten uno
o varios directorios padre, sin crear archivos ni directorios durante el lint.
Rechaza directorios como scope, padres que sean archivos, traversal, symlinks y
hardlinks de escritura. La herramienta nativa autorizada crea los padres al crear
el archivo; esos directorios no autorizan archivos hermanos ni amplían el scope.
El gate vuelve a comprobar rutas y tipos antes de cada escritura, incluidos enlaces
introducidos después de la admisión. No se concede shell ni un mkdir general.
También rechaza argumentos de checks (excepto el ejecutable) que sean rutas absolutas
fuera del workspace: las comprobaciones deben vivir en el repositorio y poder protegerse.

Los avisos se imprimen y conservan en `admissionWarnings` del documento de tarea:
card sin plan de hijos, más de 10 archivos sin `budget` explícito, tests
(`node --test`, `npm test`, `npm run test*`) sin `timeoutMs` explícito (default 30 s),
y `maxRepairs: 0` con más de 5 archivos. Las mismas reglas se aplican a cada hijo
con su `key` como prefijo. Una card sin plan conserva su condición de borrador.
Avisos de coste (solo warnings, umbrales en `LINT_LIMITS`; el aviso nombra al hijo en el texto):
- `heavy_check_per_child`: un hijo declara un check con el mismo argv que uno del conjunto, que ya lo cubre una vez.
- `long_goal`: con `judge`, un goal de más de 1500 caracteres (y cada hijo con goal de más de 1500); mejor `judge.requirements` o referencias a archivos.
- `model_undeclared`: un hijo de una card coordinada sin `model` propio cuando el contrato tampoco lo declara.
- `budget_oversized`: `budget.maxTokens` mayor de 1000000 en un contrato direct o en un hijo.

`phantom create CONTRATO.json --validate` ejecuta además los checks base del contrato
(tras el lint y antes de registrar) con las mismas reglas del preflight de un run:
si el contrato no sería admitido, falla con `Validación de contrato: <mensaje>` más una
línea por check y no registra ninguna tarea. También falla si los checks modifican el
workspace. Los checks TDD (`minNewPassedTests` sobre pruebas aún inexistentes) se admiten.
Sin `--validate`, `create` no ejecuta ningún check. `--validate` solo vale con `create`.

Para exigir crecimiento de una suite, un check directo `node --test` admite
`minNewPassedTests` (entero positivo), además de `minPassedTests`. La base solo
debe satisfacer `minPassedTests`; la verificación final exige al menos
`base + minNewPassedTests` pruebas pasadas del mismo check. Por ejemplo, base 3
y `minNewPassedTests: 2` exige 5; con 4 falla con `insufficient_new_tests`.
La evidencia final incluye `tests.baselinePassedTests` y `tests.minNewPassedTests`,
también en la aceptación de hijos y del conjunto coordinado.

## Catálogo MCP y actividad de tareas

El MCP `phantom` expone **13 herramientas** (`context`, `source`, `skills_resolve`, `skills_load`, `skills_resource`, `tasks`, `memory_add`, `memory_edit`, `memory_retire`, `memory_query`, `conventions_register`, `conventions_integrate`, `conventions_query`); la tabla está en [INSTALL.md](INSTALL.md).

La actividad durable de tareas se ofrece aparte, como evento de la extensión MCP Events (SEP-3415, beta): `phantom.task.activity`, con replay por cursor, filtros y entrega `poll`/`push` mediante `events/list`, `events/poll` y `events/stream`. No es una herramienta ni sustituye a `tasks(operation: "events")`, que sigue devolviendo una ventana puntual. No hay webhook. Contrato, ciclo, límites, autorización y mapeo externo de chats/terminales: [EVENTS.md](EVENTS.md). Consumidor stdio de ejemplo: `examples/task-events-client.mjs`. Protocolo de medición (sin resultados registrados aún): [reports/task-events-benchmark.md](reports/task-events-benchmark.md).

## Tareas por proyecto

El MCP `tasks` agrupa `list`, `show` y `events` por proyecto Git de forma predeterminada (`scope: "project"`): el repositorio principal y sus worktrees comparten identidad, incluso después de borrar un worktree. `scope: "worktree"` limita la consulta a la ruta exacta del workspace existente. Las filas de `list` incluyen `workspace`, `project` y, cuando corresponde, `parentTaskId` y `childKey` para identificar las entregas hijas.

```sh
phantom list --workspace /ruta/al/repo
phantom list --workspace /ruta/al/worktree --scope worktree
phantom migrate-projects --dry-run
phantom migrate-projects
```

Sin `--workspace`, `phantom list` conserva el listado global. Las tareas nuevas guardan `project: { id, commonDir }` como metadato. Los hijos registrados antes de materializar su worktree obtienen la identidad del workspace de origen del padre aprobado. Las antiguas se resuelven desde su workspace o, si desapareció, desde `knowledge_workspaces` en el `knowledge.sqlite` del mismo directorio de datos, abierto en solo lectura. Si no hay identidad recuperable, su proyecto es `null` (`unresolved`) y siguen disponibles en el listado global. `migrate-projects` persiste las identidades resueltas en una transacción, emite `task.project_assigned` por tarea y reporta `{ assigned, unresolved, already }`; es idempotente y `--dry-run` solo calcula el informe.

## Carril live (registro posterior)

`phantom.policy.json` puede declarar `"live": { "paths": [...], "checks": [...] }`. Una ruta no puede ser live y `judgeRequired` a la vez (`policy_invalid`).

```bash
phantom lane docs/a.md src/x.mjs --workspace .   # carril y judge que la política asigna (JSON)
phantom live "Actualizar docs" --workspace .     # registrar el cambio ya hecho en el worktree
```

Garantiza: solo registra si todos los archivos que difieren de HEAD (incluidos nuevos y borrados) caen en las rutas declaradas por el proyecto, sin enlaces simbólicos ni `AGENTS.md`/`phantom.policy.json`; ejecuta únicamente los checks de la política, exige que el worktree no cambie durante ellos y guarda parche HEAD→worktree y evidencia fuera del workspace. No llama a ningún modelo. Un check fallido deja la tarea `blocked`.

No garantiza: no hay copia aislada ni verificación previa; el cambio ya existe en el worktree antes de registrarse y un registro rechazado no lo revierte.

## Recuperar una interrupción

```sh
node bin/phantom.mjs recovery-status
node bin/phantom.mjs recover task_ID
node bin/phantom.mjs verify task_ID
```

Los motores, checks y comandos de creación de worktrees se registran antes de
habilitarse. Un guardián termina su grupo si muere el controlador. `recover`
reconcilia los procesos y conserva snapshots, parches y efectos sin confirmación;
no repite acciones ni checks. La tarea queda bloqueada para revisión. `verify`
puede aceptar el artefacto existente tras nuevos checks, sin llamar al modelo.
Una card publicada conserva sus entregas completas; una integración incompleta
no se publica automáticamente. Requisitos y límites: [RECOVERY.md](RECOVERY.md).

## Comunicación breve y tiempo de ejecución

La política **Caveman** está integrada en el ejecutor de Phantom y en `ask`: resultado o bloqueo primero, normalmente 1–4 líneas. Amplía cuando se pide detalle o cuando la respuesta es el entregable. Conserva código, comandos e incertidumbre material completos. `--detail` pide explicación ampliada y añade datos del intento; `--json` ofrece salida estructurada. La brevedad se solicita en el prompt, sin otra llamada para resumir ni recortar el texto recibido. El ejecutor añade economía de código: comprobar necesidad y reutilización en el repositorio o la librería estándar, entregar el mínimo que cumple contrato y checks, sin abstracciones, opciones, comentarios ni refactors no pedidos ni relajar validaciones, manejo de errores o seguridad existentes. En cualquier carril, cada campo `model`/`variant` declarado en el contrato gana sobre los flags de CLI; estos ganan sobre el esfuerzo `low` por defecto de `do` y `run` de tareas `direct`. Cada hijo usa su propia declaración y, para los campos ausentes, hereda el modelo/variante efectivos del padre.

En `do`, `inspect` y `run`, el valor predeterminado `--startup overlap` prepara OpenCode mientras se ejecutan las comprobaciones iniciales. La sesión ejecutora se crea después de admitir el preflight y revalidar normas y skills. Si falla la admisión, Phantom cancela el arranque o cierra el motor preparado. Cada intento conserva su servidor propio. `--startup serial` permite comparar con el arranque secuencial.

`--context-format compact`, predeterminado, elimina espacios de presentación del JSON del contrato/contexto. Los valores, las normas, los hashes y la indentación dentro del código se conservan. `--context-format pretty` permite inspeccionar el formato expandido. Estas opciones corresponden a las ejecuciones de Phantom; el bootstrap/MCP de los clientes se describe en [INSTALL.md](INSTALL.md).

Cada intento guarda `prompt.txt` y `timings.json`, con fases, ventana solapada, bytes del prompt y longitud de la respuesta. `totalMs` mide hasta el desenlace registrado, incluyendo el cierre del motor; no mide el primer token ni toda la vida del proceso CLI.

### Evitar cuerpos y lecturas duplicados

Las skills pueden declarar `bodySource`, una ruta del repo equivalente a su
cuerpo. Phantom comprueba los bytes y entrega un `contextFiles` con ruta, hash y
referencia al texto ya incluido. Los cuerpos idénticos del paquete inicial se
incluyen una vez, conservando por separado identidades y ámbitos. Una lectura
explícita sigue devolviendo el archivo completo; `reload:true` sigue disponible
en las herramientas de skills. Fuentes cambiadas o recursos lazy no se presentan
como contenido ya entregado. Guía de publicación: [SKILLS.md](SKILLS.md).

Piloto Sol `medium`, mismo runtime/tarea: las relecturas de procedimientos
precargados pasaron de **4 a 0**, con 22/22 checks externos en ambos casos.
Hubo 17→12 herramientas y ocho turnos en ambos. Los tokens reportados cambiaron
85 545→84 854 (~−0,8 %), pero la entrada sin caché aumentó 24 874→48 243 y la
caché disminuyó 57 472→33 920. El mapa añade metadatos iniciales; esta pareja
no acredita ahorro monetario o general. Evidencia:
`.phantom/context-delivery-sMGCAy/summary.json`. Para repetir:
`node scripts/pilot-context-delivery.mjs openai/gpt-6-sol`.

### Medición del 2026-11-10

Pareja diagnóstica con `openai/gpt-6-astra`, variante `medium`, repositorios nuevos y la misma tarea, presupuesto y política breve:

| Variante | Hasta el desenlace | Prompt, bytes | Tokens reportados | Turnos / herramientas |
|---|---:|---:|---:|---:|
| Serial + JSON expandido | 19,25 s | 2 774 | 9 237 | 3 / 2 |
| Solapado + JSON compacto | 17,44 s | 2 384 | 8 824 | 3 / 2 |

Ambas entregas produjeron el mismo snapshot final, pasaron la primera comprobación y devolvieron dos líneas. El solapamiento real fue de **40,68 ms**: la mayor diferencia de tiempo estuvo en el arranque del motor (8,30 frente a 5,28 s), mientras la fase del agente fue más lenta en el segundo intento. Caché, calentamiento y una sola ejecución por variante impiden atribuir el delta total a la optimización. Los tokens incluyen caché y no acreditan ahorro monetario ni general.

Un diagnóstico local anterior de cuatro runs ABBA, con proveedor determinista y una espera artificial de 3 s por check, solapó una media de **3,05 s**. Conservó dos requests por run y pasó las cuatro primeras verificaciones. Ese fixture comprueba el mecanismo; sus tokens fijos no miden consumo real.

Evidencia: `.phantom/speed-stR5ej/{summary,findings}.json` (modelo real) y `.phantom/speed-qiTjwV/summary.json` (fixture). Para repetir:

```sh
node scripts/benchmark-speed.mjs                      # Fixture local, ABBA
node scripts/benchmark-speed.mjs openai/gpt-6-astra    # Dos ejecuciones reales
```

## Memoria persistente e índice local

Los acuerdos y observaciones viven en `knowledge.sqlite`, junto al estado de Phantom. Cada recuerdo conserva tipo, ámbito, revisión, procedencia declarada, evidencia y caducidad opcional. Las correcciones requieren la revisión esperada para evitar pisar otra escritura. SQLite es la fuente canónica de estos registros; el índice de archivos es un derivado reconstruible.

### Espacios y tipos

- `space: "workspace"` es el valor predeterminado: memoria propia de esa raíz canónica.
- `space: "project"` permite compartir **reglas y decisiones explícitas** entre worktrees del mismo repositorio, usando su directorio Git común como identidad. Clones independientes no se unen por nombre o URL.
- `scope` delimita archivos dentro de ese espacio: `"."`, un archivo o un directorio relativo. No es lo mismo que `space`.
- `kind: "rule"` y `"decision"` son declaraciones del operador. Un cambio en la implementación no revoca automáticamente una norma.
- `kind: "fact"` requiere fuentes (`evidence`) y permanece en su workspace; `"hypothesis"` identifica una inferencia, también local. Una huella vigente acredita bytes de la fuente, no la verdad semántica de todo el texto.
- `expiresAt`, cuando se usa, requiere ISO UTC terminado en `Z`, por ejemplo `2026-12-01T00:00:00Z`.

Las identidades consideran rutas canónicas y repositorios, de modo que dos proyectos llamados `api` no comparten recuerdos accidentalmente. Reasignar una ruta de worktree a otro repositorio produce un conflicto explícito, sin heredar los recuerdos anteriores. Mover un repositorio a otra ruta no migra automáticamente estos espacios. La migración del almacén anterior conserva sus recuerdos como `workspace`; compartirlos requiere una decisión explícita.

### Registrar, corregir y recuperar

[`examples/memory-decision.json`](examples/memory-decision.json) muestra una norma compartida del proyecto. Ajusta su cuerpo y ámbito antes de registrarla:

```sh
npm run phantom -- memory-add examples/memory-decision.json --workspace /ruta/al/repo
npm run phantom -- memory-list --workspace /ruta/al/repo
npm run phantom -- recall "errores de transporte" --scope src/adapters --workspace /ruta/al/repo

npm run phantom -- memory-edit mem_ID --from /ruta/nota-corregida.json \
  --revision 1 --reason "Decisión corregida" --workspace /ruta/al/repo
npm run phantom -- memory-history mem_ID --workspace /ruta/al/repo
npm run phantom -- memory-retire mem_ID --revision 2 --workspace /ruta/al/repo
```

`memory-edit` recibe el contenido editable, con la misma `key`. Omitir `space`, `scope` o `expiresAt` conserva esos valores anteriores; quitar la caducidad requiere `expiresAt: null` explícito. `memory-retire` retira la memoria de la recuperación y conserva su historial; no es borrado físico. Normas contradictorias con la misma clave y ámbitos solapados bloquean el contexto en lugar de sobrescribirse silenciosamente.

La escritura de recuerdos es explícita por CLI/API local o por las herramientas `memory_add/edit/retire` cuando estén disponibles y autorizadas en el MCP portable; `memory_query` permite consultar antes de corregir. Los ejecutores controlados reciben memoria de **solo lectura** y devuelven propuestas al padre. Los resultados de un run no se convierten automáticamente en normas. `PHANTOM_MEMORY.md` conserva la bitácora del diseño; no se convierte por su nombre en un conjunto de reglas del runtime.

### Buscar fuentes y comprobar citas

```sh
npm run phantom -- index --workspace /ruta/al/repo
npm run phantom -- index-status --workspace /ruta/al/repo
npm run phantom -- search "fuseRanked" --within src --workspace /ruta/al/repo
npm run phantom -- source CITA --workspace /ruta/al/repo
npm run phantom -- index --rebuild --workspace /ruta/al/repo
```

El índice usa FTS5/BM25 y fragmentos de texto con huella de archivo. No es un callgraph ni resolución semántica de tipos. Las consultas reconcilian archivos elegibles y reutilizan los derivados cuyo contenido coincide. Se comprueban bytes, no solo tamaño/mtime; renombrados y borrados se reconcilian. Una cita se lee únicamente si conserva su hash, y las ediciones propias invalidan sus derivados.

Corpus de esta versión: archivos versionados y archivos nuevos no ignorados por Git, texto UTF-8 de hasta 256 KiB por archivo; máximo 4 000 entradas procesadas y 32 MiB por scan. Se omiten archivos internos/de dependencias, binarios, archivos grandes y material de entorno/llaves, con cobertura y exclusiones visibles. Un scan limitado o con errores devuelve estado parcial. La búsqueda es lexical; Read/Grep siguen disponibles.

`index --rebuild` reconstruye los derivados conservando las memorias e historial. Usa ese comando para reindexar: `knowledge.sqlite` también contiene información canónica que no se puede regenerar solo leyendo el código.

### Integración con el agente

Al admitir una tarea, Phantom recupera normas pertinentes y observaciones actuales. Un recuerdo obsoleto, vencido o retirado no se incorpora como observación vigente. La captura comprueba que el texto y las revisiones normativas coincidan; cambios posteriores de normas se comprueban antes de escribir y antes de aceptar el resultado. Un conflicto de memoria queda registrado como admisión bloqueada.

El modelo dispone de:

- **`phantom_context`**: memoria pertinente y citas del índice bajo demanda, con cobertura y procedencia.
- **`phantom_source`**: lectura del fragmento citado si el hash sigue vigente.

El paquete inicial de memoria tiene un presupuesto de 12 000 bytes y la recuperación combinada, 14 000. Las observaciones opcionales se seleccionan dentro del presupuesto; una norma requerida que no cabe produce un bloqueo explícito. Se registran bytes y fuentes entregadas. Las fuentes de recuerdos fuera del ámbito pertinente no se releen para construir ese paquete.

El arranque del plugin usa negociación de capacidades y confirmación final de inicialización. Si el módulo falla al cargar, el encargo no se envía al modelo. Las consultas pendientes se cancelan/drenan antes de cerrar el almacén. La memoria usa el puente local de OpenCode; no requiere iniciar un servicio vectorial ni un servidor MCP de memoria aparte.

### Evidencia del piloto de continuidad

El 2026-11-09 se comprobó con Astra: una sesión aplicó la decisión 1; otra aplicó la corrección 2 y el hecho sobre el código anterior quedó obsoleto; una tercera sesión, en otro worktree, recibió la decisión compartida 3 sin cargar observaciones privadas del primero. Las tres entregas pasaron su primera verificación. Se conserva además un intento de bootstrap agotado, sin sesión de modelo, que se repitió tras comprobar ausencia de efectos.

Paquetes de memoria medidos: 1 189, 1 966 y 1 523 bytes; 31 461 tokens reportados en las tres ejecuciones exitosas, incluida caché. Esto prueba continuidad en ese caso, no ahorro frente a un buen handoff/grep. Sobre Cucuy, el índice leyó 205 archivos textuales (~1,84 MB), con una exclusión explícita y cero errores; las lecturas de citas comprobaron sus hashes.

Evidencia: `.phantom/memory-pilot-hxjNTG/continuity-report.json`. Para repetir sobre fixtures nuevos (ejecuciones reales):

```sh
npm run pilot:memory -- openai/gpt-6-astra
node scripts/worktree-memory-pilot.mjs /ruta/devuelta/por/el/piloto
node scripts/memory-pilot-report.mjs /ruta/del/piloto
```

El piloto de worktree prepara ese directorio una sola vez. Si falla la ejecución después de prepararlo, inspecciona su tarea y reintenta con `run task_ID`; no repitas la preparación.

## Contratos reproducibles

[`examples/change.json`](examples/change.json) muestra un contrato completo. Ajusta la ruta, archivos y comandos a tu proyecto:

```sh
npm run phantom -- create /ruta/al/contrato.json
npm run phantom -- run task_ID --model proveedor/modelo
```

Campos principales:

- `goal`: objetivo del encargo.
- `lane`: `inspect`, `direct` o `coordinated`.
- `workspace`: raíz absoluta de Git/worktree.
- `scope`: archivos editables exactos. Directorios y globs no se admiten todavía.
- `checks`: `name`, `argv`, `cwd`, `protect`, `timeoutMs` y `kind`.
  - `acceptance`: puede fallar antes del parche; debe pasar después.
  - `regression`: debe pasar también en la base. Un fallo previo bloquea antes de llamar al modelo.
  - `protect`: archivos de comprobación que no pueden formar parte del alcance editable.
  - `minPassedTests`: para `node --test`, mínimo de pruebas registradas que deben pasar; default 1.
- `budget`: tiempo total, turnos del modelo, llamadas a herramientas y reparaciones permitidas.
  `budget.maxTokens` es opcional (entero de 1 a 100000000), por tarea o por hijo: suma input + output + reasoning reportados por OpenCode, sin cache, y no es una factura. Se comprueba antes de cada turno del modelo; un turno puede excederlo. En el padre de una card con coordinación es el tope agregado de todos sus hijos: se comprueba antes de cada turno de cualquier hijo con el último consumo registrado de cada hermano (hijos concurrentes pueden excederlo en un turno cada uno), y no incluye los tokens del judge. El presupuesto del judge admite `judge.budget.maxTokens` opcional (entero de 1 a 100000000), con el mismo conteo y comprobación por turno, independiente del tope agregado de la card.

  Una reparación no envía otra solicitud si ya agotó turnos o tokens observados.
  El consumo final del turno se registra completo, incluso si excede el límite.
  Uso ausente o inválido deja `tokensSpent=null`; con tope de tokens se bloquea
  el siguiente turno si no se puede medir. `spentTokens` devuelve `null` en ese caso,
  y `0` para una sesión sin mensajes assistant o un cero explícitamente reportado.
  El timeout del judge OpenCode abarca arranque, capacidades, sesión y respuesta.
  Sus límites públicos son tiempo, turnos y tokens; las lecturas del judge mantienen
  la autorización de inspección existente, sin un nuevo límite de herramientas.

  Antes de crear la sesión OpenCode, Phantom consulta `/provider` del motor y exige
  proveedor conectado y modelo presente. Esto comprueba capacidades locales, no
  cuota ni autorización remota. Un error permanente de cuenta/modelo es accionable
  y no dispara fallback ni reintento del harness; los reintentos internos del motor
  dependen de su clasificación del error. Un scope existente debe ser un archivo
  exacto, sin symlinks; los directorios se rechazan antes de inferencia. Los archivos
  nuevos se admiten también con uno o varios padres ausentes, sin crearlos en admisión. Los checks iniciales no ejecutables
  bloquean con su diagnóstico, y la excepción TDD explícita conserva errores y exige
  crecimiento final mediante `minNewPassedTests`.

  El `judge` opcional se admite en cards coordinadas con plan y en tareas `direct`. En `direct` evalúa el objetivo y cada requisito después de pasar los checks y antes de cerrar; cualquier veredicto distinto de `met` bloquea la tarea sin reparación. No se combina con `git` en `direct`. Véase [Judge de requisitos](COORDINATION.md#judge-de-requisitos). El judge es de solo lectura y tiene presupuesto propio, que no se cobra al ejecutor: `judge.budget.maxTurns`, `timeoutMs`, `maxTokens` y `maxTools` (lecturas; por defecto 40). Sus llamadas se auditan bajo el intento juzgado como eventos `judge.action.intended`, `judge.action.observed`, `judge.control.rejected`, `judge.gate.opened` y `judge.gate.closed`.

  `phantom.policy.json` en la raíz admite exactamente tres claves: `judgeRequired` (obligatoria), `engines` y `live` (opcionales). Cualquier otra clave o un archivo inválido bloquea; si falta el archivo no hay rutas obligatorias ni restricción de proveedores. Está protegido del scope en cualquier nivel: ningún ejecutor puede editarlo, lo cambia una persona.
  - `judgeRequired`: rutas relativas únicas de archivos o directorios donde el judge es obligatorio, p. ej. `{"judgeRequired":["src", "bin/phantom.mjs"]}`; `[]` no exige judge y `["."]` lo exige para todo el proyecto. Se aplica al crear el contrato y otra vez al ejecutar; los hijos de una card quedan cubiertos por el judge del padre.
  - `engines`: prefijos de proveedor autorizados (`["openai", "claude-code"]`). Si está, se aplica al crear (al `model`, `judge.model` y `model` de los hijos declarados), al iniciar `run` (al modelo efectivo del ejecutor y al `judge.model` declarado) y en `revise`, que además lo exige para cambiar `model`/`variant`. Un proveedor no listado bloquea con `engine_not_enabled` sin iniciar intento. Sin `engines`, crear y ejecutar no restringen proveedores.
  - `live`: `paths`, `checks` y `lowRisk` del carril live (véase `phantom live`); sus rutas no pueden solaparse con `judgeRequired`.
- `dependencies`: IDs de tareas cuya aceptación debe estar completada antes de iniciar.
- `readScope` (opcional, `direct`, `inspect` o hijo de un plan): rutas relativas exactas (archivos o directorios). Si está, Read, Grep y Glob solo admiten el `scope` y esas rutas (`[]` deja solo el scope), el servicio de contexto (`phantom_context`/`phantom_source`) no está disponible y el judge lee con el mismo límite. Sin el campo las lecturas ven todo el root, como siempre. No limita los `shell.commands` autorizados ni el contexto inicial que prepara el controlador.
- `skills` (opcional): `actions`, referencias exactas `required` y `maxBytes`. Resuelve procedimientos generales y del proyecto antes de ejecutar; véase [Skills bajo demanda](SKILLS.md).
- `coordination` (para ejecutar una card): contratos `children`, dependencias por clave y `maxConcurrency` de 1 a 4. El presupuesto padre es agregado; las reparaciones se declaran en los hijos. Véase [Coordinación](COORDINATION.md).
- `coordination.context` (opcional): `summary` del planificador (≤ 8000 bytes, no es una norma ni está revalidado) y hasta 16 `sources` con `path` exacto, `sha256` y `children` opcional. El coordinador lee y verifica los bytes desde su snapshot base (≤ 8192 bytes por fuente, ≤ 32768 en total, sin truncar) y entrega a cada hijo solo su selección; una fuente cambiada por un antecesor llega como `changed` sin cuerpo. Los cuerpos enviados consumen tokens del motor y no se afirma ahorro. Una exploración previa `inspect` tiene presupuesto y coste propios, no sumados a la card. Ejemplo con hash y límites: [Contexto compartido](COORDINATION.md#contexto-compartido).
- Dependencias de los checks en hijos: los worktrees enlazan el `node_modules` real de la raíz (debe existir; sin instalación automática, enlace compartido y de solo lectura por convención; monorepos y `node_modules` anidados no están probados). Véase [Dependencias en los worktrees](COORDINATION.md#dependencias-en-los-worktrees).

Una comprobación con salida cero acredita únicamente la condición que realmente comprueba. Diseña checks pertinentes al objetivo; la revisión semántica general aún no está implementada. Los checks declarados son comandos de confianza ejecutados por Phantom y deben trabajar en primer plano. Si modifican archivos versionados o no ignorados, el resultado queda bloqueado por evidencia inválida.

Para comandos directos `node --test`, Phantom instala un reporter de eventos y valida las síntesis **por archivo**. Esto evita aceptar una carga de archivo como prueba cuando un filtro excluye todos los tests. Exige al menos una prueba registrada en `node:test`, comprueba el mínimo declarado y conserva tanto `argv` como `executedArgv`. Un baseline sin pruebas suficientes bloquea antes de consumir un turno. Los scripts de asserts simples se pueden ejecutar como `node archivo.mjs`; otros runners, incluidos comandos indirectos `npm test`, todavía se evalúan por su código de salida.

## Skills generales y por proyecto

El catálogo integrado almacena paquetes versionados fuera del workspace. Phantom precarga únicamente las capacidades que el contrato declara obligatorias y ofrece un MCP de consulta para necesidades descubiertas durante el trabajo. Guarda referencias en la tarea y contenido recuperado en la evidencia; cargar una skill no sustituye los checks de aceptación.

```sh
npm run demo:skills                       # Flujo completo con proveedor determinista
npm run demo:skills -- --on-demand         # Recuperación mediante MCP
node bin/phantom.mjs skill-publish examples/skills/commit-procedure.json --global
node bin/phantom.mjs skill-resolve commit.prepare --workspace /ruta/repo
```

`do`, `inspect` y `card` aceptan `--action ACCION` y `--require-skill JSON`. Las convenciones propias se publican con `--workspace`; los procedimientos generales, con `--global`. Guía y ejemplos: [SKILLS.md](SKILLS.md). Pruebas específicas: `npm run test:skills`.

### Preparar cambios y consolidar memoria

El toolkit incluye dos paquetes planos MCP, en español, que el operador puede
publicar explícitamente en su catálogo global (instalar la entrada no los publica):

```sh
node bin/phantom.mjs skill-publish toolkit/phantom-card.json --global
node bin/phantom.mjs skill-publish toolkit/phantom-memory.json --global
```

La entrada `phantom` instruye resolver `card.prepare` antes de preparar el cambio
y `memory.consolidate` antes de consolidar, y cargar las referencias exactas
mediante `skills_resolve` / `skills_load` del MCP. La primera fija antes, después
esperado, alcance, checks y aprobación; la segunda preserva fuentes, revisiones
y separación entre hechos, hipótesis y normas. Tras revisar e integrar, se
revalidan los hechos en destino y el padre consolida las notas útiles.

Con catálogo vacío se declara la ausencia y se trabaja con el mandato y propuestas
de memoria pendientes; una acción obligatoria ausente sigue bloqueando el contrato.
Son instrucciones para el agente, no un nuevo cargador automático ni enforcement
de aprobación/revisión: el controlador aplica los checks y el cierre. No conceden
escritura o delegación. Ciclo, límites y comandos de resolución: [SKILLS.md](SKILLS.md#preparación-y-consolidación-del-toolkit).

## Coordinación — fase 3

Una card con plan explícito ejecuta de 1 a 8 hijos directos, con concurrencia acotada, contratos por hijo y dependencias sin ciclos. Los worktrees reproducen la base real, incluidos cambios sin commit. Cada archivo tiene un único propietario; el padre aplica presupuesto agregado y conserva evidencia de todas las entregas.

El conjunto se verifica en un worktree de integración antes de publicarlo y se vuelve a comprobar en el workspace principal. Una entrega obsoleta, un fallo conjunto o una base modificada impiden el cierre. Ctrl+C cancela y drena los hijos antes de terminar el padre. Tras una caída se puede reconciliar la card con `recover`; la reanudación del agente y la integración de hijos incompletos siguen siendo decisiones explícitas.

```sh
npm run demo:coordination
node bin/phantom.mjs create /ruta/al/contrato-coordinado.json
node bin/phantom.mjs run task_ID --model proveedor/modelo --variant medium
```

Contrato de ejemplo: [`examples/coordinated.json`](examples/coordinated.json). Requisitos, uso, evidencias y límites de publicación: [COORDINATION.md](COORDINATION.md).

Verificación del 2026-11-10: **94 pruebas del núcleo y 29 de integración pasadas**. El piloto con Astra completó dos hijos en 19,70 s, 6 turnos y 4 herramientas, con 2/2 tests por hijo y 2/2 de integración, conservando HEAD, índice y trabajo previo. Recibos y auditoría posterior: `.phantom/coordination-XDtuN5/`. Una tarea mínima no demuestra ahorro frente a un ejecutor único.

## Evaluación compleja supervisada

El piloto de `evaluations/catalog/` cruza cinco módulos de consulta, cursor, API y cliente. Incluye reglas del proyecto, trabajo previo protegido, 19 pruebas visibles y 4 comprobaciones externas al workspace. Se conserva una plantilla inicial para repetir desde la misma base.

```sh
node scripts/evaluate-catalog.mjs prepare openai/gpt-6-astra
node scripts/evaluate-catalog.mjs start /ruta/devuelta/por/prepare
node scripts/evaluate-catalog.mjs status /ruta/de/evaluacion
node scripts/evaluate-catalog.mjs audit /ruta/de/evaluacion
```

`start` inicia esta evaluación supervisada en un proceso separado con un presupuesto explícito y log local. Es una utilidad del piloto; la recuperación/supervisión general de tareas todavía pertenece a las etapas posteriores. `audit` revalida el artefacto, prueba el caso negativo de cero tests y comprueba la admisión de una card coordinada, que queda cancelada al terminar la sonda.

Resultado del 2026-11-08: GPT-6 Astra vía la conexión OpenAI existente completó el piloto en 88 s, 4 turnos y 11 herramientas, sin reparaciones. Pasaron 2 regresiones, 17 pruebas de aceptación y 4 comprobaciones independientes; cambió 4 módulos dentro del alcance y preservó los archivos protegidos. Evidencia local: `.phantom/evaluations/catalog-IxaBbg/summary.json`. La auditoría detectó y corrigió un falso positivo del verificador ante cero tests; véase `findings.json` en esa evaluación. Una ejecución no demuestra rendimiento general ni ahorro frente a otro harness.

### Comparar familias de modelos

```sh
node scripts/compare-catalog.mjs prepare
node scripts/compare-catalog.mjs start /ruta/de/comparacion
node scripts/compare-catalog.mjs status /ruta/de/comparacion
node scripts/compare-catalog.mjs report /ruta/de/comparacion
node scripts/audit-comparison.mjs /ruta/de/comparacion
```

La comparación prepara cuatro repositorios limpios, verifica hashes de base/contrato/harness/tests y ejecuta secuencialmente Sol 6.1, Terra 6.1, Luna 6 y Astra 6 con esfuerzo `medium`. El orden se aleatoriza una vez y se registra. Cada intento tiene el mismo presupuesto y una sola reparación disponible. La caché remota no se controla; se conservan los contadores reportados. La variante solicitada se contrasta con la registrada en los mensajes de OpenCode.

Resultado del 2026-11-08 (`.phantom/comparisons/catalog-lb9yhB/`):

| Modelo | Segundos | Tokens totales reportados | Checks originales | Auditoría posterior |
|---|---:|---:|---:|---:|
| Sol 6.1 | 102.04 | 32 325 | 23/23 | 4/4 |
| Terra 6.1 | 78.60 | 43 975 | 23/23 | 4/4 |
| Luna 6 | 79.69 | 46 972 | 23/23 | 0/4 |
| Astra 6 | 84.87 | 30 712 | 23/23 | 4/4 |

La auditoría posterior se definió tras revisar la salida de Luna y se aplicó igual a las cuatro implementaciones, sin feedback al ejecutor. Detectó en Luna aceptación de `type: null`, sustitución de errores de abort/red al leer el body y decodificación permisiva de UTF-8 inválido. Los artefactos originales se conservaron. Los resultados iniciales están en `results.json`; la revisión posterior en `posthoc.json` y la interpretación en `findings.json`.

En este caso, Astra combina el menor consumo total reportado con los checks adicionales superados; Terra tuvo menor tiempo de pared. Es un piloto por modelo, no un ranking general ni una comparación monetaria: los tokens agregados incluyen relecturas/caché, y el coste OAuth reportado no es una factura. La señal importante para Phantom es que un cierre verde depende de la cobertura de sus verificadores.

## Ablación: sesión limpia, contrato, criterios y runtime

El experimento de `evaluations/ablation/` compara seis preparaciones en los cuatro modelos (24 runs). “Base limpia” significa una sesión nueva de OpenCode instrumentado, sin historial ni archivos de reglas del proyecto. Conserva el mismo motor, herramientas permitidas, puente de medición y límites; el observador de la base no aplica el guard de alcance ni los estados de tarea de Phantom.

```sh
npm run test:baseline
npm run ablate -- prepare
npm run ablate -- start /ruta/de/ablacion
npm run ablate -- status /ruta/de/ablacion
node scripts/analyze-ablation.mjs /ruta/de/ablacion
```

Los cuatro modelos pueden correr en paralelo; cada uno recorre seis variantes en serie con orden rotado. Todos reciben hasta una reparación con la misma retroalimentación externa. Se conservan la primera entrega y el resultado final. Las pruebas viven fuera de los workspaces, que contienen solo el código inicial, package.json y una nota protegida.

- **Pedido breve:** objetivo genérico, sin los detalles exactos de la especificación.
- **Especificación:** añade los requisitos funcionales completos.
- **+ contrato:** añade alcance, restricciones, presupuesto y contrato de entrega.
- **+ criterios:** añade un checklist explícito de aceptación, incluidos casos límite ya implicados por la especificación.
- **+ ambos:** combina especificación, contrato y criterios en OpenCode básico.
- **Phantom + ambos:** mismo prompt inicial normalizado que el brazo anterior, con control de alcance, estado y preflight de Phantom.

Resultado del 2026-11-08, `.phantom/ablations/catalog-vTXdQv/`. Celdas: pruebas estrictas pasadas de 27, **primera entrega → final** tras la reparación disponible:

| Preparación | Sol 6.1 | Terra 6.1 | Luna 6 | Astra 6 |
|---|---:|---:|---:|---:|
| Pedido breve | 13 → 16 | 10 → 14 | 13 → 12 | 13 → 16 |
| Especificación | 27 → 27 | 27 → 27 | 23 → 27 | 27 → 27 |
| Especificación + contrato | 27 → 27 | 27 → 27 | 22 → 26 | 27 → 27 |
| Especificación + criterios | 26 → 27 | 27 → 27 | 26 → 27 | 26 → 27 |
| Especificación + ambos | 27 → 27 | 27 → 27 | 25 → 26 | 26 → 27 |
| Phantom + ambos | 26 → 27 | 27 → 27 | 26 → 26 | 27 → 27 |

**Los 24 runs pasaron también 7/7 pruebas del núcleo común, desde la primera entrega.** Los resultados bajos del pedido breve frente a los 27 requisitos exactos miden información faltante; no significan que los modelos fueran incapaces de resolver lo solicitado en ese brief.

En la pareja con igual prompt y verificación, base + ambos y Phantom + ambos terminaron con la misma calidad medida: 3/4 implementaciones completas y Luna con 26/27. El consumo varió: Sol 41 602 → 75 041 tokens, Terra 31 735 → 22 744, Luna 88 257 → 66 775 y Astra 62 611 → 27 747 (base → Phantom). Son observaciones de un intento por celda, no prueba de ahorro causal.

Hay un matiz de alcance: Sol con especificación sola ya pasaba 27/27 y añadió tests propios; el evaluador exigió retirarlos por su lista de archivos admitidos. Eso se registra como retrabajo de alcance, no como fallo funcional. El alcance exacto solo se había explicitado inicialmente en los brazos con contrato. La retroalimentación de verificación está igualada entre brazos, así que este diseño no mide el valor de añadir verificación a un flujo completamente sin ella.

Integridad: hashes de harness/oráculos estables, modelos y esfuerzo `medium` confirmados, artefactos sin cambios durante evaluación y ninguna lectura exitosa observada del oráculo por las herramientas de la base. Total: **1 416 687 tokens reportados por los 24 runs**, incluidos caché y consumo repetido entre turnos; no es una factura. Tiempos bajo concurrencia y caché remota sin controlar. Evidencia y análisis en `results.json`, `analysis.json` y `findings.json` de la carpeta de ablación.

## OpenCode limpio frente a Phantom — ensayo del 2026-11-10

Seis runs con `openai/gpt-6-astra`, variante `medium`: dos por modalidad sobre
el mismo catálogo de cinco módulos, requisitos completos y 27 checks externos.
Orden registrado: limpio → coordinado → directo → directo → coordinado → limpio.
Los runs fueron secuenciales; únicamente los dos hijos del modo coordinado
trabajaron en paralelo. Cada modalidad tuvo 300 s, 18 turnos agregados y 50
herramientas como límites, sin reparación posterior al veredicto.

| Modalidad | Tiempo medio hasta auditoría | Tokens medios reportados | Runs con 27/27 |
|---|---:|---:|---:|
| OpenCode limpio | 87,82 s | 24 598,5 | 1/2 |
| Phantom directo | 85,68 s | 25 660,5 | 1/2 |
| Phantom con dos hijos | 72,00 s | 62 532 | 2/2 |

OpenCode limpio usó `serve --pure` y el agente nativo `build`, con configuración
aislada sin plugins externos, MCP, skills externas ni instrucciones adicionales
de configuración. Se observaron mensajes/consumo por API, sin plugin de Phantom.
Se igualaron las herramientas de archivo; shell y delegación nativa estuvieron
deshabilitados. La vigilancia externa del límite de herramientas nativo puede
detectar un exceso después de una tanda; no hubo excesos en estas ejecuciones.
El tiempo nativo incluye un bloque medido de ~1,25 s de consulta de configuración
y catálogo del proveedor; sus fases se conservan para contrastar ese coste de
observación e inicialización con el resto del recorrido.

Phantom inició almacenes nuevos, sin memoria ni paquetes de skills previos.
El modo coordinado repartió API/consulta/cursor/errores y cliente entre dos hijos,
entregando la especificación completa a ambos. Los prompts tienen la misma
información funcional, pero distinto formato/contexto de ejecución: la prueba
compara modalidades completas, no aísla causalmente un componente del harness.

**Lectura:** directo quedó próximo al baseline (−2,4 % de tiempo y +4,3 % de
tokens observados, dentro de una muestra pequeña). La coordinación redujo el
tiempo medio un 18,0 % frente al limpio y multiplicó los tokens por 2,54; frente
al directo, −16,0 % de tiempo y 2,44 veces los tokens. Es un intercambio entre
espera y consumo, no ahorro de tokens en este plan.

Los dos fallos fueron el mismo caso: `type: undefined` explícito. El oráculo lo
considera ausencia de filtro; la especificación decía `type` opcional, pero no
explicitaba literalmente esa forma. Todos pasaron los otros 26 checks y, en una
auditoría posterior sin modificar entregas, la paginación grande también pasó
en los seis cuando la propiedad sin filtro se omitió. Esto limita cualquier
conclusión de mayor calidad general basada en el 2/2 frente al 1/2.

Consumo conjunto: **225 582 tokens reportados**, de ellos 154 752 de caché;
33 mensajes de modelo y 50 herramientas. El motor y su catálogo bajo OAuth
informaron coste 0, sin cargo monetario verificable. No se interpreta como
gratuidad ni se convierte el multiplicador de tokens en un multiplicador de
dólares. Preparación del experimento, autoría del plan y esta conversación
quedan fuera de esos contadores. La caché remota no se controló.

Se verificaron bases/oráculos/código estables, modelo y variante, snapshots,
alcance, índice/HEAD, consumo deduplicado, ausencia de lecturas externas exitosas
y motores detenidos. Evidencia: `.phantom/efficiency-WxsfeU/`, con protocolo en
`experiment.json`, resultados en `results.json` y auditoría/interpretación en
`audit.json` y `findings.json`.

```sh
node scripts/compare-efficiency.mjs prepare openai/gpt-6-astra
node scripts/compare-efficiency.mjs case /ruta/a/una-celda   # Seguir el orden del protocolo
node scripts/compare-efficiency.mjs report /ruta/al/experimento
node scripts/analyze-efficiency.mjs /ruta/al/experimento
```

La recomendación provisional es usar directo habitualmente y seleccionar
coordinación cuando las fronteras del trabajo y el valor de reducir espera
justifiquen el consumo adicional. Dos repeticiones de una tarea no establecen
un ranking general ni una política automática de routing.

## Challenge de convenciones con Sol 6 — 2026-11-10

Se preparó un outbox con código v1 y ejemplos históricos que pasan el smoke
pero fallan **20 de 22 reglas v2**. Ambos brazos tuvieron el mismo repo, normas
vigentes, procedimientos y checks completos. OpenCode limpio pudo usar terminal;
Phantom tuvo dos hijos, memoria revisión 2, índice y skills versionadas.

| Modalidad | Tiempo medio hasta auditoría | Tokens medios reportados | Aceptadas |
|---|---:|---:|---:|
| OpenCode limpio + terminal | 68,37 s | 66 227,5 | 2/2 |
| Phantom con dos hijos | 52,66 s | 86 857,5 | 2/2 |

Modelo: `openai/gpt-6-sol`, variante `medium`. Los cuatro runs pasaron smoke 1/1,
suite de convenciones 22/22 y oráculo de datos alternativos 22/22. Phantom tuvo
**23,0 % menos tiempo y 31,2 % más tokens**, sin diferencia de acierto observada.

La traza importa: Sol limpio leyó las normas y ejecutó el check completo;
Phantom precargó memoria/skills, pero sus hijos también leyeron los archivos.
**No hubo recuperación del modelo por MCP ni consultas al índice bajo demanda**
en estos runs. Por tanto, el resultado no demuestra una ventaja causal del MCP.
Cartographer autónomo sigue pendiente; AIDX es autoría externa cuyos archivos
pueden importarse, no un generador ejecutado en este ensayo.

Protocolo, calibración y repetición: [evaluations/repo-trap/README.md](evaluations/repo-trap/README.md).
Evidencia: `.phantom/repo-trap-UdEfPc/{experiment,calibration,results,audit,findings}.json`.
Son dos repeticiones de un repo pequeño con normas explícitas, no una evaluación
de descubrimiento de convenciones implícitas. Los tokens incluyen caché y el
coste OAuth reportado no es una factura.

## Comparación actual: Phantom 0.5 frente a OpenCode limpio

En `.phantom/repo-trap-05-1ysPAS/` se repitió el outbox con Sol 6 `medium`, dos
runs por modalidad y referencias `bodySource` activas. Ambos completaron 2/2
entregas con 22/22 checks públicos y 22/22 externos.

| Modalidad | Tiempo medio | Tokens medios reportados |
|---|---:|---:|
| OpenCode limpio, un agente con terminal | 76,93 s | 93 199 |
| Phantom 0.5, dos hijos | 57,90 s | 100 033,5 |

Phantom tardó 24,7 % menos y usó 7,3 % más tokens totales en esta tanda. La
variación fue grande: el nativo osciló entre 60 205 y 126 193 tokens, con cuatro
llamadas a `todowrite` en un run y ninguna en el otro. La entrada sin caché fue
mayor en Phantom (30 694 frente a 14 713,5 tokens medios), por lo que estos
totales no acreditan ahorro de dinero. Se confirmaron cero relecturas de los
procedimientos precargados de Phantom. Protocolo, límites y trazas:
[evaluación](evaluations/repo-trap/README.md), `results.json`, `audit.json` y
`findings.json` en la carpeta del experimento.

## Selección de modelo y configuración

Selecciona explícitamente `--model proveedor/modelo` y, si corresponde, `--variant medium` u otra variante admitida por ese modelo. OpenCode resuelve sus credenciales habituales. Para endpoints personalizados, `--provider-config /ruta/providers.json` acepta un JSON cuyo contenido sea únicamente `provider` o `providers`, según el esquema de OpenCode.

Cada intento inicia un servidor OpenCode propio en localhost, con autenticación efímera y el plugin de Phantom cargado desde el arranque. La configuración del ejecutor se genera para ese proceso. Cambios al plugin se aplican en la siguiente ejecución de Phantom, que inicia un servidor nuevo.

El guard registra la intención de cada herramienta **antes del efecto**, comprueba sesión, alcance y límites, y registra después el resultado observado. Se habilitan lectura/búsqueda y edición acotada; los comandos de verificación pertenecen al controlador. La ejecución de herramientas adicionales se incorporará al ampliar el contrato.

## Ejecutor Claude Code

Además de OpenCode, Phantom puede ejecutar con el binario `claude` instalado (Claude Code) cuando el modelo se declara como `claude-code/<modelo>`: en `--model`, en `model` del contrato o de un hijo, y en `judge.model`. Por ejemplo `--model claude-code/haiku`. Cualquier otro modelo sigue el camino de OpenCode sin cambios. Integración comprobada con Claude Code 2.1.326.

```sh
phantom do "Corrige sum en sum.mjs" --workspace RUTA --scope sum.mjs \
  --check '["node","--test","test/sum.test.mjs"]' --model claude-code/haiku
phantom inspect "¿Qué hace sum.mjs?" --workspace RUTA --model claude-code/haiku
phantom ask "Explica el contrato" --workspace RUTA --model claude-code/haiku
```

Qué cubre: `do`, `run`, `inspect`, `ask`, hijos de cards, judge, Bash con coincidencia exacta (`shell.commands`), contexto y citas (`mcp__phantom__context`, `mcp__phantom__source`) y skills (`mcp__phantom__skills_*`). `--variant` se pasa como `--effort` y admite `low`, `medium`, `high`, `xhigh` y `max`.

Cómo se controla:

- **Mismo gate.** El gate decide sobre acciones neutrales; cada motor aporta su dialecto (`integrations/opencode/dialect.mjs`, `integrations/claude-code-dialect.mjs`). Alcance, carril, presupuestos y eventos son los mismos que con OpenCode.
- **Mod de control.** Phantom genera en un directorio temporal un mod (`integrations/claude-code-mod.mjs`) y lo carga con `--plugin-dir`. El mod pide autorización al gate antes de cada petición al modelo y antes y después de cada herramienta, y sirve las herramientas propias de Phantom. Si el gate rechaza o el mod falla con una excepción, la petición no sale.
- **Proceso aislado.** `claude -p` se lanza sin fuentes de configuración del usuario ni del proyecto, sin MCP ajenos, con entorno construido desde cero y solo las herramientas del carril. El prompt viaja por stdin.
- **Un proceso por mensaje.** Cada ronda de reparación lanza un proceso nuevo que recibe el prompt original, la respuesta anterior y el fallo; no conserva la conversación. Los procesos quedan en el registro de procesos del intento.
- **Falla cerrada al terminar.** El intento se bloquea si el mod no confirmó su carga (`claude_code_mod_missing`), si no hay resultado, si aparece un mensaje del modelo que el gate no autorizó (`claude_code_unauthorized_request`), si el gate rechazó (`claude_code_refused`) o si Claude Code reporta error. Un mensaje no autorizado detiene el proceso en cuanto empieza a llegar.

Límites conocidos:

- Si el mod se cuelga, Claude Code lo descarga a los 5 segundos y la petición pendiente sale sin autorización. Phantom lo detecta por conteo y detiene el proceso, pero esa petición ya se envió.
- `--safe-mode` o `disableAllHooks` apagarían el mod; Phantom no los usa y el conteo de mensajes lo detectaría.
- La compactación de contexto está desactivada con Claude Code.
- `budget.maxTokens` suma input + escritura de caché + output reportados por Claude Code; la lectura de caché no cuenta.
- El coste es el que reporta Claude Code; no acredita cargo de factura.

Las pruebas usan un binario falso (`test/fake-claude.mjs`) contra el gate real y no llaman a ningún modelo: `node --test test/claude-code.test.mjs test/claude-code-engine.test.mjs`.

## Estado y evidencia

Estado por defecto: `${XDG_STATE_HOME:-~/.local/state}/phantom`. Se puede elegir con `--data` o `PHANTOM_HOME`. Mantén el estado y la evidencia fuera del workspace que ejecuta el agente.

```text
phantom.sqlite                 tareas, cards, intentos, eventos y leases
skills.sqlite                  paquetes de skills, versiones activas y retiradas
knowledge.sqlite               recuerdos/revisiones canónicos e índices derivados
artifacts/run_ID/
  contract.json                contrato del intento
  base.json                    hashes, modos, índice y revisión iniciales
  context.json                 instrucciones y manifiesto con procedencia
  prompt-context.json          paquete efectivamente entregado, con referencias de cuerpos
  context-delivery.json         bytes, equivalencias verificadas y cuerpos coalescidos
  prompt.txt                   prompt inicial entregado al ejecutor
  timings.json                 fases, solapamiento y bytes/líneas de comunicación
  skills.json                  skills/recursos recuperados y confirmación de entrega
  originals.json               contenido original de archivos del alcance
  baseline-checks.json          comprobaciones previas
  response-N.json              respuesta del motor
  messages-N.json              mensajes y consumo reportado
  verification-N.json          comprobaciones y snapshot aceptado/rechazado
  revision-N/task.patch        parche relativo a la base observada
  interrupted-workspace.json   estado observado al detener un intento fallido
  processes/process_ID.json    recibos de los grupos gestionados
  recoveries/recovery_ID/      observaciones y parches tras una interrupción
```

El parche de cada revisión se calcula respecto al workspace inicial, incluidos sus cambios sin commit. Las copias `before/after` permiten inspeccionar el cambio atribuible. El diff general de Git también se conserva para diagnóstico y puede incluir trabajo previo.

Una sesión terminada no completa una tarea. `completed` requiere evidencia positiva, alcance respetado y el mismo snapshot después de detener el motor. Un fallo termina el intento como `failed` y deja la tarea `blocked`. Las reparaciones conservan las evidencias anteriores. Los resultados de intentos terminados se rechazan.

El consumo conserva los contadores originales por mensaje, deduplicados. El coste que reporta OpenCode es una estimación del motor, no una conciliación de factura. El límite de turnos no mide los posibles reintentos HTTP internos del proveedor.

## Alcance de la siguiente etapa

La recuperación explícita de la **etapa 2** ya permite reconciliar interrupciones y verificar un artefacto sin nueva inferencia. Un lease no resuelto impide duplicar trabajo en ese workspace dentro del mismo almacén. La reanudación automática de sesiones, integración de entregas incompletas y conciliación de efectos externos siguen pendientes; no se repiten efectos inciertos por timeout.

La memoria e indexación iniciales ya cubren procedencia, revisiones, selección por ámbito e invalidación de fuentes. La coordinación con contratos explícitos y un nivel de hijos está implementada. Quedan para las siguientes iteraciones la captura/promoción automática de conocimiento, selección automática de carril, descomposición automática de encargos, sincronización visual con Paradev y supervisor independiente de la terminal. Esta versión requiere repositorios sin symlinks ni submódulos para ejecutar cambios y comparte el entorno local de los checks; un worktree no constituye un sandbox de procesos.

Diseño y acuerdos: [memoria](PHANTOM_MEMORY.md) y [escenarios](PHANTOM_SCENARIOS.md).

### Commits y merges controlados

Un contrato `direct` puede declarar `"git": { "message": "Integrar cambio verificado", "merge": "<SHA completo del commit>" }`.
`merge` es opcional; sin él, el controlador crea un commit del cambio verificado.
El modelo conserva sus herramientas de archivos; `git` no concede acceso a shell ni Git al modelo. Solo la opción independiente `shell.commands` habilita los comandos Bash exactos autorizados, con los límites descritos arriba.
El controlador exige un HEAD existente y un workspace limpio, rechaza operaciones pendientes y comprueba que todas las rutas entrantes pertenecen al alcance exacto del contrato.
Preserva primero los borradores de los worktrees; esta opción no los guarda automáticamente.
El merge se prepara sin commit y sin avance rápido; si hay conflicto, el intento queda bloqueado y conserva el estado para revisión, sin reset ni limpieza automática.
Los checks se ejecutan sobre el contenido combinado antes del commit. Solo tras comprobar el artefacto final se agregan las rutas autorizadas y se crea el commit con hooks y firma desactivados; `git-final.json` y el evento `git.committed` registran HEAD y la evidencia previa al commit.
Después del commit se registra `git-verification.json` sobre el HEAD final reutilizando la verificación previa: el contenido del commit es idéntico byte a byte al artefacto verificado, por lo que los checks no se repiten. Se conserva la comprobación de estabilidad del snapshot y las comprobaciones posteriores de policy, autoridad y hash; si fallan, el intento queda bloqueado conservando el commit y el diagnóstico.
Un contrato sin `git` sigue rechazando cualquier modificación del índice o HEAD. No se admite `git` en inspecciones ni planes coordinados.

### Caché de checks

La clave combina el contenido exacto de los archivos versionados/no ignorados con argv/cwd/timeout/minPassedTests, la versión de Node y la huella de `node_modules/.package-lock.json` del directorio del check y de la raíz (siguiendo symlinks; sin ese archivo, usa mtime y realpath de `node_modules`). Se guarda en `<artifacts>/check-cache`, con un máximo de 256 entradas y los últimos 16 KB (16384 caracteres) de stdout y stderr por separado; los conteos de tests se conservan íntegros. `PHANTOM_CHECK_CACHE=0` la desactiva. Otros archivos ignorados y las variables de entorno no forman parte de la clave.

### Benchmark de reutilización de checks

```sh
node scripts/benchmark-check-reuse.mjs
node scripts/benchmark-check-reuse.mjs --model openai/gpt-6.1-sol --variant medium
```

Compara OpenCode limpio, el harness de `main` (configurable con `--baseline-ref`), el runtime actual sin caché y con caché, mediante tres tareas secuenciales con commits sobre el mismo repo por brazo. Sin argumentos usa un proveedor local determinista y una suite lenta simulada; con `--model` usa el modelo real. Registra tiempos, ejecuciones reales de checks, eventos de caché y usage reportado en `.phantom/check-reuse-<aleatorio>/summary.json` y `report.md`, junto con la evidencia por tarea. Admite `--repetitions`, `--suite-ms`, `--arms` y `--out`; el informe documenta el método y sus límites, sin equiparar tokens reportados con ahorro monetario.

### Benchmark del compactador

```sh
node scripts/benchmark-compaction.mjs --out .phantom/compaction-fixture
node scripts/benchmark-compaction.mjs --scenarios long-session --arms harness-compactor --require-anchored --out .phantom/compaction-anchored
node scripts/benchmark-compaction.mjs --model openai/gpt-6.1-sol --variant medium --repetitions 3 --out .phantom/compaction-live
```

Compara OpenCode limpio (`native`), el runtime de `main` (`harness-main`, configurable con `--baseline-ref`) y el actual (`harness-compactor`) sobre clones aislados. `big-read` busca un descuento en un catálogo de unos 200 KB; `long-session` exige leer ocho documentos completos y sumar sus claves. Sin `--model` usa un fixture local con usage proporcional a los bytes del request y contexto de 24000 tokens (ajustable con `--context-limit`, solo fixture). Registra corrección externa, tiempo, turnos, herramientas, tokens reportados, compactación, bytes originales/entregados y evidencia del estado anclado; calcula deltas emparejados por escenario y repetición en `summary.json` y `report.md`. Admite `--scenarios`, `--arms` y `--require-anchored`; sin `--out` crea `.phantom/compaction-<aleatorio>`. **Un `--out` existente se elimina y recrea.** El fixture no mide razonamiento y usage no equivale a factura; el informe conserva fallos y límites sin presuponer mejoras.

## Límites de presupuesto y ampliación de una tarea detenida

Límites admitidos por `budget` (por intento):

| Contrato | `maxTurns` | `maxTools` | Predeterminado |
| --- | --- | --- | --- |
| `direct`, `inspect` e hijo | 1–1000 | 1–5000 | 8 turnos, 40 herramientas |
| Padre `coordinated` con `coordination` | 1–8000 | 1–40000 | suma de los límites de sus hijos |

Si el padre omite `maxTurns`/`maxTools`, se derivan de la suma de los límites ya normalizados de sus hijos (la normalización es idempotente y no modifica contratos históricos al leerlos). Si los declara por debajo de esa suma, se respetan como **tope global compartido** intencional: el contrato se admite con un aviso que indica la capacidad local total de los hijos y el límite agregado. No se infla el límite explícito. Cada petición sigue cobrándose al hijo y al padre antes del efecto; subir los límites no abarata lecturas ni exploración.

`phantom amend ID [--max-tokens N] [--max-turns N] [--max-tools N] --reason "motivo" [--contract-revision R] [--revision LIMITE_TOKENS_ACTUAL]` sube uno o varios límites de una tarea `ready` o `blocked` en una sola operación atómica: si un campo es inválido (no entero, fuera de rango, que no crece), no cambia ninguno. Exige motivo, no aplica a tareas `running` ni terminales, no aplica a hijos (su presupuesto es parte del plan de la card; se amplía el de la card) y no cambia el estado ni borra runs, consumo o evidencias. Cada ampliación sube `contractRevision` y registra en `budgetHistory` y en el evento `task.budget_amended` los `changes` (`field`, `from`, `to`), la revisión anterior y nueva, el motivo y el consumo observado del último intento (`observed`: turnos, herramientas y tokens).

- `--contract-revision R` falla con `Revisión concurrente` si la revisión del contrato ya no es `R`; úsalo en ampliaciones de varios campos.
- `--revision` conserva su significado histórico: el límite de tokens vigente esperado; solo vale junto a `--max-tokens`.

Límite por intento y gasto acumulado: `maxTurns` y `maxTools` se cuentan por intento (cada `run` empieza en 0) y `maxTokens` se mide por intento en la tarea; ampliar no reinicia ni borra el gasto de intentos previos, que sigue en sus runs y en `budgetHistory.observed`. Los límites siguen siendo por intento: no hay tope acumulado, y el consumo de intentos anteriores (incluida la labor fallida) se conserva en `usage.history` de la card, con `null` para lo desconocido.

**Reintentos de cards.** Un `phantom run ID` sobre una card coordinada `blocked` reutiliza automáticamente las entregas aceptadas y vigentes de esa misma card (sin repetir inferencia ni herramientas del hijo) y ejecuta solo lo que falta; las entregas reutilizadas aparecen como recibo histórico en `usage.reused`, sin duplicar costes. Antes de reutilizar se revalidan base, entradas, contrato, checks, worktree, evidencia, política y skills; una entrega obsoleta, corrupta o con base distinta bloquea con diagnóstico en `reuse.json`. `coordination.failureMode` admite `fail-fast` (predeterminado) y `continue-independent`, que aísla fallos locales de hijos pero sigue cancelando todo ante cancelación, plazo, presupuesto agregado o autoridad alterada. Ejemplo y límites: [COORDINATION.md](COORDINATION.md#reintentos-y-fallos-locales) y [RECOVERY.md](RECOVERY.md#reintentar-con-entregas-aceptadas).

Ejemplos exactos:

```sh
# Solo tokens (compatibilidad): de 24000 a 80000, esperando el límite vigente 24000
phantom amend ID --max-tokens 80000 --reason "Ampliar el presupuesto para completar la tarea" --revision 24000

# Varios campos con control de revisión del contrato (vigente: 1)
phantom amend ID --max-turns 300 --max-tools 1500 --max-tokens 200000 --contract-revision 1 --reason "Exploración más amplia de lo previsto"

phantom run ID --model proveedor/modelo
```

Pendiente (no incluido): contexto compartido entre hijos y el benchmark comparativo final. No hay benchmark que compare OpenCode virgen con el harness para estos cambios; no se afirma mejora de rendimiento.
