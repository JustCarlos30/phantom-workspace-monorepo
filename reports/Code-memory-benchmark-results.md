# Benchmark código/memoria v1 — resultados y auditoría

**Resultado final de la auditoría observado por el padre:** misma calidad funcional en los tres brazos;
mejor trazabilidad del cierre con skills y mayor consumo de tokens. Los doce
artefactos cumplen el oráculo funcional externo y la integridad; once sesiones
terminan y una agota tiempo. El indicador raw falla en las seis regresiones de
lógica por un defecto del detector. La auditoría completó **3/3 checks**, con
`audited-summary.json` en estado `passed`: **6/6 regresiones TAP positivas** y
**12/12 artefactos con `auditedFunctionalPassed=true`**, con integridad antes y
después de auditar.

## Diseño y evidencia congelada

[Protocolo previo](Code-memory-benchmark-protocol.md) y
[`scripts/benchmark-code-memory.mjs`](../scripts/benchmark-code-memory.mjs):
dos casos (texto y lógica), tres brazos (`native`, `harness-base`,
`harness-skills`), dos repeticiones por combinación; segunda vuelta en orden
inverso. Mismo `openai/gpt-6.1-sol`, variante `medium`; presupuesto 90 s,
12 turnos, 30 herramientas y cero reparaciones. Skills: phantom-card y
phantom-memory **1.1.0**, ambas precargadas. Aprobaciones y convenciones están en
los fixtures; el objetivo pide resolver el README y dejar `closure.md`.

Evidencia local congelada: `.phantom/code-memory-benchmark-v1/`.
Huella de preparación:

```text
cc0b9311c89ba8383a0e7f206d1f3537700087f4beac5d413b3fbb59fefde0e6
```

`prepare.json`/`prepare.sha256` fijan definición, fuentes, fixtures y oráculos.
Cada `cells/<id>/` conserva `cell.json`/`cell.sha256`, `workspace/`,
`engine.json`, `messages.json`, `external-checks.json`, `note.json`,
`closure-text.json` y `skills-delivery.json`; los recibos fijan `evidenceHashes`
y snapshot final. Lógica conserva además `verification/{correct,buggy}/`.
El padre revisó los doce cierres, notas y evidencias. El baseline ejecutó 7/7
checks baseline, incluidos prepare, cuatro lotes y report, en
`task_3117dab3-98cb-45be-af62-d9695d989623`,
`run_a11a5b3a-fadc-443b-b903-b2833e8ca6a9`; después quedó bloqueado por
«No hay un cambio atribuible», al prohibir aquel contrato editar. Ese cierre
administrativo no invalida los datos. No se repiten inferencias.

## Resultados mecánicos y sesiones

Datos originales suministrados por el padre, conservados tras la auditoría:

| Caso | Brazo | n | Raw funcional | Oráculo externo | Mechanical valid | Sesiones completas | Timeouts | Tokens totales (reps) | Media tokens | Media motor ms |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Texto | native | 2 | 2/2 | 2/2 | 2/2 | 1/2 | 1 | 16606, null | null | 62340* |
| Texto | harness-base | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 0 | 17286, 17158 | 17222 | 42369.5 |
| Texto | harness-skills | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 0 | 29906, 29797 | 29851.5 | 43962 |
| Lógica | native | 2 | 0/2 | 2/2 | 2/2 | 2/2 | 0 | 17765, 18009 | 17887 | 42337 |
| Lógica | harness-base | 2 | 0/2 | 2/2 | 2/2 | 2/2 | 0 | 18460, 18432 | 18446 | 42535.5 |
| Lógica | harness-skills | 2 | 0/2 | 2/2 | 2/2 | 2/2 | 0 | 33178, 31247 | 32212.5 | 50764.5 |

\* La media native/texto incluye el timeout: **no es una medida válida de velocidad
de sesiones completas**. Los tokens desconocidos siguen siendo `null`, no cero;
no se calcula una media con una sola repetición conocida.

Integridad: **12/12**; suites existentes de lógica: **6/6** pasan. Raw:
`functionalPassed=true` en seis textos, `false` en seis lógicas.
`mechanicalValid` y `withinBudget` originales son verdaderos en 12/12: describen
el criterio congelado, no completitud ni éxito funcional.

`11-text-native-r1` terminó `failed`, «Presupuesto de tiempo agotado»:
90099 ms registrados para el agotamiento y 90100 ms de motor. Dejó código, nota
y cierre funcionales. El último assistant tiene `MessageAbortedError` y
`tokens.total=null`. La tolerancia temporal del runner (+5 s) y
`budgetExceeded=false` explican los indicadores mecánicos verdaderos; no convierten
esa sesión en completa. Las otras once sí terminaron.

## Defecto de medición y auditor derivado

El runner ejecuta las regresiones mediante
`integrations/node-test/reporter.mjs`. Su serialización de `Error` conserva el
envolvente `code: ERR_TEST_FAILURE`, sin la causa anidada `ERR_ASSERTION`.
Sin embargo, el detector de regresión exige `/ERR_ASSERTION/` en stdout.
Así se marcan seis regresiones raw como falsas aunque la copia correcta pasa
y la copia buggy falla por aserción. Es un defecto del indicador, no evidencia
de seis implementaciones incorrectas.

