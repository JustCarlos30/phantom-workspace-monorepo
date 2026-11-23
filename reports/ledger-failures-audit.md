# Auditoría correctiva del harness y ledger

## Resultado y procedencia

Cambios locales y regresiones añadidos; ejecución del conjunto ampliado pendiente del controlador Phantom. El mandato de seguimiento proporciona **132 tests pasados** en `run_2dfef136-4d99-43b2-9377-aa3a7b22029e`; es evidencia anterior suministrada por el controlador, no una ejecución observada por este executor. La tarea `task_63f05ed4-7ead-45f3-8e0a-15392bde3e3e` quedó bloqueada por `judge_rejected`: faltaba conectar la deduplicación Claude en el CLI con identidad nativa. Se conservan las correcciones anteriores y el rechazo. Esta auditoría no ejecutó shell, modelos, benchmarks ni Git.

El handoff `c9d45da8-99f0-4bfa-956e-d05b9c2059a5` proporciona estas cifras desde 2026-11-14: 36 evidencias insuficientes, 34 reparaciones agotadas, 30 sin cambios, 23 budgets, 14 modelos incompatibles, 10 baseline roto y 7 checks mutantes. **Son contexto proporcionado, no una medición reproducida aquí.** No se extrapola frecuencia ni reducción de fallos a partir de los fixtures.

## Defectos localizados y regresiones

| Área | Antes observado por lectura | Cambio | Regresión añadida |
|---|---|---|---|
| Scope directorio | `lintContract` solo comprobaba el padre; runtime podía llegar a leer el directorio como archivo. | Rechazo accionable en lint, incluyendo hijos; runtime vuelve a comprobar tras validar enlaces/hardlinks y antes de preparar contexto o invocar modelo. Archivos nuevos siguen admitidos. | `test/contract-lint.test.mjs`: directorio existente y propietario hijo; `test/runtime.test.mjs`: archivo admitido que se convierte en directorio antes de ejecutar, sin run. |
| Workspace del ledger | Un `task.project` string ganaba al workspace del contrato; se ignoraba el workspace efectivo del run. | Prioridad `run.workspace`, `task.contract.workspace`, project string legado. Agrupación y filtro usan el mismo campo normalizado. | `test/ledger.test.mjs`: conflicto entre las tres fuentes, filtro exacto y fallback legado sin outcome/compactación inventados. El caso anterior de project explícito ahora exige el workspace contractual. |
| Exclusión OpenCode | Solo se comprobaba la raíz final del árbol, no una sesión excluida intermedia. | Se comprueba cada ID ancestral visitado; conserva padre y vecinos ajenos. | `test/ledger-sources.test.mjs`: excluye hijo y nieto, preserva raíz y vecino; un prefijo no excluye nada. |
| Compactación desconocida | `time_compacting == null` se convertía en `false`. | Queda `null`; timestamp explícito conserva `true`. Ausencia no acredita que nunca hubo compactación. | `test/ledger-sources.test.mjs`: contraste de sesión con timestamp y sin evidencia, outcome desconocido. Se corrigió la expectativa anterior de `false` a `null`. |
| Deduplicación Claude | El lector no recibía exclusiones. | Opción de IDs exactos, con seguimiento de `parentSessionId` explícito y protección frente a ciclos. No deduce pertenencia por cwd, nombre de modelo, prefijo ni tiempo. | `test/ledger-sources.test.mjs`: raíz del harness, dos descendientes y vecino con mismo cwd; prefijo ambiguo preserva todas las sesiones. |
| Error de proveedor | `resultText` ya lanzaba ante `info.error`, fuera de la ruta de reparación, pero sin clasificación accionable. | Clasifica `ProviderAuthError`, `ModelNotFoundError` y `APIError` 400/401/403/404/422 sin indicación explícita de retry como `provider_permanent`; conserva el payload. No añade reintentos ni presume acceso de cuenta desde catálogo. | `test/runtime.test.mjs`: auth/modelo/403/400; contrasta 429/503, retry explícito y error sin clasificación, incluso con texto final aparente. |

El cambio anterior añadió diez casos `test(...)`. Este seguimiento añade tres casos integrados y amplía el caso de ejecución direct existente. La aprobación del conjunto ampliado y el crecimiento real corresponden al check del controlador.

## Garantías conservadas y cobertura limitada

- `runtime.mjs` ya bloquea antes de adjuntar sesión/invocar modelo ante evidencia faltante, inválida o insuficiente; baseline regression fallido; y snapshot mutado por checks. En modo overlap puede arrancar el proceso del motor mientras corre preflight: esto no equivale a inferencia. Se conserva ese diseño.
- `checkedArgv` ya sustituye reporter y destinos declarados; `testEvidence` exige resumen por archivo y global para no contar wrappers vacíos como pruebas reales. No se relajaron los mínimos ni la exigencia de evidencia. Los tests existentes de filtros, mínimos, varios archivos y crecimiento siguen siendo parte del check. No se demostró aquí un defecto adicional del reporter ni compatibilidad con todos los modos/flags/versiones de Node.
- No-op direct sigue bloqueado. El diagnóstico distingue checks ya satisfechos (revisar objetivo/carril) de checks aún fallidos; ninguno se convierte silenciosamente en aceptación. No se añadió una política automática para decidir si un no-op es legítimo.
- No se modificaron budgets, contadores, manejo de abort ni márgenes de reparación. Las cifras de agotamiento del handoff no demuestran por sí mismas un defecto de límites. No se midió una mejora de estos límites.
- La clasificación de proveedor cubre el envelope estructurado `response.info.error`. Errores HTTP de transporte y errores internos de SDK/proveedor que no lleguen por ese envelope conservan su comportamiento anterior. La regresión de clasificación es de función; no acredita un ensayo contra una cuenta real ni el comportamiento de reintentos internos del proveedor.

