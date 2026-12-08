# Fase 3 — coordinación con contratos explícitos

Phantom ejecuta una card mediante **un nivel de hijos directos**, integra sus
entregas y comprueba el resultado completo. El coordinador es código local; no
añade una llamada de planificación o resumen al modelo. Cada hijo utiliza una
sesión y un servidor OpenCode propios con los controles del carril directo.

## Flujo operativo proporcional

Instrucciones operativas. El routing de carril solo existe vía el comando explícito
`phantom route` (v1, modelos `claude-code/*`; ver README, sección `phantom route`); no hay
hook de conversación libre. Las sesiones correlacionadas siguen pendientes.

1. **Consulta/inspect**: sin escritura.
2. **Direct** para cambios acotados y verificables; los nuevos encargos llevan presupuesto
   explícito (no se modifican los históricos) y los checks se preparan antes de la inferencia.
   Un fallo de check previo a la inferencia no es evidencia de mala elección de modelo.
3. **Exploración acotada** si falta contexto, antes de redactar el contrato.
4. **Coordinated** solo con entregas separables, interfaces declaradas, propietario único por
   archivo, `dependencies` y checks conjuntos. Un cambio complejo y acoplado puede seguir en direct.
5. **Judge** proporcional a los requisitos del cambio, salvo obligatoriedad de la política.
6. **Reintentar** conservando ID e historia y separando fallos de contrato, entorno,
   implementación y presupuesto.
7. **Aceptación** e **integración** son pasos distintos.

## Usar un plan

[`examples/coordinated.json`](examples/coordinated.json) contiene un contrato
completo. Ajusta workspace, objetivos, archivos y checks al proyecto:

```sh
phantom create /ruta/al/contrato-coordinado.json
phantom run task_ID --model openai/gpt-6-astra --variant medium
phantom show task_ID
phantom events task_ID
```

También se puede registrar con `card`, usando `--plan` para el objeto
`coordination` y las opciones habituales de alcance y aceptación:

```sh
phantom card "Integrar API y cliente" --workspace /ruta/al/repo \
  --scope api.mjs --scope client.mjs \
  --check '["node","--test","integration.test.mjs"]' \
  --protect integration.test.mjs --plan /ruta/al/plan.json
```

`budget.maxTokens` es opcional (entero de 1 a 100000000), por tarea o por hijo: cuenta input + output + reasoning reportados por OpenCode, sin cache, y no es una factura. Se comprueba antes de cada turno del modelo; un turno puede excederlo. En el padre de una card con coordinación es el tope agregado de todos sus hijos: se comprueba antes de cada turno de cualquier hijo con el último consumo registrado de cada hermano (hijos concurrentes pueden excederlo en un turno cada uno), y no incluye los tokens del judge.

Un contrato completo permite elegir los límites del padre. Una card sin plan
puede conservarse como borrador; ejecutarla requiere `coordination` y checks del
conjunto. El MCP `tasks(operation: "show")` muestra los hijos y sus estados a
través de la card. La CLI permite inspeccionar también cada tarea hija por ID.

### Forma de `coordination`

