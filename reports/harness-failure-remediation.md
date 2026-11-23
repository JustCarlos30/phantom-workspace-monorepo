# Remediación de fallos del harness y exactitud del ledger

## Estado y procedencia

**Estado previo a la revalidación de este cierre: baseline conocido rojo; cambios
implementados, aceptación final pendiente del controlador.** El mandato aporta la
extracción externa completa de `verification-3.json` del intento
`task_8be38ef6-224a-4b12-a77e-f104de55df04/run_23e6fb61-03a4-4bd1-bc06-ab07ee5a7396`,
continuación del encargo `f89487d4-c9bd-4725-8c14-39387cb72a23`:

- Check focalizado: **190/192 pasadas**, dos fallos en `test/runtime.test.mjs`.
- `npm test` completo: **585/587 pasadas**, los mismos dos fallos.
- Benchmark comparativo fixture: **passed**. El handoff no aporta métricas con las
  que cuantificar una mejora.

Los dos diagnósticos concretos son la expectativa `insufficient_passing_tests`
frente a `missing_test_report` en el baseline TDD (línea 250 del artefacto previo),
y la expectativa `run.tokensSpent=13` frente a `null` tras agotar el tope 10
(línea 272 previa). Esta evidencia sustituye las incertidumbres del informe
anterior, no el resultado histórico fallido ni sus checks `regression`.
Los checks del cierre actual son `acceptance`; se añade coordinación a la suite
focalizada y se exige verde completo, conservando argv y mínimos restantes.

La evidencia anterior fue proporcionada por el controlador externo en el mandato;
este ejecutor no ejecutó shell, tests, proveedores ni benchmark. Las nuevas
aserciones son regresiones codificadas, aún sin recibo posterior a estos cambios.
El historial siguiente conserva los recibos parciales y las limitaciones que
motivaron el bloqueo por reparaciones agotadas.

### Historial: reparación 1/3

La lectura del guardián y de `check` identifica un supuesto incorrecto en el fixture
de ejecutable ausente: `receipt.error` se devuelve como `process_guard: ... ENOENT`
y tiene un diagnóstico prioritario específico en preflight. Se corrige la aserción
para exigir ese error exacto, conservar su evidencia y mantener cero sesiones/turnos.
Se añade un timeout real de aceptación para ejercitar por separado el nuevo rechazo
de infraestructura sin depender de la rama prioritaria del guardián.

En esa reparación el fixture TDD pasó a usar un archivo existente sin pruebas
registradas, suponiendo conteos observables de cero y error
`insufficient_passing_tests`. La extracción externa posterior contradijo ese
supuesto: Node puede omitir el resumen por archivo y el diagnóstico honesto es
`missing_test_report`, sin conteos. El cambio evitaba depender del diagnóstico de
un archivo inexistente, pero no resolvía esa ausencia de evidencia. El primer
recibo parcial indicaba 188/190 pasadas; la revalidación posterior, 189/191 pasadas
y dos fallos de runtime, sin sus eventos en la salida entregada al ejecutor.

### Historial: reparación 2/3, bloqueo de diagnóstico

El segundo recibo conserva únicamente el comienzo del stdout, anterior a runtime.
No contiene los dos eventos `test:fail`, nombres, errores, valores actual/expected ni
stacks. Los conteos no permiten saber si son los mismos fallos del primer recibo o
cuáles de los fixtures fallan. No se atribuye mejora ni corrección de un fallo
concreto a partir de la diferencia de totales.

En aquel punto se solicitó que el controlador entregase los dos eventos
`test:fail` de `test/runtime.test.mjs`, incluidos `data.name` y `data.details.error` completos,
o un artefacto de esa verificación que pueda leerse dentro del ámbito autorizado.
Se registró el resultado observado y la siguiente corrección de código quedó
bloqueada por falta de ese diagnóstico, ahora aportado en el handoff.

### Historial: reparación 3/3, diagnóstico truncado corregido en el runtime del repositorio

El tercer recibo vuelve a mostrar 189/191 pasadas y dos fallos de runtime, sin los
eventos de fallo. Esa repetición no permite identificar las dos aserciones fallidas.
Sí se confirmó por lectura otro defecto reproducible: el prompt de reparación usaba
`JSON.stringify(results.filter(...)).slice(0, 16000)`. Un stdout de pruebas pasadas
podía ocupar todo el fragmento y ocultar los eventos `test:fail` posteriores.