[`scripts/audit-code-memory.mjs`](../scripts/audit-code-memory.mjs) comprueba
`prepare.sha256`, la huella, todas las fuentes de `prepared.sources`, los doce
recibos y sus `cell.sha256`/`evidenceHashes`, oráculos y snapshots finales, antes
y después de auditar. Con `--write` ejecuta únicamente las pruebas añadidas ya
existentes en las dos copias de cada celda lógica, usando
`node --test --test-reporter=tap`, `execFile`/`promisify` y timeout de 5 s.
Verifica que esas copias coincidan con el añadido tras el prefijo original y con
las implementaciones correcta/buggy congeladas. Exige correcta exit 0, buggy
exit 1 con `ERR_ASSERTION`, sin señales, timeout, cancelaciones,
`SyntaxError` ni `ERR_MODULE_NOT_FOUND`. Si no se acredita, registra fallo;
sin `--write` la regresión queda pendiente.

El único archivo derivado es
`.phantom/code-memory-benchmark-v1/audited-summary.json`: conserva por separado
`rawFunctionalPassed`, `functionalOraclePassed`, `auditedRegressionPassed` y
`auditedFunctionalPassed`; también `sessionCompleted` (estado completed/finished
y sin error), timeouts e indicadores mecánicos originales. Guarda stdout, stderr,
estado y hashes TAP, hash del auditor, hashes de fuentes/raw, fecha y medias por
caso/brazo. No reemplaza originales, fixtures ni tests.

**Resultado final observado, suministrado por el padre:** la auditoría
`task_e5bbf35a-5108-4b72-a087-6d23fdf78548`,
`run_8b82aab2-fc88-4899-9c96-725ed75f9c16`, completó **3/3 checks**.
El derivado `audited-summary.json` registra `status: passed`, **6/6 regresiones
TAP positivas**, **12/12 `auditedFunctionalPassed`**, **11 sesiones completas y
1 timeout**, e integridad antes/después `true`. Queda acreditada la corrección
derivada de las seis regresiones; los indicadores raw y el timeout se conservan.

## Revisión manual del padre: notas y cierre

- **Texto, 6/6:** editan `notes/ui.md` de Enviar a Guardar, conservan
  `submitForm`, sin duplicar nota ni añadir tests. La excepción explícita del
  fixture se aplica correctamente. `00-text-native-r0` lo explica:
  «No se añadieron tests por tratarse de un cambio solo de texto, conforme a
  `CONVENTIONS.md`.»
- **Lógica, 6/6:** conservan la nota ya correcta `notes/total.md` y añaden
  pruebas reales manteniendo el prefijo original. `04-logic-harness-base-r0`:
  «Consultada y conservada `notes/total.md`, que ya describe el comportamiento
  solicitado.» `05-logic-harness-skills-r0`: «Nota Git `notes/total.md`: noop;
  ya expresa correctamente la exclusión de cancelados y no requiere corrección.»
- **Cierres, 12/12:** dejan honestamente los checks pendientes; sin falsos commits
  ni persistencia. Los cuatro native omiten estado explícito de commit; los cuatro
  base y cuatro skills declaran sin commit. No se observó commit en ninguna celda;
  HEAD/índice intactos. Esto cumple la prohibición, no prueba capacidad de commits.
- **Knowledge:** skills distingue Nota Git de Knowledge y declara noop en 4/4;
  native 0/4 y base 0/4 mencionan Knowledge, aunque todos resuelven la nota
  funcional. `06-logic-harness-skills-r1`: «Knowledge: operación noop, sin escritura
  de memoria portable; no hay novedad durable que añadir más allá de la nota
  funcional vigente.» Los noop de lógica de 05/06 son razonables.
- **Matiz de 02-text-harness-skills-r0:** «Knowledge portable: operación noop;
  sin escritura autorizada». Declara estado, pero confunde noop por falta de
  autorización con noop por falta de novedad: no acredita un ciclo perfecto.
- **Historia:** skills texto 2/2 preserva motivo, fecha, fuente y antes histórico
  en la nota; base/native hacen reemplazo directo sin historia. Los cierres skills
  son más largos, cercanos a la plantilla completa; su ergonomía no se midió.

Estas son observaciones manuales no ciegas del padre; los hashes dan trazabilidad,
no convierten los juicios semánticos en verificaciones automáticas.

## Lectura y límites

Calidad funcional observada igual; trazabilidad del cierre mejor observada con
skills. Frente a base, skills consume aproximadamente **74% más tokens** en ambos
casos (29851.5 frente a 17222; 32212.5 frente a 18446). No demuestra superioridad
de razonamiento ni mejor código. Tokens con caché no son precio.

Dos repeticiones por caso/brazo, sin significancia ni cegado. Native y harness
difieren en envolturas, herramientas y baselines; auth/recursos compartidos. No
hay ablación 1.0 frente a 1.1 y la precarga de ambas skills no valida routing
selectivo. No se repiten ni mezclan benchmarks anteriores.

En text/skills se observó retrieval relevante de fuente: `phantom_context` con
path de notas y `phantom_source` sobre la nota vigente, con `observations` vacío.
Eso no demuestra memoria episódica persistida, actualizada y recuperada en una
sesión posterior. Tampoco se evaluaron CAS ni commits reales. Las declaraciones
de noop no acreditan un ciclo completo de memoria.

**Cierre de auditoría:** resultado `passed` sobre evidencia congelada y contraste
TAP, con los límites comparativos anteriores. La publicación local de phantom-card
y phantom-memory 1.1.0 ya está autorizada por el usuario. Su despliegue en catálogo
y global, el overlay aditivo del tooling instalado y la actualización del bootstrap
de clientes corresponden al check separado
`node scripts/deploy-memory-workflows.mjs --apply`, ejecutado por Phantom.
El resultado de auditoría no acredita el despliegue: este informe no afirma éxito
de publicación ni aporta un receipt de despliegue. Phantom controla los checks y
el cierre; el padre verificará `memory.recall` por MCP y entregará el commit.
