# Phantom

Toolkit local instalable en **Claude Code, Codex y OpenCode**, con ejecución controlada sobre **OpenCode** o **Claude Code** (modelos `claude-code/`) y uso desde la terminal de **Paradev**.

Vive en `packages/harness` del monorepo `phantom-workspace` (paquete `phantom-harness`).

**Estado: prototipo 0.12.0, con recuperación explícita y referencias de contexto verificadas, además de memoria, índice, skills y coordinación de hijos aislados.** Ejecuta conversación, inspección, cambios directos y cards con plan explícito. Phantom conserva la autoridad sobre sus tareas/cards, intentos y aceptación. El núcleo usa JavaScript ESM y SQLite/FTS5 nativo de Node; los esquemas de herramientas de OpenCode usan Zod.

## Instalar en los clientes

Desde la raíz del monorepo (el `package-lock.json` está allí):

```sh
npm ci
npm run package -w phantom-harness
npm install -g --prefix "$HOME/.local" --ignore-scripts ./packages/harness/.phantom/packages/phantom-harness-0.12.0.tgz
phantom install --target all --user
```

Instala un MCP común y una skill de entrada pequeña. Los tres clientes comparten memoria, índice, catálogo y consulta de tareas; los trabajos controlados con `phantom do/run` utilizan OpenCode o, con modelos `claude-code/<modelo>`, Claude Code. También admite `--project`, selección individual de cliente, `--dry-run`, `install-status` y `uninstall`. Reinicia los clientes para cargar la configuración. Guía completa: [INSTALL.md](INSTALL.md).