Se extraen primero los eventos `test:fail` del reporter controlado y se anteponen,
con nombres, errores, argv y conteos, a las colas acotadas de stdout/stderr. Se
conserva el límite de 16000 caracteres del cuerpo y la evidencia completa original
que guarda runtime. No se interpretan como fallos los JSON anidados en eventos
`test:stdout`. Si los propios diagnósticos exceden el límite todavía pueden
truncarse: el artefacto completo sigue siendo la fuente de evidencia.

La nueva regresión de `test/runtime.test.mjs` construye más de 16000 caracteres de
pruebas pasadas antes de dos fallos, demuestra que el formato anterior los oculta y
exige que el nuevo conserve los dos errores completos, conteos, un fallo adicional
de comando y los resultados originales intactos. La extracción externa posterior
registró 190/192 pasadas con los dos fallos concretos indicados arriba. La corrección
del feedback estructurado en `repairPrompt` afecta al runtime de este repositorio: no
actualiza el runtime instalado que produjo los recibos. En aquel intento el
diagnóstico siguió bloqueado; este cierre utiliza el feedback concreto del handoff.

### Cierre acotado actual: correcciones pendientes implementadas

1. **TDD sin reporte por archivo:** el fixture conserva el archivo vacío y admite
   los dos diagnósticos honestos: `missing_test_report` exige ausencia de `counts`;
   `insufficient_passing_tests` exige cero pasadas observadas. No se sintetizan
   resúmenes ni se cuenta el wrapper del archivo. Se exige baseline TDD explícito,
   baseline fallido, una ronda y rechazo final sin pruebas nuevas, conservando el
   error y `minNewPassedTests:1`. El cero de referencia de crecimiento autorizado
   por TDD no se presenta como un conteo medido cuando falta el reporte.
2. **Consumo completo del último turno:** en el `catch` de runtime se abortaba
   `bootstrapAbort` antes de recuperar mensajes. Esa señal también gobierna el
   proceso del motor mediante el tracker, por lo que la recuperación podía fallar
   y sobrescribir 13 con `null`. Ahora se cancela inmediatamente un arranque sin
   sesión; con sesión se solicita abort de inferencia y se recupera el uso antes
   de cancelar el proceso. `Store.active` admite la fase `verifying` y
   `Store.chargeTokens` persiste el valor completo sin aplicar un clamp al tope;
   no requieren modificación. La regresión exige 13 = input 10 + output 2 +
   reasoning 1 tanto en Store como en los reports y mensajes recuperados, sin
   `usage.unavailable`, una sola solicitud y una sola inferencia. El fixture TDD
   también exige conservar 13 al recuperar desde la fase `verifying`. Los fixtures de
   uso ausente y recuperación HTTP 503 siguen exigiendo `tokensSpent:null`.
3. **Sesión del judge coordinado:** `run.judge.sessionId` recibe el mismo ID
   explícito o `null` que `judge.json`, coherente con direct. Tres casos en
   `test/coordination.test.mjs` cubren veredicto aceptado con ID, aceptado sin ID y
   rechazado con ID. Exigen persistencia coherente, un solo rollup de usage del
   judge y conservación del rechazo antes de publicar. No se infieren IDs de
   messageId, modelo, tiempo ni texto.

Por lectura se revisaron los caminos de medición, fase y persistencia y sus tests
de límites locales/agregados; los tests declarados conservan los rechazos de
reporters/filtros, mínimos, crecimiento, checks mutantes, ausencia de cambio,
regresión previa, scope directorio/symlink y errores de capacidad/autorización.
La clasificación siguiente describe implementación y fixtures existentes; los
resultados observados son únicamente los del handoff anterior a este cierre.

Los conteos del handoff `f89487d4-c9bd-4725-8c14-39387cb72a23` son categorías
históricas proporcionadas por el mandato. No se inspeccionaron transcripts privados
ni se reclasificó cada run histórico. Un conteo no demuestra un bug, ni las pruebas
sintéticas acreditan cobertura universal de ese historial.

## Clasificación por categoría

