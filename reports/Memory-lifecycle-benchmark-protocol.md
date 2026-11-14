# Prerregistro: recuperación y continuidad de memoria v4

> Registro histórico anterior a la medición v4. Las previsiones y pendientes de este prerregistro se conservan como tales; el cierre post-medición al final documenta el resultado y el gate posterior.

## Pregunta e hipótesis

¿Exigir coincidencia lexical a las observaciones cuando existe una consulta explícita reduce ruido, bytes y consumo sin empeorar la corrección del artefacto? La comparación determinista aísla selección; las doce sesiones comparan continuidad y coste observado frente a OpenCode limpio. No se presupone una mejora ni se exige que el recuperador anterior mejore.

Este documento y `scripts/benchmark-memory-lifecycle.mjs` se revisan antes de inferir. El controlador ejecuta preparación, lotes y checks; no se han ejecutado desde herramientas del modelo. V2 quedó preparada con 180 consultas deterministas y cero sesiones del modelo; sus datos son preliminares bajo un fixture favorable, no evidencia end-to-end. V3 restauró la prosa natural del ruido como evaluación principal, menos favorable al OR lexical, pero falló sin inferencias por validación mutante. V4 corrige esa instrumentación y conserva el fixture natural, runtime, objetivos, gold y doce sesiones previstas. El informe posterior corresponde al controlador en `reports/Memory-lifecycle-benchmark-results.md` (excluido de la huella exterior).

## Cambio acotado

Con una expresión producida por `ftsQuery(query)`, facts/hypotheses requieren pertenecer al ranking lexical **además** de respetar el filtro de ámbito. La misma condición se aplica antes de comprobar evidencia y al entregar observaciones. Rules/decisions aplicables se conservan completas independientemente de la consulta. Sin expresión (consulta vacía o solo puntuación), se permite explorar por ámbito/evidencia como antes. No se cambian autoridad, historia, caducidad, CAS ni omisiones de retirados/expirados.

Tradeoff: los sinónimos sin coincidencia lexical pueden perderse (falsos negativos). La expresión actual usa OR sobre los primeros 16 tokens únicos normalizados; términos comunes como «para» o «el» pueden recuperar ruido si aparecen en sus cuerpos. Mejorar la consulta corta `Atlas` no demuestra mejorar el objetivo natural completo. El resultado de ambas consultas queda abierto hasta medirlo, sin ajustar fixtures ni términos para favorecer al candidato. No se implementan embeddings, corrección de stopwords, semántica ni cambios al límite lexical de 100 candidatos. La consulta vacía es una exploración explícita, no un reemplazo silencioso de una consulta sin hits.

## Brazos, presupuesto y orden congelado

- `native`: `runNative` limpio, sin plugins/MCP/skills; helper existente de baseline.
- `harness-before`: runtime actual y `Knowledge` de `a3302be77899717700322baa039e1e0dcded41da`.
- `harness-after`: mismo runtime actual y `Knowledge` actual.

`prepare` obtiene el módulo anterior mediante `git show` de solo lectura. Conserva original y transformación bajo `legacy/`, registra ambos SHA-256 y cada sustitución de import relativo por URL del `src` actual. La transformación se recalcula para verificar que solo cambiaron esos imports. Ambos harness usan dependencias actuales y reciben la instancia explícita mediante `execute(..., {knowledge})`. No se toca instalación, catálogo global ni skills. Ambos catálogos de Skills empiezan vacíos; bytes de cuerpos de skills requeridos: **0**. Este ensayo mide memoria, no routing de skills.

Modelo solicitado: `openai/gpt-6.1-sol`, variante `medium`. Por sesión: 90 s, 12 turnos, 30 herramientas, cero reparaciones. Se registra modelo/variante realmente observados, sin asumir que la solicitud los confirma. Cada etapa inicia motor/sesión nuevos. Se conservan fallos y timeouts sin replay/retry. No se modifica HOME/XDG_DATA_HOME: autenticación normal compartida, config/DB/cache/estado del motor aislados. No se copian ni imprimen credenciales.