Por defecto cada sesión de cliente lanza su propio `phantom mcp` por stdio. Con `phantom install --target all --user --transport http`, Claude Code y OpenCode se conectan a **un solo servidor MCP compartido** por instancia (`phantom mcp --http`, solo loopback, puerto 47817, token Bearer en `<data>/mcp-http.token`); Codex sigue en stdio. `phantom mcp-service install|uninstall|status` mantiene ese servidor como servicio systemd de usuario. Detalle: [INSTALL.md](INSTALL.md#mcp-compartido-por-http).

### Activar memoria y workflows en la instalación local existente

```sh
node scripts/deploy-memory-workflows.mjs --apply
```

Actualiza exclusivamente los módulos y archivos toolkit autorizados del paquete
instalado (`~/.local/lib/node_modules/phantom-harness`, o `PHANTOM_INSTALLED`), con un parche aditivo que
conserva conventions. Ejecuta primero sus pruebas y un preflight MCP aislado;
rechaza integraciones parciales, rutas con symlinks y conflictos de versión en
el catálogo global `skills.sqlite` del estado de Phantom (`PHANTOM_HOME`, o
`$XDG_STATE_HOME/phantom`, por defecto `~/.local/state/phantom`) antes de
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

Instala las dependencias una vez desde la raíz del monorepo (`npm ci`). Después, desde `packages/harness`:

```sh
npm run demo
```

Desde la raíz equivale a `npm run demo -w phantom-harness`; `npm run phantom -- …` y `npm run test:harness` también funcionan allí.

La demo crea un repositorio de ensayo dentro de `.phantom/demo-*`, arranca **OpenCode real con un proveedor local determinista**, corrige una suma y ejecuta su comprobación. Conserva la tarea, el parche y la evidencia. No mide la calidad de un modelo comercial ni su coste; el proveedor de pruebas solo se activa en demos/tests explícitos.

Las suites cubren interrupciones reales de procesos y la compatibilidad del paquete instalado en perfiles aislados.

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

Abre una terminal del workspace que quieras usar y ejecuta el `phantom` instalado o, sin instalar, `node /ruta/al/monorepo/packages/harness/bin/phantom.mjs`:

```sh
phantom inspect "Explica cómo se valida la entrada" \
  --workspace "$PWD" --model proveedor/modelo
```

Desde la raíz del monorepo también sirve `npm run phantom -- inspect … --workspace /ruta/al/repo`.

Para un cambio acotado, define los archivos editables y la comprobación que acredita el resultado:

```sh
phantom do "Corrige la suma" --workspace "$PWD" \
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
npm run phantom -- events task_ID --follow
npm run phantom -- cancel task_ID
npm run phantom -- revise task_ID --from contrato.json --revision 1 --reason "Ampliar scope"
```

- `ask`: conversación sin herramientas, sin tarea ni card ejecutiva.
- `inspect`: registro ligero, herramientas de lectura y comprobación de que el workspace no cambió.
- `do`: registro ligero, edición limitada y aceptación mediante checks.
- `card`: contrato de coordinación durable. Con `--plan PLAN.json` y checks del conjunto, `run` ejecuta sus hijos aislados; sin plan conserva un borrador.
- `events --follow`: imprime una línea por evento nuevo, incluidos los de los hijos, hasta que la tarea llega a un estado terminal.
- `cancel`: cancela tareas/cards pendientes o bloqueadas. Durante una ejecución, **Ctrl+C** aborta la sesión y termina su proceso gestionado.
- `revise`: sustituye scope, checks, dependencies, model o variant de una tarea `direct` inactiva. Exige la revisión vigente y un motivo, que quedan auditados. Cambiar `model` o `variant` requiere que su proveedor figure en `engines` de `phantom.policy.json`.

En este prototipo el comando expresa la intención. `phantom route` propone un carril a partir de una petición explícita (ver abajo); no se clasifica la conversación libre.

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
El bloqueo que deja `phantom recover` también los guarda: `cause: "interrupted"` y un `next` que
propone `verify` (intento reconciliado) o `cancel` (intento abandonado), no repetir `recover`.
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
`day|source|model|project|session|status|kind|risk|mode|lane|finalModel|escalated|judge|profile` (`profile` es el perfil
de tarea del contrato, `abstract|spec`, o `classifier` para el run del clasificador; `risk` y `mode` vienen de la
clasificación del contrato, por ejemplo la de `live --risk`; `lane` es el carril del contrato,
`finalModel` el modelo con el que terminó el run y `escalated` es `sí`/`no` según si subió de peldaño;
los runs anteriores al ruteo cuentan como `no` y con `finalModel` = modelo pedido, y las demás
fuentes quedan en `null`). `--since YYYY-MM-DD` es inclusivo y
`--workspace` filtra por la ruta resuelta del proyecto y sus descendientes.

**Costo de lista.** `--models RUTA` (o `<workspace>/phantom.models.json` si se da `--workspace` y el
archivo existe; `--models` tiene prioridad y una ruta ausente es un error) carga la tabla de precios
(`models.*.price` y `prices`, ver `examples/phantom.models.example.json`). Con tabla, cada run de Phantom
lleva `listCost`, tarifado por petición, y filas y tabla de texto añaden `listCost` (USD); sin tabla la
salida es idéntica a la anterior. `listCost` es `null` si algún run del grupo no tiene precio (o no tiene
tokens medibles), y las fuentes distintas de Phantom no se tarifan (`null`): nunca una suma parcial.

**Aislamiento.** `--data` solo elige el estado de Phantom (`phantom.sqlite`). Con el `--source` por
defecto (`all`), OpenCode, Codex y Claude se siguen leyendo de sus rutas habituales en el home
(`~/.local/share/opencode/opencode.db`, `~/.codex/sessions`, `~/.claude/projects`), de modo que
aparecen filas ajenas al almacén (por ejemplo `key: null` en `--by lane` o `--by finalModel`, que son
registros de otras fuentes sin esos campos) y la línea de cuota semanal de Codex. Para limitar el ledger
a un almacén usa `--data X --source phantom`; eso no lee ninguna otra base ni calcula la cuota. Para
conservar otras fuentes pero en rutas propias, usa `--opencode-db`, `--codex-dir` y `--claude-dir`.
Cambiar el valor por defecto se descartó para no alterar el comportamiento existente.

Para medir el ruteo por tarea (no por run) usa `node scripts/analyze-routing.mjs --data X --models
TABLA.json [--workspace RUTA] [--since YYYY-MM-DD] [--json]`: por carril, modelo inicial y modelo
final, informa tareas, aceptadas con intervalo de Wilson al 95%, reparaciones medias, escaladas por
peldaño final, escalados denegados por motivo, rechazos del judge, tokens por clase, costo de lista y
costo por tarea aceptada (incluye intentos fallidos y judge; `null` si falta algún precio) y
tiempo de reloj medio. Lee el almacén en solo lectura.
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

- Una tarea `inspect` registrada (modelo `--planner-model`, por defecto el de `phantom.models.json`, `claude-code/haiku` o, con OpenCode, `--model`; solo lectura,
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
- Motores: `--model`, `--planner-model` y `--judge-model` admiten `claude-code/<modelo>` (Claude Code) y
  `openrouter/<proveedor>/<modelo>` (OpenCode); un id no ejecutable falla antes de planificar. La variante se valida
  por motor: en Claude Code contra `low|medium|high|xhigh|max` al validar la entrada; en OpenCode contra las variantes
  del modelo en `GET /provider` al arrancar el motor (`model_variant_unavailable`). Planificador por omisión: el de
  `phantom.models.json`; si no hay, `claude-code/haiku` con Claude Code o el propio `--model` con OpenCode.
- Límites: comandos explícitos (no hay hook de conversación libre en
  terminales); el ledger no alimenta el routing (sin aprendizaje adaptativo); la planificación consume tokens
  y queda registrada; no establece confianza global; **aceptación no es integración**.

El judge recibe además un resumen estructurado del recibo verificado por el controlador (snapshot y, por
check, `name`, `argv`, `passed`, `exitCode` y conteos de tests si existen), nunca stdout/stderr ni rutas
absolutas de artefactos. Sirve para acreditar que el check declarado corrió; no prueba calidad semántica.
Aplica a nuevas ejecuciones con este código, no a binarios ya instalados ni a runs anteriores.

### Modelos por carril (`phantom.models.json`)

Opcional, en la raíz del workspace junto a `phantom.policy.json` (u otra ruta con `--models ARCHIVO`).
Declara modelos con `tier` y precio, el planificador y, por carril, el ejecutor (o `children` en
`coordinated`) como escalera de peldaños y el judge; ejemplo en
[examples/phantom.models.example.json](examples/phantom.models.example.json). `engines` de la política
sigue acotando qué modelos se pueden pedir.

- Se resuelve **al crear el contrato** (`route`, `do`, `inspect`, `card`, `create`) y se escribe en él: `model`,
  `variant`, `judge.{model,variant}` y `escalation` `{ ladder: [{model, variant, tier}], maxSteps,
  roundsPerStep, on, carry }` (también por hijo). `ladder[0]` coincide con `model`/`variant`. El runtime
  escala dentro del mismo run según `escalation`. `run ID` sobre un contrato sin `model` toma el ejecutor del archivo
  sin reescribir el contrato.
- Precedencia: lo declarado en el contrato se respeta tal cual (sin escalera salvo que la declare);
  `--model`/`--variant` fijan el ejecutor y desactivan la escalera; `--judge-model`/`--judge-variant` y
  `--planner-model`/`--planner-variant` (route) fijan ese rol; después el archivo, con peldaño inicial = máximo
  de `start.complexity` (solo route) y `start.risk` (solo sube).
- El judge nunca es más débil que el ejecutor: el del archivo se eleva; uno fijado por CLI o contrato con
  tier menor se rechaza en la admisión. `judge.variant` inválida para Claude Code se rechaza al admitir.
- Con archivo, `--model` es opcional en `do`/`inspect`/`run`/`route` si el archivo resuelve el carril.
- **Judge ligero** (`lanes.direct.judge.auto: true`): un contrato direct (`do`, o `route` con plan
  `judge: false`) que no trae judge recibe uno con el `model`/`variant` del archivo (elevado si hiciera falta),
  **sin** `requirements` (evalúa solo el `goal`, y `tests` si el parche toca tests) y con `budget` del archivo o,
  por defecto, `{ timeoutMs: 120000, maxTurns: 6, maxTokens: 40000 }`. Nunca sustituye a un judge explícito
  (flags, card, plan) ni al que exige `judgeRequired` de la política. `--model` no lo desactiva; `--no-judge`
  (do/route) lo omite en esa ejecución. Si `escalation.on` incluye `judge_rejected`, su rechazo escala el
  ejecutor como cualquier otro judge. `auto: true` fuera de `direct` se rechaza al cargar el archivo.
- **Judge ligero proporcional** (`auto: { minChangedLines, minFiles }`, por defecto `20` y `3`): el contrato lleva
  `judge.auto` con el umbral y el judge ligero solo corre si el parche final verificado (tras los checks) tiene al menos
  `minChangedLines` líneas cambiadas (añadidas + eliminadas) **o** toca al menos `minFiles` archivos; un parche binario
  siempre se juzga. Por debajo se omite: evento `judge.skipped`, campo `judgeSkipped` en el run y `judge: 'skipped_size'`
  en el ledger. `auto: true` conserva el comportamiento de siempre; `--no-judge` sigue ganando; un judge exigido por
  `judgeRequired` nunca se omite por tamaño, ni se omite si el judge ya rechazó en ese run.
- **Rechazo dirigido** (`lanes.coordinated.judge.retryChildren: true | { maxRounds: 1..2 }`): las cards con judge
  reciben `coordination.retryChildren`; si el judge del conjunto señala hijos concretos, se repiten solo esos con la
  objeción en su prompt y se vuelve a integrar y juzgar (véase COORDINATION.md).
- **Judge en cascada** (`lanes.direct|coordinated.judge.cascade: { first: { model, variant? } }`, `first` de tier <=
  al judge del carril): el contrato lleva `judge.cascade.first` `{ model, variant?, tier }` cuando el judge sale del
  archivo (no con `--judge-model` ni judge explícito, ni en perfil `abstract`). En cada ronda corre primero el judge
  barato; si **aprueba todos** los ítems, ese es el veredicto y el judge del carril no corre. Si deja algo `unmet` o
  `unverifiable`, corre el judge del carril (elevado como siempre) con las objeciones del barato **como datos** y su
  veredicto decide: el bloqueo, la reparación, el escalado y el rechazo dirigido (las objeciones que viajan al hijo
  son las del fuerte) los decide siempre el fuerte. La cascada se salta (corre solo el fuerte) si la política exige
  judge para el alcance (`judgeRequired`, salvo `"judgeRequiredCascade": true` en `phantom.policy.json`), con perfil
  `abstract`, si hay ítem `visual`, si algún tier es desconocido o si el ejecutor que produjo la ronda tiene tier
  mayor que el barato (`executor_above_first`: tras escalar, o en coordinated el hijo más fuerte). Trazabilidad:
  `run.judges[].role` (`first`/`final`) y `cascade` (`saved|confirmed|overturned|skipped`), evento `judge.cascade`,
  archivos `judge-first*.json|txt` y en el ledger `judgeCascade` (conteo por desenlace; `saved` = judges fuertes
  ahorrados, `overturned` = falsos rechazos del barato) y `judgeCost: { first, final }`. Sin `cascade`, nada cambia.
- `create` aplica el archivo igual que `do`/`card` cuando el contrato no declara `model` (ejecutor o cada hijo sin
  `model` propio, judge del carril, judge ligero en direct y `retryChildren`). `run ID` no reescribe un contrato ya
  registrado: si le falta la escalera que declara el archivo, avisa y usa solo el primer peldaño (`revise` la incorpora).
- **Sin archivo nada cambia**: planificador `claude-code/haiku`, `low` en direct, judge = ejecutor y
  `--model` obligatorio donde lo era.

### Perfil de tarea (`profiles.abstract`)

Las tareas abstractas (diseño, UI, dirección abierta: hay que decidir **qué** construir o **cómo** debe verse) arrancan
con un modelo capaz que **decide**; las de especificación cerrada siguen en el barato, que **implementa**. El modelo
capaz no implementa por omisión. El perfil (`abstract|spec`) se decide al crear el contrato por tres vías, en este orden:

1. **Declarado**: `--profile abstract|spec` en `do`, `card`, `create` y `route`, o `"profile"` en el contrato de `create`
   (una contradicción entre ambos se rechaza). Gana siempre y no requiere archivo de modelos.
2. **Señales** (`profiles.abstract.signals`): `spec` si hay algún criterio verificable (un check de aceptación cuyo argv
   no está, exacto, en `genericChecks`; `judge.requirements`/`--require`; o un bloque de código o una línea
   `Interfaz:`/`Criterios:`/`Componentes:`/`Estados:` en el encargo o en el objetivo de un hijo). Si no hay criterios y
   algún archivo del alcance casa con un glob de `scope`, `abstract`. En el resto no deciden. El alcance de UI solo no
   basta: un bug en un `.tsx` con su test es `spec`. Los checks `kind: "regression"` no cuentan como criterio.
   **Amplitud (`signals.breadth: { maxFiles, maxDirs }`, opcional, por defecto 4 y 1)**: lo que hace abstracta una tarea no
   es que sea visual sino cuánto hay que decidir. Con `breadth`, UI sin criterios es `abstract` solo si es amplia: algún
   archivo de UI del alcance no existe en el workspace (se crea algo nuevo), una entrada es un glob o un directorio
   (alcance abierto), el alcance tiene más de `maxFiles` entradas o los archivos de UI abarcan más de `maxDirs`
   directorios. Un retoque acotado de archivos de UI que ya existen **no decide**: pasa al clasificador si está encendido y,
   si no, es `spec` por omisión (`via: "default"`). `profileDecision.reasons` y el evento `profile.decided` nombran la
   regla (`amplitud: crea archivos que no existen en el workspace: …`, `amplitud: retoque acotado de UI (…)`). Sin
   `breadth` el comportamiento es el de antes (UI sin criterios ⇒ `abstract`). La existencia se comprueba contra el
   workspace del comando; sin alcance declarado la señal no ve UI y no decide (lo hace el clasificador). `--profile`
   sigue ganando siempre.
3. **Clasificador** (`profiles.abstract.classifier`, apagado sin el bloque o con `enabled: false`): solo si 1 y 2 no
   deciden. Una tarea `inspect` registrada (solo lectura, sin scope ni checks, `budget` del archivo; por defecto
   `{ timeoutMs: 120000, maxTurns: 3, maxTokens: 20000 }`) con el modelo indicado responde
   `{"abstract": 0..1, "reasons": [...]}`. Su prompt puntúa bajo retocar un componente existente y acotado dentro de un sistema de diseño con tokens, y alto crear pantallas, landings, flujos o componentes nuevos (el sesgo "si dudas, más alto" solo vale para lo que crea). `abstract >= threshold` (por defecto `0.4`) ⇒ abstract. Respuesta inválida,
   error o bloqueo ⇒ abstract. Su run aparece en el ledger (`--by profile` → `classifier`).

Sin declaración ni vía que decida: `spec` con `via: "default"`. **Sin `profiles` en el archivo y sin `--profile` no se
escribe nada**: contratos, eventos y ledger idénticos a los de antes.

Efectos de `abstract`:

- `route`: el planificador es `profiles.abstract.planner` (salvo `--planner-model`) y su prompt le pide una especificación
  cerrada: en `direct`, `spec` (componentes, estados, valores concretos, lo que no cambia) que se añade al `goal` del
  ejecutor como `Especificación: ...`; en `coordinated`, hijos con `interface` y `criteria`. En ambos exige
  `requirements` verificables y fuerza `judge: true`. Los ejecutores siguen la escalera normal del carril.
- Presupuesto del planificador: el 10 % de `--max-tokens` acotado a 40 000 se diseñó para un planificador barato que solo
  emite un plan; uno capaz en perfil abstract lee el sistema de diseño y escribe la especificación. El gate de Claude Code
  cuenta `input + cacheWrite + output` por mensaje (no `cacheRead`) y corta al pedir el siguiente turno con el gasto `>=`
  tope (`Presupuesto de tokens agotado`). Una planificación real con opus/high cortó con 44 128 (10 + 41 804 + 2 314) sin
  haber emitido el plan. `profiles.abstract.planner.budget` (opcional, solo con perfil abstract) sustituye ese reparto:
  `{ "maxTokens": <=400000, "maxTurns"?: <=50, "timeoutMs"?: <=900000 }` (`maxTokens` obligatorio si hay `budget`). El resto
  de `--max-tokens` va a la ejecución; si `maxTokens` + 10 000 (mínimo de ejecución) supera `--max-tokens`, `route` falla
  antes de lanzar nada. Sin `budget`: 30 % de `--max-tokens` con tope 120 000 (nunca menos que el reparto de siempre),
  20 turnos y 600 000 ms (frente a 12 turnos y 300 000 ms). Sin perfil abstract nada cambia (10 %, tope 40 000).
- `profiles.abstract.start: { direct|coordinated|inspect: N }` sube el peldaño inicial del ejecutor (como `start.risk`,
  solo sube; el ejemplo no lo activa). `--model` sigue fijando el ejecutor.
- `do`/`card` no tienen planificador: el ejecutor arranca en el peldaño de `start` (por defecto el barato) y la salida de
  error avisa del perfil, sus razones, el modelo de arranque y recomienda `route`. Nunca lanzan el modelo capaz en silencio.
- Judge: con perfil abstract el judge ligero no lleva umbral (`judge.auto`) y el runtime no lo omite por tamaño aunque el
  contrato lo traiga: un cambio de diseño de cinco líneas también importa. La regla "judge >= ejecutor" no cambia.
- Trazabilidad: el contrato lleva `profile` y `profileDecision` `{ via: declared|signals|classifier|default, reasons,
  score?, classifier?: { taskId, runId, model, outcome: scored|invalid|failed } }`; evento `profile.decided` (EVENTS.md);
  `route` lo añade a su resultado y a `routing.decision` (`profile`, `profileVia`).
- Sin un check `visual` el judge lee el parche y los requisitos, no ve la interfaz renderizada: `create` y `route`
  avisan (`visual_check_missing`, aviso, no error). Véase "Verificación visual".

### Verificación visual (checks `kind: "visual"`)

Un check visual ejecuta un comando del repo que renderiza y escribe PNG; Phantom no renderiza, no compara píxeles ni
conoce frameworks:

```json
{ "name": "Render estado vacío", "kind": "visual", "argv": ["node", "scripts/render.mjs"], "cwd": ".", "timeoutMs": 120000,
  "screenshots": [".phantom-visual/empty-light.png", ".phantom-visual/empty-dark.png"], "baseline": true }
```

- `screenshots`: 1 a 8 rutas exactas relativas al workspace, `.png`, fuera del `scope`, **ignoradas por Git** (si no, el
  run se bloquea antes del ejecutor con `visual_not_ignored`); así no entran en el snapshot, el alcance ni el parche.
  `*.baseline.png` está reservado. Una captura no se declara en dos checks.
- Pasa solo si el comando sale 0 y cada captura existe, es un archivo regular (sin enlaces simbólicos en la ruta), es un
  PNG con cabecera válida, no vacío, de hasta 8 MiB, y sigue ignorada. Si no, falla con `visual_capture: <ruta>: <motivo>`
  y entra en la reparación como cualquier check. Nunca se cachea.
- Evidencia: cada ronda archiva las capturas fuera del workspace en `<artefactos>/<run>/visual/round-N/` (coordinated:
  `visual/integration-N/`) y el recibo lleva `visual.captures: [{ path, bytes, sha256, width, height, artifact }]`.
- `baseline: true`: el preflight ya ejecuta cada check sobre el árbol base; sus capturas se archivan en `visual/base/` y,
  antes del judge, se copian junto a la final como `<nombre>.baseline.png` (solo si esa ruta también está ignorada).
- Judge: con capturas, `judgeItems` añade el ítem `visual` y el prompt lista cada captura (y su base) para que la lea con
  `Read` (Claude Code muestra imágenes), la contraste con objetivo y requisitos y la cite. Antes del judge se comprueba
  que el sha256 de cada captura no cambió. Con capturas, "no puedo ver el render" deja de ser motivo de `unverifiable`.
  Con `readScope`, las capturas entregadas se añaden a las lecturas del judge. En cascada, un judge con ítem `visual`
  va directo al fuerte.
- `route`: `--check` admite, además de un argv, el objeto visual (`kind`, `argv`, `screenshots`, `baseline`, `timeoutMs`, `cwd`, `protect`; sin `name`, que será `check-N`):
  `--check '{"kind":"visual","argv":["node","scripts/render.mjs"],"screenshots":[".phantom-visual/a.png"],"baseline":true,"timeoutMs":120000}'`.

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

### Tests afectados por defecto

Un check `node --test`, `npm test` o `npm run SCRIPT` se marca `affected` por defecto:
solo corren los tests que están en el scope o lo importan de forma transitiva.
`"affected": false` en el check fuerza la suite completa. Un script npm se reduce
solo si es un `node --test` simple, sin `pre`/`post` ni operadores de shell; si no,
corre entero. Ante cualquier duda (scope no analizable, ningún test afectado,
argumentos tras `--`) se conserva el argv completo. Con la suite reducida, el
mínimo de pruebas pasadas exigido es 1. La evidencia registra los archivos
elegidos y el total.

En una card, los hijos corren sus tests reducidos a su scope. La card corre los
checks completos en base, integración y publicación, de modo que la suite entera
corre en la card y base y final se miden con el mismo conjunto de tests.

### Topes de tiempo medidos

`timeoutMs` (default 30 s) es el tope configurado. Con al menos 5 corridas aprobadas
del mismo check en el proyecto, el tope efectivo pasa a ser el p95 de sus duraciones
× 1,5, con un máximo de 30 minutos y nunca por debajo del configurado. Solo las
corridas completas alimentan ese historial. En la verificación final, un timeout se
repite una vez con el doble del tope efectivo; una falla de pruebas se repite una
vez, solo con los archivos fallidos si es seguro. Si pasa al repetir, el check queda
marcado como inestable (`flaky`); si vuelve a fallar, se contrasta con la base y la
entrega no se acepta. El mensaje de fallo indica si el tope fue medido o configurado.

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

`phantom.policy.json` puede declarar `"live": { "paths": [...], "checks": [...], "lowRisk": true }`. Una ruta no puede ser live y `judgeRequired` a la vez (`policy_invalid`). Las claves de la política se describen en [Contratos reproducibles](#contratos-reproducibles).

```bash
phantom lane docs/a.md src/x.mjs --workspace .   # carril y judge que la política asigna (JSON)
phantom live "Actualizar docs" --workspace .     # registrar el cambio ya hecho en el worktree
```

Garantiza: solo registra si todos los archivos que difieren de HEAD (incluidos nuevos y borrados) caen en las rutas declaradas por el proyecto, sin enlaces simbólicos ni `AGENTS.md`/`phantom.policy.json`; ejecuta únicamente los checks de la política, exige que el worktree no cambie durante ellos y guarda parche HEAD→worktree y evidencia fuera del workspace. No llama a ningún modelo. Un check fallido deja la tarea `blocked`.

`--risk` añade una clasificación al registro (`--reason` obligatorio y repetible; `--mode` y `--doc` opcionales), que `ledger --by risk|mode` agrupa después:

- `--risk low`: si la política declara `live.lowRisk: true`, también admite archivos fuera de `live.paths`, salvo los `judgeRequired`. `lane --risk low` muestra ese reparto.
- `--risk medium|high`: exige `--check`, `--require` y `--model`. Ejecuta esos checks y el judge sobre el diff ya hecho, sin ejecutor. Los archivos `judgeRequired` solo se admiten con `high`.

Ceremonia por riesgo y estado de implementación: [RISK_LANES.md](RISK_LANES.md).

**main es compartido.** Si el workspace tiene `main` como rama (checkout principal o worktree enlazado) y hay más de un archivo distinto de HEAD, `phantom live` lo rechaza antes de crear la tarea: «El registro live en main admite un solo archivo; trabaja en tu propio worktree (`git worktree add`) y fusiona a main», con la lista de archivos. Un archivo en main y cualquier número en otras ramas o con HEAD separado se registran igual que antes.

No garantiza: no hay copia aislada ni verificación previa; el cambio ya existe en el worktree antes de registrarse y un registro rechazado no lo revierte.

## Recuperar una interrupción

```sh
phantom recovery-status
phantom recover task_ID
phantom verify task_ID
phantom processes-sweep --dry-run
```

Los motores, checks y comandos de creación de worktrees se registran antes de
habilitarse. Un guardián termina su grupo si muere el controlador. `recover`
reconcilia los procesos y conserva snapshots, parches y efectos sin confirmación;
no repite acciones ni checks. La tarea queda bloqueada para revisión.
`recover --abandon` abandona la recuperación solo si los workspaces activos ya no
existen. `verify` puede aceptar el artefacto existente tras nuevos checks, sin
llamar al modelo; `verify --judge` invoca además al judge cuando el contrato lo exige.
Una card publicada conserva sus entregas completas; una integración incompleta
no se publica automáticamente. Requisitos y límites: [RECOVERY.md](RECOVERY.md).

### Dueños, topes y barrido de procesos

Cada proceso gestionado lleva en su entorno la marca `PHANTOM_OWNER` (directorio de
datos, run y proceso), que heredan sus descendientes. Con systemd de usuario, cada
árbol corre además en un scope propio dentro de `phantom.slice`, con `MemoryMax` y
`CPUWeight`. Valores por defecto: checks 4G y peso 50; motores 3G y 100; comandos de
workspace 1G y 100. `PHANTOM_MEMORY_MAX` y `PHANTOM_CPU_WEIGHT` los cambian para todos;
`PHANTOM_MEMORY_MAX_<TIPO>` y `PHANTOM_CPU_WEIGHT_<TIPO>` (`CHECK`, `ENGINE`,
`WORKSPACE`), para uno. Un Phantom anidado se queda en el scope que ya lo contiene. Sin
systemd, los procesos se lanzan igual que antes, sin scope.

Antes de `run`, `verify` y `live`, Phantom barre los huérfanos de su instancia: procesos
y scopes con su marca cuyo controlador ya no existe o cuyo intento terminó. Nunca
señala un PID cuya identidad cambió y un fallo del barrido solo se avisa.
`PHANTOM_SWEEP=0` lo desactiva. `phantom processes-sweep [--dry-run] [--json]` lo
ejecuta a mano.

`phantom artifacts-prune [--dry-run] [--json]` quita los worktrees de intentos
terminales y conserva parches y evidencia.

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

La escritura de recuerdos es explícita por CLI/API local o por las herramientas `memory_add/edit/retire` cuando estén disponibles y autorizadas en el MCP portable; `memory_query` permite consultar antes de corregir. Los ejecutores controlados reciben memoria de **solo lectura** y devuelven propuestas al padre. Los resultados de un run no se convierten automáticamente en normas. Las decisiones de diseño viven en `docs/adr/`; un documento no se convierte por su nombre en reglas del runtime.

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

## Hooks de Claude Code

El servicio HTTP atiende los hooks `UserPromptSubmit`, `Stop` y `PreToolUse` (matcher `Bash`). La guardia `PreToolUse` (`src/git-guard.mjs`) protege el checkout compartido: cuando el `cwd` del comando (o el de un `cd`/`git -C` previo) está en la rama `main`, deniega estos comandos git, porque descartan trabajo de otras sesiones sin etiquetar:

- `git checkout -- <ruta>` y `git checkout .`
- `git restore` sin `--staged`
- `git reset --hard`
- `git clean` con `-f`/`--force`
- `git stash` y `git stash push` sin `-m`/`--message`

También los detecta tras `&&`, `||`, `;`, `|` y el prefijo `rtk`. La respuesta indica usar un worktree propio (`git worktree add <tmp> HEAD`) o guardar los cambios con `git diff > parche`. Otra rama, HEAD separado, un directorio que no es repositorio o cualquier fallo de la guardia no deniegan. Esta misma regla de main compartido hace que [`phantom live`](#carril-live-registro-posterior) admita un solo archivo en main.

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
- `checks`: `name`, `argv`, `cwd`, `protect`, `timeoutMs`, `kind`, `minPassedTests`, `minNewPassedTests` y `affected` (ver [Tests afectados por defecto](#tests-afectados-por-defecto)).
  - `acceptance`: puede fallar antes del parche; debe pasar después.
  - `regression`: debe pasar también en la base. Un fallo previo bloquea antes de llamar al modelo.
  - `protect`: archivos de comprobación que no pueden formar parte del alcance editable.
  - `minPassedTests`: para `node --test`, mínimo de pruebas registradas que deben pasar; default 1.
- `budget`: tiempo total, turnos del modelo, llamadas a herramientas y reparaciones permitidas.
  `budget.maxTokens` es opcional (entero de 1 a 100000000), por tarea o por hijo: suma input + escritura de caché + output + reasoning reportados por el motor (la lectura de caché no cuenta), con la misma fórmula en OpenCode y en Claude Code (`spentFromTokens` en `src/engine-rules.mjs`), y no es una factura. Se comprueba antes de cada turno del modelo; un turno puede excederlo. En el padre de una card con coordinación es el tope agregado de todos sus hijos: se comprueba antes de cada turno de cualquier hijo con el último consumo registrado de cada hermano (hijos concurrentes pueden excederlo en un turno cada uno), y no incluye los tokens del judge. El presupuesto del judge admite `judge.budget.maxTokens` opcional (entero de 1 a 100000000), con el mismo conteo y comprobación por turno, independiente del tope agregado de la card.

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

Para comandos directos `node --test`, Phantom instala un reporter de eventos y valida las síntesis **por archivo**. Esto evita aceptar una carga de archivo como prueba cuando un filtro excluye todos los tests. Exige al menos una prueba registrada en `node:test`, comprueba el mínimo declarado y conserva tanto `argv` como `executedArgv`. Un baseline sin pruebas suficientes bloquea antes de consumir un turno. Un `npm test` o `npm run SCRIPT` cuyo script es un `node --test` simple se resuelve a ese comando y recibe el mismo trato. Los scripts de asserts simples se pueden ejecutar como `node archivo.mjs`; otros runners y scripts npm no resolubles todavía se evalúan por su código de salida.

## Skills generales y por proyecto

El catálogo integrado almacena paquetes versionados fuera del workspace. Phantom precarga únicamente las capacidades que el contrato declara obligatorias y ofrece un MCP de consulta para necesidades descubiertas durante el trabajo. Guarda referencias en la tarea y contenido recuperado en la evidencia; cargar una skill no sustituye los checks de aceptación.

```sh
npm run demo:skills                       # Flujo completo con proveedor determinista
npm run demo:skills -- --on-demand         # Recuperación mediante MCP
node bin/phantom.mjs skill-publish examples/skills/commit-procedure.json --global
node bin/phantom.mjs skill-resolve commit.prepare --workspace /ruta/repo
```

`do`, `inspect` y `card` aceptan `--action ACCION` y `--require-skill JSON`. Las convenciones propias se publican con `--workspace`; los procedimientos generales, con `--global`. `skill-activate ID --version V` selecciona una versión publicada y `skill-retire ID --version V` la retira y bloquea su uso. Guía y ejemplos: [SKILLS.md](SKILLS.md). Pruebas específicas: `npm run test:skills`.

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

## Pilotos y benchmarks

Las mediciones fechadas (velocidad, memoria, coordinación, ablación, comparaciones con OpenCode limpio) y los benchmarks de caché de checks y compactador están en [reports/pilotos-y-benchmarks.md](reports/pilotos-y-benchmarks.md).

## Selección de modelo y configuración

Selecciona explícitamente `--model proveedor/modelo` y, si corresponde, `--variant medium` u otra variante admitida por ese modelo. OpenCode resuelve sus credenciales habituales. Para endpoints personalizados, `--provider-config /ruta/providers.json` acepta un JSON cuyo contenido sea únicamente `provider` o `providers`, según el esquema de OpenCode.

Cada intento inicia un servidor OpenCode propio en localhost, con autenticación efímera y el plugin de Phantom cargado desde el arranque. La configuración del ejecutor se genera para ese proceso. Cambios al plugin se aplican en la siguiente ejecución de Phantom, que inicia un servidor nuevo.

El guard registra la intención de cada herramienta **antes del efecto**, comprueba sesión, alcance y límites, y registra después el resultado observado. Se habilitan lectura/búsqueda y edición acotada; los comandos de verificación pertenecen al controlador. Bash solo existe con `shell.commands` exactos en un contrato `direct` (ver [Bash opcional](#bash-opcional-en-tareas-direct)).

## Ejecutor Claude Code

Además de OpenCode, Phantom puede ejecutar con el binario `claude` instalado (Claude Code) cuando el modelo se declara como `claude-code/<modelo>`: en `--model`, en `model` del contrato o de un hijo, y en `judge.model`. Por ejemplo `--model claude-code/haiku`. Cualquier otro modelo sigue el camino de OpenCode sin cambios. Integración comprobada con Claude Code 2.1.341 (compactación, `--resume`, `--max-turns` y recorte de lecturas, con una corrida real de haiku el 2026-12-10).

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
- **Un proceso por mensaje, una sesión por intento.** Cada ronda lanza un proceso nuevo, pero la conversación se conserva: la primera ronda crea la sesión nativa con `--session-id` y las siguientes la retoman con `--resume`, así que el modelo conserva lecturas y resultados de herramientas y solo recibe la nueva instrucción. Si una ronda no deja sesión retomable (sin resultado o sin mensaje del modelo), la siguiente empieza otra con el prompt original y la respuesta anterior acotada a 8000 caracteres. El transcript vive en el directorio de configuración de Claude (`~/.claude/projects`, donde están las credenciales) y se borra al parar el motor. Los procesos quedan en el registro de procesos del intento y el gate cuenta los turnos por proceso.
- **Tope de pasos en el motor.** `claude -p` recibe `--max-turns` con los turnos que quedan del presupuesto, además del conteo del gate. Si el motor lo agota primero, el intento se bloquea por presupuesto.
- **Compactación a 140k.** `CLAUDE_CODE_AUTO_COMPACT_WINDOW=140000` (el tope de contexto de Phantom). La petición de resumen no pasa por `turn.step` ni sale en el stream, así que el mod la autoriza aparte: el hook `session.compact` llama a `/compacting` del gate (autoridad y presupuesto de tokens, sin consumir turno; si el gate niega, no se compacta), pasa el estado anclado (objetivo, alcance, checks, archivos editados) como instrucciones al resumidor y lo reinyecta literal como mensaje tras el resumen. Después informa el gasto del resumen con `/compacted`: suma al presupuesto de tokens y aparece en `usage.reports` con `kind: "compaction"`. El run queda con `compacted: true`. El precálculo especulativo de Claude Code se omite para que toda compactación pase por el gate.
- **Salida de lectura acotada.** Como con OpenCode, `Read`, `Grep` y `Glob` entregan al modelo como mucho unos 32 KB: `Read` conserva la cabeza y avisa con el `offset` para seguir; `Grep` con contenido conserva cabeza y cola con un marcador; las listas de archivos se recortan. El gate recibe `delivery` (`originalBytes`, `deliveredBytes`, `truncated`) en `/after`.
- **Comprobación de modelos.** `assertClaudeModels` (en `src/claude-code.mjs`) exige que cada modelo `claude-code/` sea un alias (`haiku`, `sonnet`, `opus`, `fable`, con `[1m]` opcional) o un id completo `claude-*`, y falla con `claude_code_model_unknown` (permanente). No consulta al proveedor: no comprueba acceso ni cuota. Todavía no se llama al arrancar: hay pruebas que ponen un `claude` falso en el PATH con `claude-code/fake`.
- **Errores clasificados.** Un error 401/403/404, de autenticación, permisos o modelo inexistente es permanente (`code: provider_permanent`, sin reintento ni espera de cuota). Un 429 o un límite de uso lleva `statusCode: 429` y lo recoge la cuota. El resto es transitorio.
- **Diagnóstico.** Con `diagnostics` el proceso escribe `--debug-file` en el directorio temporal del intento; su cola se conserva junto al stderr, y el runtime guarda ambos en `artifacts/run_ID/engine-stderr.txt` al parar el motor.
- **Falla cerrada al terminar.** El intento se bloquea si el mod no confirmó su carga (`claude_code_mod_missing`), si no hay resultado, si aparece un mensaje del modelo que el gate no autorizó (`claude_code_unauthorized_request`), si el gate rechazó (`claude_code_refused`) o si Claude Code reporta error. Un mensaje no autorizado detiene el proceso en cuanto empieza a llegar.

Límites conocidos:

- Si el mod se cuelga, Claude Code lo descarga a los 5 segundos y la petición pendiente sale sin autorización. Phantom lo detecta por conteo y detiene el proceso, pero esa petición ya se envió.
- `--safe-mode` o `disableAllHooks` apagarían el mod; Phantom no los usa y el conteo de mensajes lo detectaría.
- Claude Code compacta antes de llegar a la ventana: con ventana 100000 y haiku compactó con unos 64k de contexto (medido el 2026-12-10, Claude Code 2.1.341). Con 140000 el contexto por turno queda por debajo del tope con margen.
- `budget.maxTokens` suma input + escritura de caché + output (+ razonamiento) por petición: es la fórmula única de los dos motores; la lectura de caché no cuenta. Claude Code incluye el razonamiento en `output_tokens` (`output_tokens_details.thinking_tokens` es un desglose), por eso no se suma aparte.
- El coste es el que reporta Claude Code; no acredita cargo de factura.

Las pruebas usan un binario falso (`test/fake-claude.mjs`) contra el gate real y no llaman a ningún modelo: `node --test test/claude-code.test.mjs test/claude-code-engine.test.mjs test/claude-code-mod.test.mjs`.

## OpenCode y OpenRouter: paridad con Claude Code

Con OpenCode el proveedor es OpenRouter (`openrouter/<proveedor>/<modelo>[:etiqueta]`, también `anthropic/claude-*`
u `openai/*-codex`: es facturación por API). Un `claude`/`codex` con proveedor directo sigue sin ser ejecutable en
OpenCode (usaría la suscripción fuera de su cliente). `src/engine-rules.mjs` (puro) guarda la regla
(`executionRoute`), el tope `CONTEXT_CAP = 140000` y la fórmula de tokens.

- **Tope de contexto.** Al arrancar OpenCode, para el ejecutor, cada peldaño de escalado y el judge, Phantom lee los
  límites reales de `~/.cache/opencode/models.json` (`XDG_CACHE_HOME`; otra ruta con `PHANTOM_OPENCODE_MODELS`) y escribe
  `provider.<p>.models.<id>.limit` en la configuración del motor. OpenCode 1.19 compacta cuando el total del último paso
  (input + output + cache) llega a `limit.context − min(limit.output, 32000)` (o a `limit.input − min(20000, …)` si el
  modelo declara `input`); Phantom fija `context = min(real, 140000 + min(output, 32000))` (e `input` análogo) para que
  ese umbral sea 140 000 o menos, sin subir nunca la ventana real y conservando el output real. Un modelo ausente del
  catálogo no se toca y queda en `engine.contextCaps` con el motivo. La compactación conserva objetivo, alcance y
  archivos editados (`integrations/opencode/compaction.mjs`). El umbral de OpenCode cuenta también el output del
  último paso, así que compacta igual o antes que la regla de la app (input + caché).
- **Entorno.** El motor recibe solo una lista blanca (HOME, USER, PATH, locale, TMPDIR, XDG de datos/caché/estado,
  proxies y certificados, `OPENROUTER_API_KEY`, las `OPENCODE_*` del operador salvo las que cambian el contrato o el
  tope) más lo que el llamador pase en `env`. `auth.json` y `opencode.db` siguen en `XDG_DATA_HOME`.
- **Herramientas por carril** (segunda defensa, como `claudeTools`): edición solo en `direct`, nada en `conversation`,
  `bash` solo si el contrato lo autoriza.
- **Variantes.** Sin `--variant`, `direct` usa `low` solo con Claude Code; en OpenCode cada modelo tiene sus variantes
  (muchos ninguna) y se usa la suya. El judge usa solo `judge.variant` declarada o la del modelo, nunca la del ejecutor
  (igual en los dos motores). El orden para elevar variantes es común (`none < minimal < low < medium < high < xhigh < max`);
  una variante sin rango (p. ej. `thinking`) no se compara.
- **Judge visual.** Si el modelo del judge no admite imágenes (`/provider` o el catálogo), el ítem `visual` queda
  `unverifiable` con el motivo y no se le pasan capturas; la cascada ya omite el judge barato con ítems visuales.
- **Límites del proveedor.** Un 429 de OpenRouter bloquea con `rate_limit: … resets at <ISO>` (de `X-RateLimit-Reset` o
  `Retry-After`): `phantom waiting` lo lista con su hora y la cola de cuota lo trata como cuota. La herramienta MCP
  `limits` añade `openrouter` con los 429 de los últimos 7 días en `opencode.db`.
- **Hooks del cliente interactivo.** `phantom opencode-hooks install|uninstall|status` (y `phantom install --target
  opencode --user --transport http`, con `uninstall` e `install-status` simétricos) instala
  `<config de OpenCode>/plugin/phantom-hooks.js`: memoria del repo en el system prompt de la sesión (como
  UserPromptSubmit), guardia de git antes de `bash` (como PreToolUse) y compuerta de consolidación al quedar la sesión
  inactiva (como Stop; manda el resumen de la sesión al servidor y, si pide memoria, se lo dice a la sesión).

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

La memoria e indexación iniciales ya cubren procedencia, revisiones, selección por ámbito e invalidación de fuentes. La coordinación con contratos explícitos y un nivel de hijos está implementada. `phantom route` ya propone carril y, si conviene, un plan coordinado a partir de una petición explícita (modelos `claude-code/*` u `openrouter/*`). Quedan para las siguientes iteraciones la captura/promoción automática de conocimiento, la selección de carril desde conversación libre, la sincronización visual con Paradev, un supervisor independiente de la terminal y un Cartographer semántico autónomo (hoy solo hay inventario e índice lexical). Esta versión requiere repositorios sin symlinks ni submódulos para ejecutar cambios y comparte el entorno local de los checks; un worktree no constituye un sandbox de procesos.

Diseño y acuerdos: [ADR 0013](../../docs/adr/0013-phantom-base-de-implementacion.md), [ADR 0014](../../docs/adr/0014-gobernanza-y-comunicacion-del-agente.md) y [escenarios](PHANTOM_SCENARIOS.md).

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

La clave combina el contenido exacto de los archivos versionados/no ignorados con argv/cwd/timeout/minPassedTests, el scope afectado si el check se reduce, la versión de Node y la huella de `node_modules/.package-lock.json` del directorio del check y de la raíz (siguiendo symlinks; sin ese archivo, usa mtime y realpath de `node_modules`). Se guarda en `<artifacts>/check-cache`, con un máximo de 256 entradas y los últimos 16 KB (16384 caracteres) de stdout y stderr por separado; los conteos de tests se conservan íntegros. `PHANTOM_CHECK_CACHE=0` la desactiva. Otros archivos ignorados y las variables de entorno no forman parte de la clave.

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

No hay benchmark que compare OpenCode virgen con el harness para estos cambios de presupuesto; no se afirma mejora de rendimiento.