| Categoría histórica | Clasificación y evidencia de implementación | Antes → después / reproducción sintética |
| --- | --- | --- |
| 36: checks insuficientes, reporters, filtros | **Guardia correcta** para el reporter controlado y los mínimos. **Bug corregido** en preflight de errores de ejecución de checks de aceptación. | `checkedArgv` conserva argv declarado y sustituye reporters/destinos; `testEvidence` cuenta pruebas por archivo, sin wrappers vacíos. Se conservan rechazo de cero pruebas, mínimo insuficiente y reporte inválido. Antes, errores de spawn/timeout de aceptación podían llegar al modelo; ahora los errores de infraestructura bloquean antes de sesión con nombre y diagnóstico en `baseline-checks.json`. `test/checks.test.mjs`: filtros, mínimos, reporters/destinos y TDD; `test/runtime.test.mjs`: aceptación no ejecutable y cero pruebas. |
| 34: verificación tras reparaciones | **Guardia correcta**, sin rebajar aceptación. **Bug corregido**: evitar el POST de otra ronda con presupuesto ya agotado. | Cada ronda vuelve a verificar, compara snapshots y exige crecimiento declarado. El margen `maxRepairs` no concede turnos/tokens adicionales. Fixtures `turns`, `tokens`, `unknown` de `test/runtime.test.mjs` esperan una sola solicitud y conservan el exceso del último turno. `test/checks.test.mjs` mantiene base 3 → final 4 rechazado / final 5 aceptado con mínimo de crecimiento 2. Un fallo final de producto sigue bloqueando. |
| 30: sin cambio atribuible | **Guardia correcta**. | Se conserva la condición de cambio para aceptación direct y el diagnóstico de ausencia de cambio. Fixture `no-change` termina bloqueado aunque el motor entregue texto; no hay reparación automática de una entrega sin cambios. |
| 23: presupuestos | **Guardias correctas** en `Store.consume` para turnos/tools/tiempo y `chargeTokens` para límites locales/agregados. **Bugs corregidos** en consumo desconocido, registro final, ronda adicional y timeout del judge. | Antes, `spentTokens` convertía uso ausente/inválido en cero; ahora devuelve `null` y la medición con tope falla cerrada. Se conserva input + output + reasoning, sin caché, truncado/clamp histórico de valores finitos. El consumo final se registra sin recortarlo al tope; 13 con límite 10 permanece 13. Los rechazos del gate no consumen turnos admitidos y la reserva de turnos evita carreras concurrentes. El timeout del judge OpenCode incluye bootstrap y lectura de mensajes, no solo inferencia. `test/token-budget.test.mjs`, `test/token-aggregate.test.mjs` y fixtures de runtime/judge cubren estos casos. |
| 14: modelos no soportados por cuenta | **Bug corregido**: faltaba consultar capacidades locales antes de sesión. **Límite pendiente remoto**, no verificable sin inferencia. | OpenCode consulta `GET /provider`: exige `all`, `connected`, proveedor conectado y modelo presente; un catálogo incompatible falla con diagnóstico de versión. El judge transmite su modelo a `connect`, también antes de crear sesión. Errores permanentes reconocidos conservan el error original y dan indicaciones sobre cuenta/permisos/modelo, sin fallback ni reintento del harness. Fixtures de transporte y motor local comprueban cero inferencias si no está disponible y una sola solicitud ante un 403 permanente. Un catálogo local no demuestra cuota o autorización de cuenta para ese modelo. |
| 10: baseline roto | **Guardia correcta** para regresión preexistente y para aceptación TDD permitida. **Bug de entorno corregido** descrito en la primera fila. | Un check `regression` fallido bloquea antes de sesión; un fallo de producto de aceptación puede ser precisamente lo que se pide reparar. `minNewPassedTests` permite baseline TDD explícito sin convertirlo en passed ni borrar el error; requiere crecimiento sobre evidencia final. Reporte inválido, timeout y errores de spawn no se convierten en base TDD. Fixtures de runtime y checks cubren admisión TDD y rechazo final sin nuevas pruebas. |
| 7: checks que mutan workspace | **Guardia correcta**. | El baseline debe conservar el snapshot inicial. Tras el cambio, los checks deben conservar el snapshot verificado. Se mantienen ambos rechazos y evidencia estable/no estable. `test/runtime.test.mjs` añade el caso que muta únicamente tras la edición, además de conservar el de mutación inicial. No se transforma una mutación en aceptación ni se guarda como resultado final válido. |
| EISDIR: scopes directorio | **Bug corregido**, reproducción sintética codificada. | Antes el lint comprobaba únicamente el padre y runtime intentaba `readFile` del scope. Ahora lint y runtime exigen archivo regular existente o archivo nuevo; un directorio produce diagnóstico con la ruta y la indicación de enumerar archivos. Se reutiliza `boundedPath` antes del stat, conservando rechazo de symlinks y hardlinks de escritura. `test/contract-lint.test.mjs` y runtime cubren directorio, symlink directo/intermedio y archivo nuevo con padre existente; runtime bloquea antes de crear run/motor. |