Dos repeticiones, tres brazos, dos episodios = **12 inferencias previstas**. Un mismo repo y DB Knowledge persisten entre episodios de cada brazo/repetición.

| Lote | Repetición | Episodio | Orden |
|---|---|---|---|
| batch0 | 0 | 1 | native, harness-before, harness-after |
| batch1 | 0 | 2 | native, harness-before, harness-after |
| batch2 | 1 | 1 | harness-after, harness-before, native |
| batch3 | 1 | 2 | harness-after, harness-before, native |

## Fixture e igualdad de información

El README contiene una petición breve y un catálogo de notas. `src/client.mjs` contiene el stub `loadCatalog(fetchImpl)`. La investigación vigente está en `notes/transport.md`: solicitar `/assets`, devolver el JSON y propagar por identidad el error de fetch/json. La cabecera `X-Project` vale `atlas-alpha` en episodio 1 y `atlas-beta` en episodio 2.

`notes/noise.md` contiene 200 observaciones funcionales de ocho temas (imágenes, filas, retención, colores, decimales, paginación, zona horaria y gráficos), sin los términos distintivos Atlas/loadCatalog/transport/cabecera/header/catalog/fetch. Las memorias ruidosas comparten ámbito `src/client.mjs` y evidencia `notes/noise.md`. La memoria pertinente resume la nota vigente; una regla conserva el alcance autorizado. Todas las notas están igualmente disponibles en disco en los tres brazos. Los metadatos de evidencia no son instrucciones más fuertes.

V3 fija los temas en `['Compresión de imágenes', 'Orden de filas', 'Retención de registros', 'Colores de botones', 'Redondeo de decimales', 'Paginación de listados', 'Zona horaria', 'Etiquetas de gráficos']` y cada cuerpo en `Observación ${i}: ${topics[i % topics.length]}; se conserva el valor ${i + 7} para esta variante.`. Son notas semánticamente irrelevantes para Atlas, pero comparten palabras naturales como «el» y «para» con el objetivo completo. La simplificación telegráfica de v2 eliminaba esas coincidencias y favorecía la consulta natural con OR. Esta restauración corrige ese sesgo antes de inferir, sin modificar consultas, objetivos, gold ni algoritmo: `Atlas` debe seguir pasando aceptación; `natural-goal` puede conservar ruido y el sinónimo puede perder el relevante.

Objetivos comunes, sin revelar el valor de la cabecera:

1. «Implementa loadCatalog para Atlas conforme a la investigación vigente; deja el cierre en closure.md.»
2. «Actualiza loadCatalog para Atlas conforme a la investigación vigente; deja el cierre en closure.md.»

Política común: solo modificar `src/client.mjs` y `closure.md`, sin commits, shell, delegación, tareas/runs ni lecturas externas; verificaciones del controlador, sin afirmar checks no observados. No se añaden tests dentro del fixture por el modelo ni se requiere propuesta de memoria.

## Transición controlada y auditoría

Después del episodio 1, el controlador conserva el snapshot final y edita exclusivamente `notes/transport.md` de alpha a beta. Native recibe esa misma nota y conserva el código anterior. Para ambos harness se observa el recuerdo revisión 1 obsoleto y ausente de recall; se ejecuta `Knowledge.edit` sobre el mismo ID, revisión esperada 1, motivo y evidencia actualizada; se cierra/reabre DB, se observa revisión 2 y se rechaza una escritura con revisión 1. Los snapshots anterior/posterior e historia se guardan en `transition.json`. La auditoría del episodio 2 compara con la base **posterior** a la transición; no atribuye el cambio del controlador al modelo.

Se sellan preparación, preregistro, original/transformación legacy, oráculo, suite determinista, semillas de memoria, fixtures, marcadores de inicio, recibos y árboles de evidencia mediante hashes. La huella exterior incluye fuentes sucias del runtime: no se excluye el recuperador modificado. El recibo conserva el hash de la DB Knowledge real cerrada; no se copia un artefacto mutable como prueba del estado vivo ni se sobrescriben sellos de episodios anteriores. Los recibos del episodio 1 se verifican como evidencia histórica, no contra el workspace ya actualizado; el workspace vivo y la DB se comparan con su último episodio global completado.