## Seguimiento autorizado: CLI Claude e identidad nativa

El mandato adicional autoriza `bin/phantom.mjs` y el adapter Claude. `startClaudeCode` recoge exclusivamente strings `session_id` no vacíos explícitos en eventos JSON del stream (incluido result) y los acumula entre procesos/rondas en `usage.nativeSessionIds`, con procedencia `claude_code_stream_usage`. El runtime ya persiste esa usage tras respuestas y en su ruta de interrupción; no se usa el UUID interno del gate como identidad Claude. `--no-session-persistence` se conserva: observar identidad no demuestra que exista un transcript persistido.

El CLI lee todos los runs históricos, sin aplicar primero filtros de fecha/workspace, y entrega a `claudeRecords` únicamente IDs nativos de esa procedencia, tanto de `run.usage` como de `run.judge.usage`. También abre Phantom en solo lectura cuando se selecciona únicamente Claude. Si falta Phantom no crea estado ni infiere exclusiones; los runs antiguos sin identidad nativa siguen sin excluirse. El lector conserva su exclusión exacta y por ascendencia explícita, sin prefijos ni heurísticas de cwd/modelo/tiempo.

Regresiones nuevas: adapter con identidad de evento y result en dos rondas, incluida respuesta de error; runtime bloqueado sin result que conserva identidad del evento init; CLI con IDs de executor/ronda/juez históricos, fuentes combinadas y Claude sola, preservando vecinos, prefijos ambiguos, ID interno, procedencia ajena, outcomes desconocidos y bytes de transcripts. El caso direct existente ahora exige identidad nativa persistida al completar. Se usan fixtures fake, sin SDK/modelo de cuenta.

**Límite exacto del juez:** por lectura de `src/judge.mjs`, un veredicto Claude parseado devuelve `response.usage`; runtime la persiste en `run.judge.usage` y `judge.json`, y coordinación también persiste usage en su artefacto. Esa usage incluye ahora los IDs nativos y el CLI consume los que estén en el run. Su `sessionId` independiente sigue siendo el UUID interno y no se usa para excluir Claude. Si el juez lanza antes de devolver un veredicto (incluido fallo de parseo), ese flujo no persiste usage ni IDs nativos en el run: no hay evidencia para excluirlos. Tampoco se leen artefactos de coordinación para inferir IDs. No se amplió `src/judge.mjs`, fuera del scope; el fixture CLI acredita consumo de judge usage persistida, no una ejecución integral nueva del juez.

## Benchmark OpenCode limpio frente a harness

Infraestructura documental revisada: `reports/Workflow-benchmark-protocol.md` y `reports/Workflow-benchmark-results.md`. El protocolo describe `runNative` con `serve --pure` frente a `Store`/`execute`, dos casos, tres brazos y dos repeticiones, modelo `openai/gpt-6.1-sol`, variante `medium`. El informe conserva datos históricos suministrados por otro agente; sus artefactos crudos están referidos en `.phantom/workflow-benchmark-v2/` y no se verificaron aquí.

Datos históricos comparables declarados en ese informe (no mediciones nuevas):

| Caso | Brazo | n | Aceptadas | Tokens medios | Motor/helper, segundos medios |
|---|---|---:|---:|---:|---:|
| card | native | 2 | 2 | 10544 | 34.3 |
| card | harness-base | 2 | 2 | 13288.5 | 38.7 |
| memory | native | 2 | 2 | 12818.5 | 45.1 |
| memory | harness-base | 2 | 2 | 15538.5 | 49.6 |

No son un benchmark del patch actual ni de la variante `low` de este encargo. Queda **pendiente la comparación nueva antes/después contra OpenCode limpio**. No se ejecutaron comandos adicionales ni benchmark externo. No se afirma mejora de coste, rendimiento o calidad; tokens no equivalen a factura y dos repeticiones históricas no establecen causalidad.

## Check delegado al controlador

`focused-regressions` del seguimiento (timeout 300000 ms; `minPassedTests: 1`, `minNewPassedTests: 2`):

```text
node --test test/checks.test.mjs test/contract-lint.test.mjs test/contract-execution.test.mjs test/runtime.test.mjs test/tdd-preflight.test.mjs test/tdd-baseline-partial.test.mjs test/token-budget.test.mjs test/opencode-transport.test.mjs test/ledger.test.mjs test/ledger-sources.test.mjs test/ledger-cli.test.mjs test/claude-code.test.mjs test/claude-code-engine.test.mjs
```

El controlador devolvió una ejecución del conjunto ampliado con 178 tests: 177 pasados y uno fallido en `test/ledger-cli.test.mjs`; los 25 casos de adapter/runtime Claude pasaron. La lectura de la preparación del fixture CLI detectó uso de `Store.patchRun` sobre runs históricos terminados, incompatible con su validación de intento activo. En la reparación se prepara esa evidencia histórica mediante UPDATE SQLite, siguiendo el acceso directo usado por el fixture, sin modificar la validación de producción ni las aserciones de exclusión. El extracto recibido no incluye el detalle del evento fallido; esta atribución procede de la lectura del código. Reejecución del conjunto tras la reparación, aceptación e integración pendientes del controlador. El executor no ejecutó checks.