## Ledger: correcciones y compatibilidad

| Causa | Antes → después | Regresión sintética |
| --- | --- | --- |
| Atribución del workspace | Se prefería `task.project`/`task.contract.workspace` incluso si el intento se ejecutó en otro worktree. Ahora prevalece `run.workspace`. Solo si falta se conserva el fallback legacy: project string, luego workspace contractual. | `test/ledger.test.mjs`: intentos con workspace observado y ambos fallbacks. CLI: agrupación por workspace real del run. |
| Sesión Claude duplicada al combinar con Phantom | Claude se sumaba aunque el run tuviera exactamente su `sessionId`. Al seleccionar Phantom, se excluyen esas sesiones Claude explícitas; al seleccionar únicamente Claude se conservan. La fuente de motor se identifica por `requestedModel` o el marcador de usage de Claude Code; los runs legacy sin marcador conservan la interpretación histórica OpenCode. | `test/ledger-cli.test.mjs`: correlación positiva por ID, negativa por sesión distinta con la misma fecha/modelo y negativa entre motores. No se ejecuta Claude: son JSONL sintéticos. |
| ID OpenCode vinculado a un hijo | La exclusión comprobaba principalmente la raíz: no excluía correctamente un hijo explícito cuyo padre no estaba vinculado. Ahora comprueba cada ID en la cadena `parent_id`, con guarda de ciclos. | `test/ledger-sources.test.mjs`: excluir hijo y nieto, conservar padre y otro árbol. Se conserva la exclusión histórica OpenCode incluso al seleccionar solo esa fuente. |
| Usage/sesión del judge direct y coordinado | El run conservaba usage del judge por separado y no guardaba su sessionId en el objeto `run.judge`. Direct ya guardaba el ID; este cierre completa coordinación con ID explícito o `null`. El ledger suma ese usage una sola vez, sin reañadir el rollup `role=judge` ya presente. Al combinar fuentes puede excluir la sesión explícita correspondiente. | `test/ledger.test.mjs`: judge directo vs rollup marcado. CLI: sesión de judge correlacionada, consumo en Phantom y fuente Claude individual conservada. `test/coordination.test.mjs`: ID persistido en Store/artefacto, ausencia conservada y veredicto rechazado sin publicación. |
| Rollup padre/hijo con sesión explícita | La vista combinada sumaba las copias del padre y los reports originales del hijo. Ahora excluye la copia solo con `runId` del propietario, `sessionId` presente y el mismo `messageId` en sus reports. La fuente Phantom individual conserva su significado histórico. | `test/ledger.test.mjs`: correlación positiva y negativos sin sesión o con otro messageId. No se usa igualdad de tokens/modelo como criterio. |
| Ausencia de compactación registrada | OpenCode convertía timestamp ausente en `false`. Ahora se mantiene `null` salvo evidencia positiva. Las alertas largas conservan su utilidad e indican `compacted=unknown` en vez de acreditar ausencia de compactación. | `test/ledger-sources.test.mjs`: positivo y desconocido; se conservan fixtures de outcome desconocido. No se modifica ningún algoritmo de compactación. |
| Uso de mensajes sin ID | `usage` colapsaba todos los assistant sin ID en una sola entrada. Ahora solo deduplica IDs presentes; conserva `tokens:null`. | `test/token-budget.test.mjs`: varios mensajes sin ID más repetición de un ID explícito. |

Se conservan `{ rows, alerts?, quota, sources }`, los campos de agregación, los
contadores originales de cada cliente, el tratamiento de `tools`/`toolOutput` y el
desglose de tokens/cache/reasoning. No se infiere aceptación de `stop_reason`, del
fin del transcript ni de la ausencia de outcome. `wastedTokens` numérico sigue
siendo compatible y está limitado a desenlaces conocidos con su cobertura
explícita. Los ceros de tokens cuando no hay reports no prueban consumo real cero:
la ejecución registra `tokensSpent:null` cuando no puede medir, y conserva el
evento `usage.unavailable` si falla la recuperación. El ledger no reconstruye
consumo eliminado ni facturación.

## Presupuestos: semántica conservada y límites