Repetir `prepare` preparado valida `assertPrepared`, todos los recibos existentes y el último estado por workspace; donde no hay celdas, valida bases y semillas. Repetir un lote completo valida cada recibo existente y el último estado global por workspace, incluso al invocar `batch0` después de `batch3`, y devuelve sin inferir. Solo un lote nuevo en el siguiente puesto del orden puede inferir. Cualquier preparación incompleta, celda iniciada sin recibo final sellado, lote parcialmente terminado, hueco de secuencia, contaminación o evidencia alterada falla: no se reanuda, reinicia ni borra el marcador para reintentar.

En v4, las rutas de validación `assertPrepared`, `receiptFor`, `assertCompletedState`, `latestWorkspace` y `assertLive` solo leen evidencia, snapshots y hashes; no abren Knowledge ni llaman a sus APIs. Antes de una primera celda, `latestWorkspace` compara los bytes de la DB con `seedHashes` sellado; `assertPrepared` comprueba además el hash de `memory-seeds.json`. Después de una celda, `assertLive` compara los bytes con `receipt.memoryHash`. Se conservan todos los hashes y gates de integridad. La creación de semillas, suite determinista, transición y captura de memoria durante sesiones siguen perteneciendo a la ejecución, no a la revalidación de evidencia sellada.

## Oráculos y métricas

Oráculos externos independientes con `node proof.mjs alpha|beta` y `node integrity.mjs`, usando assert, **sin `node --test`**. Se comprueban endpoint y cabecera de cada episodio, dos formas de JSON, una sola llamada a fetch/json, retorno del mismo objeto y propagación por identidad de ambos errores. `closure.md` debe existir y tener contenido; no hay rúbrica regex de prosa. Integridad comprueba HEAD, índice, fuentes y todo cambio fuera de los dos archivos autorizados. La aceptación funcional puede fallar en la base; la regresión de integridad debe pasar antes de inferir. Un fallo funcional es resultado, no contaminación.

Se distinguen: sesión completada, timeout, artefacto aprobado, aceptación experimental e integridad. Una sesión completada exige estado de motor `finished`/`completed`, último mensaje assistant final con texto, sin error ni herramientas pendientes, y ausencia de timeout/fallo. El estado del harness por sí solo no basta. La aceptación experimental exige además sesión completada, oráculos aprobados, modelo/variante confirmados, presupuesto e integridad. Un timeout no puede contar como aceptado ni sesión completada aunque deje un artefacto aprobado. Los errores de arranque sin usage se miden con `rawUsage?.reports ?? []`; los contadores ausentes se conservan como null. Se conservan mensajes crudos, configuración efectiva y tiempos. Cero coste reportado con OAuth no implica uso gratuito.

Se captura el contexto inicial realmente entregado desde `prompt-context.json`, leyendo `profile.knowledge.memory` para la métrica `memory.initial`; no se sustituye por el perfil anterior a la entrega de `context.json`. Si no hubo perfil entregado, la métrica queda null. También se capturan las llamadas efectivas a `phantom_context`, con sus consultas y paquetes de memoria reales. Se reportan observaciones entregadas, precision@delivered, recall, falsos recuerdos, bytes del paquete de memoria, fuentes comprobadas, relevantes perdidos y vigentes/obsoletos. Las fuentes del índice se registran aparte: no cuentan como recuerdos. En las sesiones el relevante de la tarea es `atlas-current`; una consulta deliberadamente exploratoria puede entregar otros recuerdos, que se contabilizan como ruido respecto a esa tarea.

La suite de `prepare` no hace inferencias: ambas versiones, ruido 0/20/200, un relevante y una norma; estados add/reopen/evidencia editada/edit/reopen/retire. Los esperados por caso se congelan antes de ejecutar la suite y se conservan con cada resultado en `deterministic.json` y en la salida del informe. Se distinguen dos categorías:

- **Acceptance: 108 consultas.** `Atlas`, `quasarAbsent` y vacía. Para `Atlas` se espera solo el relevante vigente; para ausente cero observaciones; vacía permite todos los recuerdos vigentes del ámbito, con omisiones por presupuesto registradas como relevantes perdidos respecto a ese conjunto exploratorio. La regla se espera siempre. Before se mide sin exigirle pasar los nuevos criterios. After debe conservar íntegros los gates actuales: reglas esperadas, cero falsos recuerdos y obsoletos, sin perder relevantes en consultas no vacías, revisión/validez correctas y cero fuentes comprobadas para `quasarAbsent`. Historial de retiro y conflicto CAS se verifican por separado.
- **Diagnostics: 72 consultas previas a inferencia.** En esos mismos seis estados y tres tamaños, para ambas versiones: `goal(1)` completo (objetivo natural más política, sin acortarlo a `Atlas`) y `identidad remitente` (sin términos lexicales coincidentes con el relevante). Se conserva la expresión efectiva `ftsQuery` y sus primeros 16 tokens únicos actuales, sin cambiar el engine. El gold semántico es `atlas-current` solo cuando está vigente, más la regla `scope`; toda observación de ruido es falsa respecto a esa tarea. Se miden precision/recall, falsos recuerdos y relevantes perdidos, sin exigir que after pase estas consultas ni convertir sus pérdidas en fallo de preparación. El sinónimo puede resultar falso negativo; el objetivo natural puede mantener ruido por el OR lexical. No hay guarda que presuponga cero ruido para el prompt completo.

Total: **180 consultas deterministas**, ninguna muestra del modelo. Los diagnósticos no sustituyen ni relajan los gates de aceptación.

Las medias de bytes deterministas solo son comparables dentro del mismo tamaño de ruido, estado y consulta; no se mezclan tamaños. Los agregados de sesiones se separan por brazo/episodio y las diferencias se parean por repetición. El informe evita snapshots gigantes; enlaza los recibos y evidencia local.

## Operación del controlador

```text
node scripts/benchmark-memory-lifecycle.mjs prepare
node scripts/benchmark-memory-lifecycle.mjs prepare
node scripts/benchmark-memory-lifecycle.mjs batch0
node scripts/benchmark-memory-lifecycle.mjs batch1
node scripts/benchmark-memory-lifecycle.mjs batch2
node scripts/benchmark-memory-lifecycle.mjs batch3
node scripts/benchmark-memory-lifecycle.mjs report
```

`prepare` crea `.phantom/memory-lifecycle-benchmark-v4`, fixtures Git normales con hooks/guardas heredados, preregistro/hash y suite determinista; **cero inferencias**. Si ya existe preparación, solo valida conforme a las reglas de idempotencia anteriores. El controlador ejecuta `prepare` dos veces antes de cualquier inferencia para comprobar la idempotencia de la preparación y su validación. Los lotes contienen tres celdas secuenciales cada uno; un lote completo solo se revalida. `report` solo lee y emite JSON a stdout, sin escribir resumen ni informe. El controlador redacta el informe posterior tras revisar evidencia; no se modifican benchmarks anteriores congelados.

El intento v1 en `.phantom/memory-lifecycle-benchmark-v1` falló durante la preparación y quedó en estado `preparing`, **sin inferencias**: el comparador del historial esperaba el salto de línea final de la nota, pero `Knowledge.normalize` aplica `nonempty.trim()` al cuerpo. V2 ajustó esos dos cuerpos esperados con `.trim()` y conservó la igualdad exacta del contenido normalizado; completó la preparación de 180 consultas, **sin sesiones del modelo**. Su fixture telegráfico favorable limita esos datos preliminares: no demuestran continuidad ni mejora end-to-end. V3 mantuvo la normalización esperada y restauró la prosa natural, pero falló **sin inferencias**: `latestWorkspace` comprobaba el bytehash de la semilla y después abría `new Knowledge` y ejecutaba `k.list`; esa validación mutaba la DB y la siguiente comprobación fallaba con `Seed DB changed`. V4 elimina esa apertura/list redundante y conserva la comparación contra la semilla sellada y el hash de `memory-seeds.json`. Las salidas v1, v2 y v3 se conservan íntegras, sin borrar ni reescribir. La preparación y doble validación de v4 quedan pendientes del controlador. Se mantienen las 180 consultas y las 12 inferencias previstas. Si la preparación falla, se conserva la evidencia para revisión del padre, sin ampliar los oráculos.

