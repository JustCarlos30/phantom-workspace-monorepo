# Pilotos y benchmarks

Resultados fechados y utilidades de medición de Phantom, movidos desde el
[README](../README.md) para que este describa solo el comportamiento vigente.
Cada cifra corresponde a la versión y al entorno de su fecha; no se ha
repetido después.

**Recibos.** Las rutas `.phantom/…` que se citan como evidencia pertenecen al
checkout independiente anterior (`harness_engineer`). No están en este
repositorio. Los scripts de `scripts/` siguen aquí y vuelven a generar recibos
nuevos en `.phantom/` del paquete.

Otros informes de esta carpeta:

- [Workflow: resultados](Workflow-benchmark-results.md) y [protocolo](Workflow-benchmark-protocol.md).
- [Cierre de memoria: resultados](Memory-closure-benchmark-results.md) y [protocolo](Memory-closure-benchmark-protocol.md).
- [Ciclo de vida de memoria: protocolo](Memory-lifecycle-benchmark-protocol.md) y [resultados](Memory-lifecycle-benchmark-results.md).
- [Carril live](live-lane-benchmark.md).
- [Eventos de tareas](task-events-benchmark.md).

## Entrega de contexto: referencias `bodySource`

Piloto Sol `medium`, mismo runtime/tarea: las relecturas de procedimientos
precargados pasaron de **4 a 0**, con 22/22 checks externos en ambos casos.
Hubo 17→12 herramientas y ocho turnos en ambos. Los tokens reportados cambiaron
85 545→84 854 (~−0,8 %), pero la entrada sin caché aumentó 24 874→48 243 y la
caché disminuyó 57 472→33 920. El mapa añade metadatos iniciales; esta pareja
no acredita ahorro monetario o general. Evidencia:
`.phantom/context-delivery-sMGCAy/summary.json`. Para repetir:
`node scripts/pilot-context-delivery.mjs openai/gpt-6-sol`.

## Velocidad: medición del 2026-11-10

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

## Piloto de continuidad de memoria

El 2026-11-09 se comprobó con Astra: una sesión aplicó la decisión 1; otra aplicó la corrección 2 y el hecho sobre el código anterior quedó obsoleto; una tercera sesión, en otro worktree, recibió la decisión compartida 3 sin cargar observaciones privadas del primero. Las tres entregas pasaron su primera verificación. Se conserva además un intento de bootstrap agotado, sin sesión de modelo, que se repitió tras comprobar ausencia de efectos.

Paquetes de memoria medidos: 1 189, 1 966 y 1 523 bytes; 31 461 tokens reportados en las tres ejecuciones exitosas, incluida caché. Esto prueba continuidad en ese caso, no ahorro frente a un buen handoff/grep. Sobre Cucuy, el índice leyó 205 archivos textuales (~1,84 MB), con una exclusión explícita y cero errores; las lecturas de citas comprobaron sus hashes.

Evidencia: `.phantom/memory-pilot-hxjNTG/continuity-report.json`. Para repetir sobre fixtures nuevos (ejecuciones reales):

```sh
npm run pilot:memory -- openai/gpt-6-astra
node scripts/worktree-memory-pilot.mjs /ruta/devuelta/por/el/piloto
node scripts/memory-pilot-report.mjs /ruta/del/piloto
```

El piloto de worktree prepara ese directorio una sola vez. Si falla la ejecución después de prepararlo, inspecciona su tarea y reintenta con `run task_ID`; no repitas la preparación.

## Piloto de coordinación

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

Protocolo, calibración y repetición: [evaluations/repo-trap/README.md](../evaluations/repo-trap/README.md).
Evidencia: `.phantom/repo-trap-UdEfPc/{experiment,calibration,results,audit,findings}.json`.
Son dos repeticiones de un repo pequeño con normas explícitas, no una evaluación
de descubrimiento de convenciones implícitas. Los tokens incluyen caché y el
coste OAuth reportado no es una factura.

## Phantom 0.5 frente a OpenCode limpio con `bodySource`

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
[evaluación](../evaluations/repo-trap/README.md), `results.json`, `audit.json` y
`findings.json` en la carpeta del experimento.

## Benchmark de reutilización de checks

```sh
node scripts/benchmark-check-reuse.mjs
node scripts/benchmark-check-reuse.mjs --model openai/gpt-6.1-sol --variant medium
```

Compara OpenCode limpio, el harness de `main` (configurable con `--baseline-ref`), el runtime actual sin caché y con caché, mediante tres tareas secuenciales con commits sobre el mismo repo por brazo. Sin argumentos usa un proveedor local determinista y una suite lenta simulada; con `--model` usa el modelo real. Registra tiempos, ejecuciones reales de checks, eventos de caché y usage reportado en `.phantom/check-reuse-<aleatorio>/summary.json` y `report.md`, junto con la evidencia por tarea. Admite `--repetitions`, `--suite-ms`, `--arms` y `--out`; el informe documenta el método y sus límites, sin equiparar tokens reportados con ahorro monetario.

## Benchmark del compactador

```sh
node scripts/benchmark-compaction.mjs --out .phantom/compaction-fixture
node scripts/benchmark-compaction.mjs --scenarios long-session --arms harness-compactor --require-anchored --out .phantom/compaction-anchored
node scripts/benchmark-compaction.mjs --model openai/gpt-6.1-sol --variant medium --repetitions 3 --out .phantom/compaction-live
```

Compara OpenCode limpio (`native`), el runtime de `main` (`harness-main`, configurable con `--baseline-ref`) y el actual (`harness-compactor`) sobre clones aislados. `big-read` busca un descuento en un catálogo de unos 200 KB; `long-session` exige leer ocho documentos completos y sumar sus claves. Sin `--model` usa un fixture local con usage proporcional a los bytes del request y contexto de 24000 tokens (ajustable con `--context-limit`, solo fixture). Registra corrección externa, tiempo, turnos, herramientas, tokens reportados, compactación, bytes originales/entregados y evidencia del estado anclado; calcula deltas emparejados por escenario y repetición en `summary.json` y `report.md`. Admite `--scenarios`, `--arms` y `--require-anchored`; sin `--out` crea `.phantom/compaction-<aleatorio>`. **Un `--out` existente se elimina y recrea.** El fixture no mide razonamiento y usage no equivale a factura; el informe conserva fallos y límites sin presuponer mejoras.