- No se elevan límites contractuales, mínimos de tests ni reparaciones permitidas.
- Tokens se comprueban antes del turno. Un turno final puede exceder el tope y aun
  entregar un artefacto aceptable; el exceso se conserva completo. No se le concede
  otro turno por ello. La misma semántica se aplica al judge.
- En coordinación se conserva la medición agregada con el último uso registrado
  de cada hermano; la concurrencia puede exceder el límite por turnos en vuelo.
- El judge declara tiempo, turnos y tokens, no un presupuesto público de tools.
  Su `maxTools:0` interno nunca fue un límite efectivo sin Store; se conserva la
  autorización de lectura existente, sin añadir un límite ni aumentar uno real.
- No se promete comprobar cuota/autorización remota sin inferencia. Los reintentos
  internos de OpenCode dependen de su clasificación de errores; los fixtures
  acreditan el comportamiento del harness, no todas las versiones/SDK/proveedores.

## Pendientes delimitados con evidencia

1. **Judge de coordinación histórico:** este mandato autoriza y completa la
   persistencia para nuevas ejecuciones. Los runs históricos sin sessionId en
   Store conservan ese desconocido; no se hizo backfill desde artefactos ni se
   inventan vínculos por tiempo o texto. La deduplicación de esos runs sigue
   limitada por sus IDs disponibles.
2. **Rollups sin correlación completa:** `settleUsage` en `src/coordination.mjs`
   copia reports de hijos al padre con `runId`/`taskId`. La vista combinada excluye
   copias únicamente con sesión y mensaje explícitos también presentes en el run
   propietario. Imports sin esos vínculos se conservan: no se promete consumo
   físico disjunto cuando faltan IDs. La fuente Phantom individual mantiene sus
   rollups históricos; sus totales no son necesariamente consumo físico disjunto
   padre/hijos. No se deduplica por parecido ni se eliminan filas/outcomes de runs.
3. **Inventario de modelos vs cuenta:** que OpenCode liste y conecte un modelo no
   acredita acceso remoto ni saldo. Queda fuera de comprobación previa sin
   inferencia; tampoco se afirma que los 14 casos históricos compartan causa.
4. **Resultados de validación:** la extracción externa informa 190/192 pasadas en
   focalizado, 585/587 en completo y benchmark passed, anteriores a estas
   correcciones. Los dos fallos ya están identificados; falta la revalidación
   completa del artefacto actual, incluido coordinación, y el veredicto posterior
   del controlador. No se declara aceptación final ni integración aprobada.

## Checks declarados al controlador

| Check | Ejecución declarada | Estado observado por este ejecutor |
| --- | --- | --- |
| targeted failure and ledger regression | `node --test test/contract-lint.test.mjs test/contract-execution.test.mjs test/runtime.test.mjs test/opencode-transport.test.mjs test/checks.test.mjs test/token-budget.test.mjs test/token-aggregate.test.mjs test/ledger.test.mjs test/ledger-sources.test.mjs test/ledger-cli.test.mjs test/judge.test.mjs test/coordination.test.mjs` — timeout 300000 ms, mínimo 50 pasadas | Handoff externo previo al cierre: 190/192 pasadas, dos fallos concretos de runtime. Coordinación se añade en este mandato; resultado del artefacto actual pendiente del controlador. |
| full regression | `npm test` — timeout 300000 ms | Handoff externo previo al cierre: 585/587 pasadas, los mismos dos fallos. Revalidación actual pendiente. |
| native versus harness comparative fixture | `node scripts/benchmark-check-reuse.mjs --arms native,harness-cache --repetitions 1 --suite-ms 20` — timeout 300000 ms | Handoff externo previo al cierre: passed. Sin métricas adicionales aportadas; repetición sobre el artefacto actual pendiente. |

Los checks Node directos usan el reporter controlado existente. Las pruebas nuevas
están en archivos existentes declarados y por ello participan también del baseline
real del controlador. Los tests usan servidores locales, ejecutables Node fake y
bases/JSONL sintéticos; no necesitan proveedores remotos ni Claude con cuota.

El benchmark declarado es un control sintético de regresión de OpenCode virgen
frente al harness; una repetición con suite artificial de 20 ms no mide mejora de
razonamiento ni demuestra exactitud del ledger. El estado passed comunicado no
permite cuantificar mejora de rendimiento ni acredita integración o aceptación.
La exactitud funcional requiere las regresiones de IDs,
atribución, usage y desconocidos anteriores, independientemente del benchmark.