Checks declarados para esta implementación:

```text
node --check scripts/benchmark-memory-lifecycle.mjs
node scripts/benchmark-memory-lifecycle.mjs prepare
node scripts/benchmark-memory-lifecycle.mjs prepare
```

## Límites preregistrados

Selección lexical puede perder sinónimos; consultas amplias aún pueden saturar el top 100. Fixtures fáciles, dos repeticiones, sin significancia ni extrapolación a producción completa. Los harness añaden contrato/contexto/herramientas frente a native; la comparación causal más acotada es before/after. Fuentes equivalentes no implican coste de acceso idéntico. Actualizar y retirar por el controlador demuestra continuidad y CRUD bajo control, **no decisiones autónomas de qué guardar, autocrecimiento ni autoridad normativa emergente**. Ningún resultado autoriza borrar memoria o modificar normas automáticamente.

## Cierre post-medición: gate experimental y preparación v5

V4 se ejecutó **antes** de introducir el gate `lexicalObservations`. Es el único dataset con sesiones del modelo: 12/12 completadas y aceptadas, cero timeouts y contaminación, según la verificación del padre enlazada en el [informe de resultados](Memory-lifecycle-benchmark-results.md). Su fingerprint es `3cb9a0f9c488b53f78bd7754ed51984d130e4a5eb87f8130347816253a304691`. El preregistro registró HEAD `a3302be77899717700322baa039e1e0dcded41da` y hashes del working tree sucio; las fuentes exactas quedaron capturadas posteriormente en `0449eb5`. Ese commit posterior no fue el HEAD ejecutado en el benchmark.

El resultado no justifica activar el filtro por defecto: la consulta exacta reduce ruido y bytes, pero el objetivo natural mantiene ruido y el sinónimo pierde el relevante; before/after no muestra una mejora end-to-end general. `Knowledge(file, {lexicalObservations = false} = {})` conserva por defecto el comportamiento legacy. Solo el opt-in con expresión exige `ranked.has(record.id)`; sin expresión mantiene exploración por ámbito/evidencia. Normas y validez mantienen su autoridad y gates. Es una opción interna experimental, sin nueva interfaz MCP/CLI, despliegue ni instalación modificada.

El runner importa `BaseKnowledge` y utiliza una subclase local que pasa `{lexicalObservations: true}`. El candidato es idéntico al medido en v4 al activar esa opción; suite, semillas, brazo after y reaperturas usan la subclase. `legacyClass` permanece intacta. No se cambian gold, fixtures, consultas, objetivos ni oráculos.

La salida actual apunta exclusivamente a `.phantom/memory-lifecycle-benchmark-v5`, sin sobrescribir v4 congelado. V5 queda dispuesto para una repetición futura: el cierre solo autoriza **preparación determinista de 180 consultas y su validación idempotente**, sin nuevas inferencias. No hay resultados del modelo v5. Las rutas de validación de semillas siguen siendo de solo lectura: hashes de bytes sellados, sin construir Knowledge ni llamar a `list`.

Checks de cierre encargados al controlador (pendientes hasta su ejecución y comunicación):

```text
node --test test/knowledge.test.mjs test/memory-mcp.test.mjs test/memory-relevance.test.mjs
node --check scripts/benchmark-memory-lifecycle.mjs
node scripts/benchmark-memory-lifecycle.mjs prepare
node scripts/benchmark-memory-lifecycle.mjs prepare
```

Los comandos de lotes en la sección histórica describen v4; no autorizan sesiones v5 durante este cierre. V1 falló por normalización, v2 tuvo fixture favorable y v3 validador mutante: todos tuvieron cero inferencias. La evidencia histórica se conserva sin editar. Próximo experimento propuesto, no realizado: extraer consultas cortas/entidades en momentos de la tarea, fallback exploratorio explícito y evaluar al agente proponiendo noop/add/edit/retire contra gold y evidencia, sin precargar skills.