- `maxConcurrency`: de 1 a 4 hijos activos; predeterminado 2.
- `failureMode` (opcional): `fail-fast` (predeterminado, conducta histórica) o
  `continue-independent`. Véase [Reintentos y fallos locales](#reintentos-y-fallos-locales).
- `context` (opcional): resumen y fuentes con hash compartidos con los hijos. Véase
  [Contexto compartido](#contexto-compartido).
- `children`: de 1 a 8 contratos, con `key`, `goal`, `scope`, `checks`, `budget`,
  `dependencies`, `skills`, `model` y `variant` opcionales. `goal`, `scope` y checks son necesarios.
- `key`: identificador único con letras minúsculas, números, `_` o `-`, empezando
  por una letra. Las dependencias internas nombran estas claves.
- `dependencies: ["api"]` retrasa ese hijo hasta aceptar la entrega de `api`.
  Recibe los cambios exactos de sus antecesores; las ramas independientes parten
  de la base común. Se rechazan referencias inexistentes y ciclos.
- Cada archivo del alcance del padre pertenece a un solo hijo. Se rechazan
  solapamientos, rutas archivo/directorio incompatibles y edición de checks
  protegidos del padre o de otros hijos.

La interfaz entre unidades debe estar definida en objetivos, fuentes o checks.
El plan es explícito; no hay descomposición automática ni delegación recursiva.
Cada campo `model`/`variant` declarado en el contrato gana sobre los flags de CLI, que ganan sobre el esfuerzo `low` por defecto de direct. Cada hijo usa su propia declaración y, para los campos ausentes, hereda el modelo/variante efectivos del padre.

## Recorrido y autoridad

1. **Base identificada.** Se obtiene un lease del workspace principal y un
   snapshot de HEAD, índice, bytes y modos, incluidos cambios staged, unstaged y
   archivos nuevos no ignorados. Hace falta un commit inicial y un índice sin
   conflictos.
2. **Preflight aislado.** Se crea un worktree de integración sin ejecutar hooks
   de checkout. Su índice privado y archivos reproducen la base observada. Los
   checks iniciales se ejecutan allí: una regresión previa, efectos sobre el
   snapshot o pruebas filtradas a cero bloquean antes de delegar.
3. **Hijos.** Se registran contratos y relaciones padre/intento/hijo antes de
   ejecutarlos. Cada worktree es detached, comparte identidad de proyecto y
   conserva una base verificable. El original queda reservado al coordinador.
4. **Contexto pertinente.** Cada hijo recibe sus propias fuentes y normas del
   proyecto, las normas aplicables del workspace de origen y las referencias de
   sus dependencias. No recibe el historial completo del padre ni observaciones
   privadas de otros workspaces. `phantom_context` también permite recuperar las
   normas heredadas, dentro del presupuesto existente.
5. **Entrega identificada.** El hijo completa su verificación y detiene el motor
   antes de entregar. El padre conserva base, intento, snapshot, cambios, bytes,
   modos y respuesta. Revalida estado, contenido, políticas y versiones de skills
   antes de usar una entrega; una entrega alterada o sustituida bloquea.
6. **Integración.** Los archivos atribuibles se combinan en el worktree privado.
   Pasar checks individuales no completa la card: los checks del padre deben
   pasar sobre el conjunto.
   Los checks de los hijos con `affected: true` corren solo los tests afectados
   por su alcance. Los del padre ignoran `affected` y corren completos, así que
   la base y el conjunto se miden con la misma suite.
7. **Publicación y cierre.** Se exige que la base original siga intacta; se
   registra la intención antes de publicar cada archivo. Se comprueba de nuevo
   el conjunto en el workspace principal, salvo que el contenido publicado y la
   huella de dependencias coincidan con la integración: entonces se reutilizan
   sus resultados y la suite no corre otra vez. El cierre se vincula a su
   snapshot final y a las entregas de todos los hijos.

Los worktrees reproducen archivos Git y nuevos no ignorados. Los archivos
ignorados, como secretos de entorno, no se copian; `node_modules` es la excepción
descrita en [Dependencias en los worktrees](#dependencias-en-los-worktrees). Los
checks deben poder ejecutarse en esos worktrees con sus prerrequisitos resueltos.
Siguen aplicando las restricciones actuales sobre symlinks, submódulos y escritura
de hardlinks. Los comandos declarados son de confianza y comparten el entorno
local: un worktree no es un sandbox de procesos.

## Contexto compartido

`coordination.context` (opcional) evita que cada hijo redescubra las mismas
fuentes. Es un paquete que **el planificador declara** y que el coordinador
verifica y entrega; no es una norma, no amplía el alcance de ningún hijo, no
reemplaza sus instrucciones locales ni prueba que el resumen sea correcto.

```json
{
  "coordination": {
    "maxConcurrency": 2,
    "context": {
      "summary": "La API devuelve { value }; el cliente debe leer value. Hallazgos de una exploración inspect previa (no revalidados).",
      "sources": [
        { "path": "docs/api-notes.md", "sha256": "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824", "children": ["client"] },
        { "path": "docs/shared.md", "sha256": "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824" }
      ]
    },
    "children": [ { "key": "api", "...": "..." }, { "key": "client", "dependencies": ["api"], "...": "..." } ]
  }
}
```

Ambos archivos del ejemplo contienen exactamente `hello` (5 bytes, sin salto de
línea), cuyo SHA-256 es el indicado. Para tus fuentes, calcula el hash con
`sha256sum ruta` (o `node -e "console.log(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(process.argv[1])).digest('hex'))" ruta`).

- `summary` (opcional): texto breve, máximo 8000 bytes. Es contexto del planificador,
  **no** una norma ni evidencia verificada; Phantom no lo revalida semánticamente ni
  genera resúmenes con un modelo.
- `sources` (hasta 16): `path` relativo exacto (sin comodines, `..`, `\`, `.git`,
  `.phantom` ni duplicados), `sha256` obligatorio (64 hexadecimales en minúscula) y
  `children` opcional con keys de hijos existentes. Sin `children`, la fuente se
  entrega a todos; con él, solo a esos hijos. El contrato **nunca incluye el contenido**:
  el coordinador lee los bytes desde su snapshot base.
- Se exige `summary` o al menos una fuente. Campos desconocidos se rechazan. Un contrato
  sin `context` se normaliza igual que antes y normalizar uno ya normalizado no lo cambia.
- Límites: cada cuerpo ≤ 8192 bytes y suma de cuerpos ≤ 32768 bytes. El exceso se rechaza
  con `context_budget_exceeded`; nunca se trunca.

### Preparación y entrega

1. Antes de arrancar hijos (y antes de validar reutilizaciones) el coordinador lee cada
   fuente desde el workspace verificando que figure en el snapshot base (no ignorada), no
   sea un symlink, no sea un archivo de entorno/clave ni `node_modules`, sea texto UTF-8 y su
   SHA-256 coincida con el declarado. Cualquier fallo (`context_source_stale`,
   `context_source_missing`, `context_source_symlink`, `context_source_excluded`,
   `context_budget_exceeded`) bloquea la card antes de crear worktrees y sin enviar cuerpos.
   `phantom create` repite la comprobación en la admisión (`lintContract`).
2. Se persiste `context-manifest.json` en los artefactos del intento: hash del paquete,
   snapshot base, `path`/`sha256`/`bytes`/`children` por fuente y métricas
   (`sources`, `bodyBytes`, `summaryBytes`). No contiene cuerpos.
3. Cada hijo recibe en `delegation.context` solo las fuentes que seleccionó, con
   procedencia (`coordinator_base_snapshot`), hash del manifiesto y los snapshots base/entrada.
   Un hijo no ve las fuentes de sus hermanos que no seleccionó.
4. Si una dependencia legítima ya integrada cambió una fuente antes de arrancar el hijo, esa
   fuente llega como `status: "changed"`, `delivered: false` y sin cuerpo: el texto base no
   se entrega como vigente y el hijo la lee del archivo actual con `Read`. Tampoco se crea
   un alias de archivo vigente para ella.
5. `initialContext` deduplica cuerpos idénticos contra `sources` y skills con referencias
   resolubles (`textRef`, `bodyRef`, `contentRef`), conservando `path`, `sha256`, estado y
   ámbito de cada registro. Los alias en `contextFiles` (`origin: "delegation.context"`) solo
   se crean tras comprobar los bytes contra el worktree del propio hijo. Una referencia
   comparte bytes, no autoridad.
6. El prompt indica que el contexto común es evidencia, que `Read` sigue disponible ante
   cambios, dudas o compactación y que no amplía el alcance ni reemplaza instrucciones locales.
7. Reutilización (fase 2): cualquier cambio del contexto (resumen, fuentes, hashes o
   selección) distingue la card del intento productor y bloquea el reuso con `reuse_invalid`,
   sin tocar las entregas aceptadas. Con el mismo contexto y la misma base, las entregas se
   reutilizan y los hijos pendientes reciben el paquete igual.

**No es gratuito.** Los cuerpos enviados siguen siendo tokens de entrada del motor en cada hijo
que los recibe. `metrics` y el manifiesto miden bytes y fuentes entregadas; no afirman ahorro
de razonamiento ni de tokens. Mide el efecto con tus propios benchmarks.

### Exploración inicial acotada

Para no lanzar cinco exploraciones iguales, explora **una vez** con una tarea `inspect` y
presupuesto propio, y lleva sus hallazgos al plan:

```json
{ "goal": "Mapear dónde se lee `value` y qué contrato asume el cliente; sin cambios.", "lane": "inspect",
  "workspace": "/ruta/al/repo", "budget": { "timeoutMs": 120000, "maxTurns": 12, "maxTools": 40, "maxTokens": 60000 } }
```

Regístrala con `phantom create`, ejecútala con `phantom run`, revisa la respuesta, copia lo útil a `coordination.context.summary` y
declara como `sources` los archivos clave con su hash. Límites: la inspección previa
**consume tokens** y su coste **no se suma automáticamente** a la card coordinada separada;
suma ambos tú mismo. No hay descubrimiento automático ni hijos `inspect` en esta fase.

### Dependencias en los worktrees

`createWorktree` enlaza (symlink) el `node_modules` real del workspace raíz en cada worktree
(hijos e integración). Los checks resuelven allí las dependencias ya instaladas; Phantom no
instala nada ni da al agente un shell para hacerlo.

- `node_modules` debe existir en la raíz del workspace antes de ejecutar; si falta o su
  enlace está roto, el worktree no lo tiene y un check que importe una dependencia falla con
  `ERR_MODULE_NOT_FOUND` en su evidencia: el entorno se diagnostica y no se entrega un falso verde.
- El enlace es **compartido** entre workspaces: no hay aislamiento físico de `node_modules`;
  que sea de solo lectura es una convención, no una barrera.
- **Monorepos con workspaces npm.** Si alguna entrada del `node_modules` raíz (también bajo
  `@scope/`) es un symlink que resuelve dentro del repositorio y fuera del propio `node_modules`
  (p. ej. `phantom-harness -> ../packages/harness`), un único symlink haría que el worktree
  importara el paquete hermano del árbol **original**, sin los cambios de la tarea. En ese caso
  el worktree recibe un `node_modules` **sombra**: directorio real con un symlink por entrada al
  `realpath` del origen, y cada enlace de workspace recreado como enlace relativo que resuelve
  dentro del worktree (solo si el destino existe allí; si no, se omite). `.bin` y los ámbitos con
  enlaces de workspace se materializan un nivel más; el resto de ámbitos se enlaza entero.
  Enlaces rotos se omiten; los que salen del repositorio son dependencias normales.
- La sombra solo se crea si Git ignora `node_modules/` en el worktree (snapshot y estado no
  cambian); si no, se conserva el enlace único. Sin enlaces de workspace el comportamiento es
  idéntico al anterior: un solo symlink. La retirada (`git worktree remove --force` o `rm`
  recursivo) borra la sombra sin seguir sus enlaces: el `node_modules` del origen no se toca.
- Coste medido (createWorktree, mediana de 5): con 5000 paquetes, 200 ámbitos y 1000 entradas
  en `.bin`, ~42 ms sin enlaces de workspace (~27 ms sin `node_modules`) y ~143 ms con sombra.
- No se enlazan `node_modules` anidados por paquete (`apps/x/node_modules`): el worktree solo
  ve el de la raíz. Si el único enlace al repositorio está dentro de `.bin`, no se activa la sombra.
- Está probado con una dependencia real de este proyecto (`jsonc-parser`) en dos hijos
  aislados y en el worktree de integración, y que snapshots, HEAD, índice y el origen no se alteran.

## Presupuesto, skills y cancelación

- `budget.timeoutMs` del padre cubre el intento coordinado; cada hijo conserva
  también su plazo propio. Turnos y herramientas se cargan **atómicamente al hijo
  y al padre antes del efecto**. Dos sesiones no pueden gastar por separado el
  mismo margen agregado.
- Límites: cada hijo admite hasta 1000 turnos y 5000 herramientas; el padre, hasta
  la suma máxima de 8 hijos (8000 turnos, 40000 herramientas). Sin `maxTurns`/
  `maxTools` en el padre se derivan de la suma de los de sus hijos. Un valor
  explícito inferior a esa suma se respeta como **tope compartido** y la admisión
  avisa con la capacidad local total y el límite agregado. Diagnóstico: si un hijo
  se bloquea con `Presupuesto agregado de turns/tools agotado` mientras su límite
  local no se ha agotado, el padre es el cuello de botella; amplía el de la card.
  `Presupuesto local …` indica el límite del propio hijo.
- `phantom amend ID --max-turns N --max-tools N --max-tokens N --reason T
  --contract-revision R` amplía atómicamente la card (no los hijos) mientras esté
  `ready` o `blocked`; solo crece, deja historial con consumo observado y no borra
  runs ni evidencias. Los contadores son por intento: cada `run` empieza en 0 y
  no existe un tope acumulado entre intentos. Reintentar tras ampliar reutiliza las
  entregas aceptadas (véase [Reintentos y fallos locales](#reintentos-y-fallos-locales)).
- Las reparaciones se declaran por hijo. El padre utiliza `maxRepairs: 0`; una
  integración fallida se conserva para revisar el contrato o preparar otro
  intento. Los turnos de reparación de hijos también consumen el presupuesto total.
- Las skills obligatorias del padre se fijan por versión/hash y se incorporan a
  los contratos hijos junto a sus requisitos particulares. El contexto recuperado
  bajo demanda sigue registrado por intento. Retirar una versión o corregir una
  norma aplicable impide continuar con la autoridad anterior.
- Ante fallo de un hijo o **Ctrl+C**, el padre aborta y espera los trabajos activos,
  cancela los hijos todavía pendientes y conserva entregas y diagnósticos. No
  cierra mientras quede un hijo activo o listo por ejecutar.
- El padre agrega contadores y uso reportado, incluyendo hijos fallidos. No hay
  una llamada adicional para redactar el cierre ni routing automático de modelos.
  Los contadores de tokens/caché no equivalen a una factura.

## Reintentos y fallos locales

### Reutilizar entregas aceptadas

`phantom run ID` sobre una card `blocked` con un intento coordinado terminal anterior
reutiliza **automáticamente** las entregas aceptadas y vigentes de **esa misma card**.
Un `run` sin antecedentes se comporta como siempre. No se reutiliza nada de otra
card o workspace. El hijo reutilizado no vuelve a llamar al modelo ni repite
herramientas: sus bytes se reconstruyen desde su worktree, validado bajo el
controlador, no desde el JSON de entrega (que solo se compara para detectar
manipulación y nunca aporta rutas, identidades ni autoridad).

Ejemplo reproducible (el hijo `client` agota el límite agregado del padre):

```sh
# Contrato completo (phantom create): lane coordinated, budget.maxTurns 3 y un plan con api y client, maxConcurrency 1
phantom run ID --model proveedor/modelo      # api aceptado; client bloqueado: "Presupuesto agregado de turns agotado"
phantom amend ID --max-turns 8 --reason "El cliente necesitaba más turnos agregados"
phantom run ID --model proveedor/modelo      # api reutilizado (sin modelo); solo client se ejecuta; checks conjuntos y publicación
```

Antes de crear worktrees o ejecutar, el coordinador valida cada entrega candidata y
escribe `reuse.json` (evento `reuse.validated` o `reuse.rejected`):

- el intento productor pertenece a esta card y partió de la **misma base** actual;
- objetivo, alcance y checks del plan no cambiaron (solo puede cambiar el
  presupuesto del padre: una ampliación con `amend` **no** invalida entregas idénticas);
- el contrato del hijo coincide con el plan aprobado vigente (skills heredadas incluidas);
- la entrada del hijo coincide con la base más las entregas de sus antecesores;
  un dependiente solo se reutiliza si **todos** sus antecesores se reutilizan;
- el worktree sigue en el snapshot aceptado, sin cambios fuera de alcance, enlaces,
  índice ni HEAD; la evidencia aprobada y el crecimiento de tests siguen vigentes;
- la política y las skills actuales siguen coincidiendo con las del hijo.

Un hijo sin entrega aceptada (bloqueado, cancelado, sin `delivery-KEY.json`) es
trabajo pendiente normal. Una entrega **inválida** (worktree o base cambiados,
evidencia corrupta o manipulada, contrato distinto) **bloquea** el intento antes de
ejecutar o publicar, con el diagnóstico en `reuse.json`; no se re-ejecuta en
silencio. Si el intento anterior publicó parcialmente, el reintento también se
bloquea (`reuse_blocked`): usa `recover`/`verify` y revisa el workspace.

El hijo y su run histórico no se modifican. El intento nuevo solo los referencia en
`run.children[].reusedFrom` (`parentRunId` productor, `runId` del hijo,
`previousRunId` y `chain` de intentos que lo arrastraron, también tras dos o más
reintentos) y emite `child.reused`. `recoveryTree`, `recover` y `verify` aceptan árboles mixtos.

### `failureMode`

- `fail-fast` (predeterminado): el primer fallo de un hijo aborta a los hermanos
  activos y cancela los pendientes, como antes. Las entregas ya aceptadas se conservan
  y serán reutilizables.
- `continue-independent`: un fallo **local** terminal de un hijo (implementación,
  checks o límite local propio) marca como `skipped` a sus dependientes (cancelados
  sin ejecutar, motivo `Dependiente no ejecutable: falló X`), deja terminar las ramas
  independientes y conserva cada entrega válida. La card termina `blocked` mientras
  falte cualquier hijo, sin comprobación conjunta ni publicación.
  **Siguen cancelando toda la ejecución**: cancelación, plazo agregado o del hijo,
  presupuesto agregado agotado, autoridad/política/skills o base alteradas, y un hijo
  que falla antes de tener intento propio. La clasificación usa el estado observable
  (store, workspace, contadores), no el texto del error; ante duda se trata como global.

El estado por hijo (`key`, `status`, `reason`, `scope`, `reused`) se publica en los
eventos `child.failed_local`, `child.skipped`, `coordination.failed` y en
`result.childStates` del intento bloqueado.

### Consumo, historial y límites

`run.usage` de un intento coordinado contiene solo lo gastado por **ese** intento
(incluida la labor fallida). Las entregas reutilizadas aparecen en `usage.reused`
como recibo histórico separado y no suman a `reports` ni a `estimatedCost`; los
intentos anteriores de la card, en `usage.history` (turnos, herramientas, tokens,
reportes, coste). Lo desconocido (crash, sin reportes) es `null`, nunca `0`.
Los límites siguen siendo **por intento**; no existe tope acumulado entre intentos
y reutilizar no se acredita como ahorro monetario. El protocolo reproducible que compara OpenCode
virgen con el harness (contexto compartido) y comprueba el reuso sin repetir hijos aceptados está en
[reports/delegation-benchmark.md](reports/delegation-benchmark.md)
(`node scripts/benchmark-delegation.mjs`); sus resultados se producen en cada ejecución, no se
reproducen aquí.

### Limitaciones

- Si cambias el workspace entre intentos (base distinta), las entregas no se
  reutilizan: el reintento se bloquea con `base_changed`. Crea una card nueva si
  quieres partir de la base actual.
- Los worktrees de hijos deben seguir existiendo; limpiar el directorio de evidencia
  los invalida.
- No hay opción para forzar o ignorar la reutilización ni reuso entre cards.

## Judge de requisitos

El judge es opcional y se admite en cards coordinadas con plan y en tareas `direct`.

La política del proyecto puede hacerlo obligatorio mediante `phantom.policy.json` en la raíz, con formato `{"judgeRequired":["src", "bin/phantom.mjs"]}`. `judgeRequired` admite rutas relativas únicas de archivos o directorios: `[]` no exige judge y `["."]` lo exige para todo el proyecto. El archivo admite además `engines` y `live` (rutas y checks del carril live, y `lowRisk`; véase [RISK_LANES.md](RISK_LANES.md)); cualquier otra clave se rechaza. Se comprueba al crear el contrato y de nuevo al ejecutar; los hijos de una card quedan cubiertos por el judge del padre. Sin archivo no hay rutas obligatorias; un archivo inválido bloquea. `phantom.policy.json` está protegido del scope en cualquier nivel: ningún ejecutor puede editarlo, lo cambia una persona.
En `direct` no se combina con `git`. Se activa
con el campo `judge` del contrato completo o con cualquiera de las opciones
`--judge`, `--require` o `--judge-model` de `card`. `--require` es repetible y
añade requisitos explícitos que el judge debe acreditar.

El campo admite `requirements` (hasta 20 textos no vacíos, sin duplicados y de
hasta 2000 caracteres cada uno), `model`, `variant` y `budget`. El presupuesto
del judge admite `timeoutMs` (predeterminado: 180000), `maxTurns`
(predeterminado: 12) y `maxTokens` opcional (entero de 1 a 100000000).
`judge.budget.maxTokens` usa el mismo conteo y comprobación por turno que `budget.maxTokens`,
pero es independiente del tope agregado de la card. Por ejemplo, este campo puede añadirse al contrato:

```json
{
  "judge": {
    "requirements": ["El cliente conserva la compatibilidad con la API"],
    "model": "openai/gpt-6-astra",
    "variant": "medium",
    "budget": { "timeoutMs": 180000, "maxTurns": 12 }
  }
}
```

También se puede registrar desde la CLI:

```sh
phantom card "Integrar API y cliente" --workspace /ruta/al/repo \
  --scope api.mjs --scope client.mjs \
  --check '["node","--test","integration.test.mjs"]' \
  --protect integration.test.mjs --plan /ruta/al/plan.json \
  --require "El cliente conserva la compatibilidad con la API"
```

Se juzgan el objetivo de la card (id `goal`), el objetivo de cada hijo
(`child:CLAVE`) y cada requisito explícito (`req:N`). El judge corre como sesión
de solo lectura sobre el worktree de integración, después de los checks del
conjunto y antes de publicar. Usa el modelo del run salvo que se indique
`judge.model`; elegir un modelo distinto al de los hijos da un juicio más
independiente.

En tareas `direct` se juzgan el objetivo (`goal`) y cada requisito (`req:N`)
sobre el workspace de la tarea, después de pasar los checks y antes de cerrar.
Si el parche toca tests se juzga también su calidad (ítem `tests`). Un veredicto
distinto de `met` abre una ronda de reparación mientras queden `maxRepairs`; un
veredicto inválido se reintenta una vez. En cards coordinadas no hay ítem `tests`,
reparación ni reintento: el padre usa `maxRepairs: 0`.

Cada ítem recibe `met`, `unmet` o `unverifiable`, con evidencia. Cualquier ítem
distinto de `met` bloquea la card sin publicar (`judge_rejected`). También
bloquean un veredicto inválido (`judge_invalid_verdict`), un fallo del judge
(`judge_failed`) o una modificación del workspace por el judge
(`judge_modified_workspace`). La evidencia queda en `judge.json`,
`judge-prompt.txt` y `judge-response.txt`, y en los eventos `judge.started` y
`judge.verdict`.

### Rechazo dirigido (`coordination.retryChildren`)

Opcional: `"coordination": { ..., "retryChildren": { "maxRounds": 1 } }` (1–2, por
defecto 1; requiere `judge`). `phantom.models.json` lo escribe en las cards con
judge si declara `lanes.coordinated.judge.retryChildren: true | { maxRounds }`.
Sin el campo, el rechazo bloquea exactamente como siempre.

Cuando el judge del conjunto rechaza y algún ítem `child:<key>` no es `met`, en
vez de bloquear se repiten **solo esos hijos**, en orden del plan y uno tras otro,
dentro del mismo run y lease del padre:

- Cada hijo señalado vuelve a `ready` (`task.reopened` en el hijo) y corre un
  intento nuevo en su worktree, que conserva su entrega anterior. Su prompt lleva
  la objeción textual del judge sobre ese hijo (`delegation.retry.objection`). La
  nueva entrega se mide contra la entrada original del hijo y sustituye a la
  anterior; el worktree de integración se recrea desde la base, se integra todo,
  se reverifica el conjunto (`integration-checks-N.json`) y se vuelve a juzgar.
- Modelo: la misma regla que direct ante `judge_rejected`. Si al peldaño que
  alcanzó el hijo le quedan rondas (`1 + maxRepairs` en el inicial,
  `roundsPerStep` en uno escalado, contadas en `models` de su intento), se repite
  en ese peldaño; si no y su `escalation.on` incluye `judge_rejected` con subida
  disponible (`maxSteps` cuenta las subidas del intento anterior), sube uno; si
  no, repite en el alcanzado. Sin escalera, el modelo del contrato.
- Los hijos no señalados no se ejecutan y conservan entrega e intento.
- Se bloquea como hoy, con la misma razón `judge_rejected: …`, y se registra
  `coordination.retry_denied` con `reason`: `no_child` (solo `goal`, `req:*` o
  `tests`), `all_children`, `rounds_exhausted` (más de `maxRounds`),
  `budget` (turnos, herramientas, tokens agregados o tiempo del padre agotados),
  `reused_child` (entrega reutilizada de otro intento), `has_dependents` (otro
  hijo partió de su entrega) o `tdd_growth` (checks con `minNewPassedTests`, que no
  se pueden volver a medir sobre la entrega anterior).
- Si la repetición de un hijo no entrega, la card se bloquea con
  `judge_rejected: …; repetición dirigida de <key> sin entrega: <motivo>`.
- Eventos: `child.retry_started` `{ key, taskId, round, previousRunId, model,
  variant, rung, decision: same_rung|next_rung|no_rung|same_model, objection }`,
  `child.retry_settled`, `child.delivery_accepted` con `retry` y `judge.verdict`
  con `retryRound`. El run del padre guarda `childRetries`, `retriedInputs` (para
  reutilizar la entrega repetida en un intento posterior) y `judges` (todos los
  veredictos, con su `usage`); `usage.json` y el ledger suman todos los
  veredictos y todos los intentos del hijo repetido.

`verify` (recuperación) no llama al ejecutor. Reutiliza un veredicto aprobado
vigente para el mismo snapshot; si falta, bloquea con `judge_required`, salvo con
`verify ID --judge [--model P/M]`, que invoca solo al judge (véase [RECOVERY.md](RECOVERY.md)). El judge
complementa a los checks, no los sustituye. Su veredicto es un juicio del modelo,
no una prueba.

## Evidencia y límites operativos

Además de las evidencias habituales de cada hijo, el intento padre guarda:

```text
contract.json, base.json, context.json, originals.json
baseline-checks.json
input-CLAVE.json                 snapshot de entrada y dependencias
delivery-CLAVE.json              intento, snapshot y archivos entregados
integration-checks.json          aceptación del conjunto aislado
judge.json                      veredicto del judge opcional
publication.json                intención o publicación verificada
verification-0.json             checks en el workspace principal; si el contenido publicado y la huella de dependencias
                                coinciden con integration_verification se reutilizan sus resultados (`reusedFrom`,
                                evento `verification.reused`) en lugar de ejecutarlos otra vez
revision-0/task.patch            cambio atribuible a la card
usage.json, timings.json
children/run_ID/                 evidencia completa de cada intento hijo
workspaces/integration/          conjunto ensamblado
workspaces/child-CLAVE/          worktrees de los hijos
engines/CLAVE.sqlite             base de OpenCode por hijo
```

Retención: al cerrar el intento, `workspaces/*` se retira (todo si la card queda
terminal; solo `integration` si queda abierta, para conservar los worktrees de los
hijos reutilizables). Antes de quitar cada worktree se guarda su `workspaces/NOMBRE.patch`;
la evidencia y `task.patch` se conservan, y el evento `worktree.retired` registra el resultado.
`phantom artifacts-prune [--dry-run] [--json]` aplica la misma regla a intentos antiguos
(nunca a intentos activos o desconocidos). No se hacen commits, merges, resets ni limpieza
del trabajo del usuario. La publicación
es por archivo, no una transacción global del filesystem. Si falla después de
publicar parte del cambio, la card queda bloqueada y registra los efectos
observados; no hace un rollback que pueda sobrescribir cambios ajenos. Examina
la evidencia y prepara un contrato actualizado antes de repetir efectos.

Los guardianes detienen sus grupos si se pierde el controlador y `recover`
reconcilia la card y sus hijos. Con systemd, cada motor y check corre además en un
scope con topes de memoria y CPU; `run`, `verify` y `live` barren antes los procesos
huérfanos de la instancia, y `phantom processes-sweep` lo hace a demanda. `verify` puede cerrar un conjunto ya
publicado si todas las entregas completas siguen vigentes. La publicación de
hijos incompletos y la reanudación del modelo no se automatizan; el supervisor
continuo sigue pendiente. Véase [RECOVERY.md](RECOVERY.md).

## Verificar y probar

```sh
npm run test:coordination
npm run demo:coordination                         # Proveedor local determinista
npm run demo:coordination -- --dependent          # Cliente espera la entrega API
npm run demo:coordination -- openai/gpt-6-astra    # Dos hijos con modelo real
```

La demo prepara un repositorio de ensayo y conserva un `summary.json` con ambos
intentos, checks y consumo. Es un piloto del mecanismo, no un benchmark de ahorro
frente a un ejecutor único ni prueba de recuperación tras un crash.

### Evidencia

El 2026-11-10 un piloto con dos hijos API/cliente en paralelo pasó sus checks
individuales y conjuntos, aislado y publicado, conservando HEAD, índice y trabajo
previo. Sus recibos no se conservan en este repositorio.

La comparación con un único ejecutor y la adopción en un proyecto real más
amplio siguen pendientes; estos datos no establecen ahorro de tokens o latencia.
