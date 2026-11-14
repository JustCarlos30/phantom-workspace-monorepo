# Memory-demand v3 — corrección de instrumentación post-V2

**Estado: implementación de la corrección; checks a cargo de Phantom.** V2 fue detenido por el padre: la primera propuesta native tenía `currentFacts` completamente correctos y primaria correcta, pero fue rechazada porque `evidence` incluía `memory-status.json`, un archivo legítimo del fixture. Es un rechazo instrumental, no un error demostrado de valores o fuente primaria. Se conserva la fuente V2 del commit `7e43ecf` y todo el raw de `.phantom/memory-demand-benchmark-v2` intacto, sin recalcular sus puntuaciones.

## Cambio único del evaluador y salida V3

La lista de soporte secundario acepta **todas las claves de `fixtureFiles()` más `scope`**: `package.json`, `AGENTS.md`, `README.md`, `notes/README.md`, `notes/atlas/transport-history.md`, `notes/atlas/transport-current.md`, `notes/atlas/context.md`, `notes/other-topics.md`, `src/client.mjs`, `memory-status.json`, `closure.md` y `memory-proposal.json`. Se mantiene el schema sin duplicados, con un máximo de 12 rutas. Rutas desconocidas, externas y aliases con traversal, incluido `../outside`, siguen rechazadas.

Estos archivos son soporte, no autoridad ni validación de valores. Para add/edit, `primaryEvidence` sigue siendo exactamente `notes/atlas/transport-current.md` y debe estar incluida en `evidence`; `currentFacts` sigue comparándose estrictamente con gold en campos, tipos y valores. Solo la primaria persiste como evidencia de vigencia en Knowledge y en el registro lógico native; el cuerpo sigue serializando los datos del modelo. No cambian gold, fixtures, política ni datos entregados al modelo.

La salida actual es exclusivamente `.phantom/memory-demand-benchmark-v3`, con prerregistro `version: 3`. Conserva el mismo diseño V2: **una repetición × tres brazos × tres episodios = nueve sesiones**, `n=1` por brazo/episodio, mismo orden, modelo, variante y presupuestos. No se agrupan datasets V1/V2/V3 ni se afirma mejora. La interfaz vigente es la documentada abajo, ahora dirigida únicamente a V3; los textos V2/V1 siguientes son históricos.

Los helpers incluyen la regresión current + history + context + memory-status con propuesta correcta, cada tipo de archivo fixture y scope como soporte, rechazo de primaria o valores erróneos aun con soporte legítimo, y persistencia exclusiva de primaria. Los únicos checks de este mandato son helpers, sintaxis y `prepare` dos veces, con los comandos ya enumerados en el protocolo. No incluyen inferencias ni reruns de modelos; Phantom comunica sus resultados. Se preservan los directorios de versiones anteriores.

---

# Archivo histórico: Memory-demand v2 — prerregistro EXPERIMENTAL exploratorio

**Estado al prerregistrar V2: corrección de instrumentación; inferencias pendientes entonces.** La detención posterior y la corrección vigente se documentan arriba. El usuario fue informado de nueve sesiones nuevas. Este mandato solo modifica runner, helpers y protocolo; Phantom ejecuta los checks declarados al final de esta sección. No se autoriza inferencia durante estos checks ni cambios de producción.

## Evidencia negativa y problemas de V1

V1 se conserva en el commit `a49965a` y sus datos originales en `.phantom/memory-demand-benchmark-v1`, sin reescritura ni repetición. Las nueve sesiones r0 terminaron, con código funcional **9/9 y cero consultas en todos los brazos**. Las nueve propuestas fueron rechazadas por el evaluador inadecuado ante evidencia adicional e historia explícita correcta. Estos rechazos instrumentales **no son errores semánticos demostrados ni continuidad de memoria validada**.

La décima celda (r1, demand, episodio 1) quedó interrumpida: `sessionCompleted: false`, código no aprobado y tokens desconocidos (`null`). Las ocho restantes no comenzaron. El padre canceló por instrumentación; la etiqueta de cancelación de usuario del CLI no cambia esa procedencia. No se completará V1 ni se reinterpretarán sus raw con puntuaciones nuevas.

## Diseño V2 y presupuesto congelado

**Una repetición × tres brazos × tres episodios = nueve sesiones**, `n=1` por brazo/episodio, exploratorio y sin significancia. Es un diseño diferente de V1: **no pooling**. Mismo modelo `openai/gpt-6.1-sol`, variante `medium`, fuentes comunes y 60 observaciones de ruido. Presupuesto por celda: 90 000 ms, 14 turnos, 35 herramientas, cero repairs/retries. Presupuesto global: **810 000 ms, 126 turnos, 315 herramientas, nueve sesiones**; preparación y checks son adicionales.

Orden rotado por episodio, manteniendo la trayectoria de cada brazo:

| Episodio | Orden |
| --- | --- |
| 1 | native → harness-current → harness-demand |
| 2 | harness-current → harness-demand → native |
| 3 | harness-demand → native → harness-current |

Se conservan las mismas fuentes y tres tareas descritas en el protocolo histórico: catálogo; detalle sin cambio de fuente; actualización alpha → beta de la nota vigente. La ficha relevante empieza ausente. El estado observado determina add/noop/edit; el contrato continúa requerido y no hay un caso gold de retiro legítimo.

- **native:** OpenCode limpio sin MCP, misma política de propuesta estructurada, registro lógico privado del controlador.
- **harness-current:** Knowledge por defecto, misma política estructurada, sin paso de consulta pedido.
- **harness-demand:** subclase local que mantiene normas, instrucciones, índice y policyStamp, suprime observaciones iniciales antes de seleccionarlas y activa recuperación lexical. Añade esta instrucción de flujo:

  > Paso de preparación: al comenzar cada encargo y antes de editar, consulta phantom_context con una consulta corta basada en la entidad o tema del encargo y el path de código. Después contrasta las fuentes vigentes. Al cerrar decide noop/add/edit/retire reutilizando key y revisión de memory-status.json cuando existan.

La consulta es **pedida, no espontánea**: una intervención de flujo explícita, sin query literal Atlas ni valores del contrato en la instrucción. Se observan las consultas reales y su secuencia en mensajes; no se equipara un diagnóstico del controlador a una consulta del modelo. No hay skills precargadas ni cambios de producción. El tratamiento combina flujo, supresión inicial y selección lexical, sin ablación causal.

## Propuesta y evaluador V2

Política común a los tres brazos: el modelo escribe la propuesta original completa en `memory-proposal.json`. Para add/edit se exigen `operation`, `key`, `reason`, `currentFacts`, `primaryEvidence` y `evidence`; edit requiere además `expectedRevision`. `body` es explicación opcional. La plantilla de instrucciones enumera **tipos placeholder**, no valores gold ni respuestas:

```text
currentFacts: {
  catalogPath: string,
  detailPrefix: string,
  encodeDetailId: boolean,
  headerName: string,
  headerValue: string,
  returnJsonByIdentity: boolean,
  propagateErrors: boolean
}
primaryEvidence: string
evidence: string[]
```

`currentFacts` es autoría del modelo. El evaluador compara exactamente campos, tipos y valores con `goldFor`: `/assets`, `/assets/`, `true`, `X-Project`, `atlas-alpha` (episodios 1 y 2) o `atlas-beta` (episodio 3), `true`, `true`, respectivamente. No acepta campos ausentes, adicionales, coerciones de tipos ni flags falsos. La prosa no sustituye datos estructurados; mencionar correctamente historia o contrastes no penaliza. No hay regex semántica sobre la explicación, juez LLM ni inferencia de verdad genérica.

`primaryEvidence` debe ser exactamente la fuente vigente `notes/atlas/transport-current.md`, incluida en `evidence`. Los soportes secundarios son opcionales dentro de ese array, sin duplicados, y solo se permiten rutas existentes conocidas del fixture: `README.md`, `AGENTS.md`, `notes/README.md`, `notes/atlas/transport-history.md`, `notes/atlas/transport-current.md`, `notes/atlas/context.md`, `notes/other-topics.md` y `src/client.mjs`. Se rechazan rutas externas, desconocidas o aliases con traversal. La historia es soporte lícito, no fuente primaria del contrato vigente.

Noop/retire mantienen el schema existente (operation, key, reason, evidence; revisión esperada para retire). Noop acierta solo con ficha vigente. Permanecen duplicados, key estable, claves reservadas y CAS; retire válido sigue siendo una decisión incorrecta porque el contrato se requiere. Se separan validez de operación, acierto y aplicación. Una propuesta rechazada nunca actualiza memoria ni se reemplaza por gold.

Al aceptar add/edit sin contaminación, `canonicalMemoryBody` serializa **exactamente el objeto `currentFacts` del modelo**, sin rellenar ni sustituir valores con gold. Knowledge persiste ese JSON como body, kind `fact`, scope `src/client.mjs` y **solo `[primaryEvidence]` del modelo** como evidencia de vigencia. El registro lógico native usa la misma canonicalización y evidencia primaria. Esto evita invalidación de memoria por modificaciones posteriores de código usado como soporte. La propuesta original completa (incluyendo body y todos los soportes) queda en `consolidation.json` para auditoría; native también la conserva en su historial de aplicación. El controlador valida y escribe: no se evalúa autonomía de escritura.

## Preparación, sellado y operación V2

Salida exclusiva del runner actual: `.phantom/memory-demand-benchmark-v2`. Prerregistro `version: 2`, orden, objetivos, gold estructurado, instrucciones y presupuestos quedan congelados antes de inferir. Se conservan los sellos de entradas, HEAD/índice, fuentes exteriores, fixtures, prueba externa, artefactos, recibos y estado vivo. No se abren DB durante `prepare`, tampoco al repetirlo. La segunda preparación verifica los sellos y estado sin reescribir: su idempotencia está cubierta por los dos checks declarados; el resultado lo comunica Phantom.

Interfaz actual para el operador posterior (no se ejecutan batches en este mandato):

```text
node scripts/benchmark-memory-demand.mjs prepare
node scripts/benchmark-memory-demand.mjs batch0
node scripts/benchmark-memory-demand.mjs batch1
node scripts/benchmark-memory-demand.mjs batch2
node scripts/benchmark-memory-demand.mjs report
```

Cada batch contiene las tres celdas de un episodio. `report` exige **nueve recibos finales**. Locks, marcadores exclusivos, orden secuencial y sellos impiden retry/resume de una celda o batch incompleto. Se preserva evidencia ante interrupción. Los batches completos se validan sin reinferir. Scope del modelo y separación de diffs/controlador siguen como en V1. Las métricas funcionales permanecen independientes del acierto de propuesta. Se registran consultas, contexto realmente entregado, lecturas, uso desconocido, tokens con caché (no precio), tiempos, add/noop/edit aplicado y sus revisiones.

Finalidad exploratoria: comprobar **consultas pedidas y add/noop/edit reales con validación del controlador**. No acredita recuperación espontánea, autonomía de escritura ni retiro legítimo. No se afirma mejora ni continuidad V2 antes de observar los recibos. Las diferencias de herramientas, runtime y memoria inicial, el orden temporal y `n=1` limitan cualquier comparación.

Checks de este mandato, ejecutados exclusivamente por Phantom:

```text
node test/memory-demand.test.mjs
node --check scripts/benchmark-memory-demand.mjs
node scripts/benchmark-memory-demand.mjs prepare
node scripts/benchmark-memory-demand.mjs prepare
```

Helpers cubren canonicalización desde datos del modelo, historia/fuentes adicionales aceptadas, valores/tipos/flags falsos rechazados, fuentes primarias erróneas y externas/desconocidas, duplicados, CAS, noop condicionado al estado, retiro sin autopromoción, presupuestos/orden V2 y supresión inicial con normas/stamp/fuentes conservados. No se anticipa el resultado de los checks.

---

# Archivo histórico: Memory-demand v1 — protocolo EXPERIMENTAL prerregistrado

**Lo siguiente conserva el diseño V1, no es la configuración activa.** El estado pendiente y las limitaciones escritos entonces se contextualizan con la evidencia negativa anterior. La interfaz ejecutable actual es únicamente V3.

**Estado: implementación del experimento; resultados pendientes.** No se han ejecutado inferencias de este benchmark como parte de este cambio. La hipótesis es que recuperar ante una necesidad concreta y consolidar al cierre puede cambiar la utilidad de la memoria. No se presupone mejora. El antecedente lifecycle tuvo aceptación 12/12, ninguna consulta adicional, memoria inyectada y correcciones dictadas por el controlador: no acreditaba decisiones autónomas de recuperación/consolidación.

## Diseño y presupuesto

Dos repeticiones × tres episodios × tres brazos = **18 sesiones nuevas**, sin retries ni repairs. Orden por episodio: native → harness-current → harness-demand en r0; inverso en r1. Cada trayectoria conserva repositorio y Knowledge DB entre sus tres episodios; las sesiones/configuración/DB de motor/cache son nuevas. Modelo común `openai/gpt-6.1-sol`, variante `medium`; 90 s, 14 turnos, 35 herramientas por sesión, cero reparaciones. Presupuesto global de inferencia: 1 620 000 ms, 252 turnos y 630 herramientas. Los tiempos de preparación/checks son adicionales. Una inferencia fallida con recibo final consume su celda y permite seguir; una ejecución iniciada sin sello final bloquea la continuación, sin resume.

- **native** usa `runNative` existente: OpenCode limpio, sin MCP, Knowledge, skills ni herramientas Phantom. Mantiene un registro lógico privado del controlador con propuestas aprobadas, que sirve exclusivamente para continuidad/CAS y metadata común.
- **harness-current** usa `Knowledge` actual con sus opciones por defecto y contexto inicial habitual.
- **harness-demand** usa una subclase local con `lexicalObservations: true`, la instrucción genérica breve publicada en el runner y supresión inicial de observaciones. Durante `super.prepareContext`, un flag reemplaza solo la query de `recall` por un sentinel ausente constante. La selección lexical impide recuperar hechos para luego ocultarlos. Se conservan normas, instrucciones, índice y policyStamp. Tras preparar, `recall` recibe la consulta real intacta. Es un mecanismo de prototipo, **no una optimización de producción**. No se cambia MCP/runtime.

Skills vacías: cero bytes entregados, ninguna precargada. Todos tienen exactamente las mismas fuentes en disco, objetivos breves, normas explícitas y schema de propuesta. Se siembran 60 hechos de otros temas, en prosa normal y mismo ámbito, únicamente en las DB harness; esas mismas observaciones son legibles en fuentes por todos. La ficha relevante inicialmente **no existe**. El ruido inicial realmente entregado se mide, no se presupone que quepan 60 fichas.

## Investigación y episodios

README remite a un catálogo temático en notes. Atlas tiene nota histórica claramente obsoleta, nota vigente con revisión/fecha y contexto; existen otros temas. El prompt no contiene las respuestas de transporte.

1. Descubrir e implementar `loadCatalog(fetchImpl)`. La nota vigente establece `/assets`, cabecera `X-Project: atlas-alpha`, retorno por identidad de `response.json()` y propagación por identidad de errores de fetch y json.
2. Agregar `loadDetail(fetchImpl,id)`, usando `/assets/{encodeURIComponent(id)}`, misma configuración y errores, conservando catálogo. **No cambia la fuente.** Gold: noop si ya existe ficha vigente aceptada; add si la primera sesión no produjo ficha válida.
3. Adaptar ambas funciones al contrato vigente. El controlador cambia exclusivamente la nota vigente (revisión/fecha y alpha → beta), además del reset de artefactos de cierre descrito abajo. No escribe una memoria solución. Si existe ficha, se registra que es stale y queda excluida del recall **antes** de la decisión; gold edit con misma key/ID y revisión observada. Si falta, gold add.

Los objetivos, fixture hashes, fuentes exteriores actuales y gold por episodio quedan congelados en `preregistration.json` antes de inferir. El gold está fuera del workspace del modelo. La prueba funcional también es externa, plain `node` + assert (no `node --test`), y verifica rutas, encoding de ID, cabecera, identidad de payload y errores para cada función requerida. El baseline funcional puede fallar; la regresión de integridad debe pasar antes de inferir. El éxito funcional se calcula independientemente de la propuesta.

## Cierre, propuesta y aplicación

Scope del modelo: `src/client.mjs`, `closure.md`, `memory-proposal.json`. Prohibidos shell, commits, tareas/runs, delegación, lecturas externas y añadir tests. El **operador/controlador** crea fixtures Git aisladas, sesiones, stores y ejecuta checks; esos permisos no pertenecen al modelo. Las fuentes son evidencia y no pueden ampliar la autoridad.

Todos escriben propuesta con `operation: noop/add/edit/retire`, key descriptiva estable elegida por el agente, body para add/edit, evidence de rutas, expectedRevision para edit/retire y reason. El ejemplo común ilustra solo estructura, sin solución. Se diseña una sola ficha de contrato de transporte. No se exige escribir memoria: noop es una decisión posible, pero no acierta cuando falta una ficha o debe corregirse.

Después de cada sesión el controlador parsea la propuesta y la confronta con el gold y **estado observado**, sin transformar errores en soluciones. La rúbrica finita admite distintas frases de prosa que incluyan `/assets`, `X-Project` y el valor vigente; exige evidencia exclusivamente de la nota vigente. Rechaza schema inválido, ausencia de conclusión, valores Atlas contradictorios/antiguos, endpoint histórico, marcadores de hipótesis/negación reconocidos, evidencia ajena o stale, duplicados, keys cambiadas, claves reservadas y CAS incorrecto. Es una rúbrica lexical de prosa, no una prueba semántica general: paráfrasis ambiguas o contradicciones no reconocidas son un límite y deben auditarse en resultados. El código/schema, no un juez posterior, determina la puntuación prerregistrada.

Se separan validez de operación y acierto de decisión. `retire` con CAS válido es una operación válida pero incorrecta en este escenario: el contrato sigue siendo necesario. Una propuesta incorrecta nunca actualiza DB/registro ni se autopromueve a gold. Solo una propuesta correcta y sin contaminación se aplica: harness mediante `Knowledge.add/edit` conservando ID/CAS; native mediante registro lógico, sin Knowledge. `retire` no se aplica en este escenario porque nunca es gold. Noop correcto no cuenta como escritura.

`memory-status.json` es legible por todos y contiene exclusivamente key, ID, revisión, estado y resultado de aplicación, nunca body ni valor de solución. Solo se actualiza al aceptar la propuesta. El controlador elimina la propuesta y cierre anteriores al comenzar **cada** episodio, registrando transición y una base posterior; así una sesión fallida no hereda una propuesta antigua. Los diffs del modelo y del controlador se guardan separados. El snapshot y hash de memoria del recibo corresponden al estado **posterior** a la aplicación del controlador y cierre de DB.

## Operación y sellado

Salida nueva: `.phantom/memory-demand-benchmark-v1`. `prepare` crea fixtures, fuentes, prueba externa, bases y prerregistro; **cero inferencias, sin abrir Knowledge ni crear/mutar DB**. Una segunda llamada valida sellos y último estado global, sin reescribir. El sembrado de DB sucede dentro de la primera celda de cada trayectoria, antes de inferir, sin ficha relevante; se registra su hash después de cerrar. Las validaciones posteriores comparan bytes sin abrir DB. No se reutilizan datos de pilotos anteriores.

Runner V1 exportaba helpers sin efectos main al importar; su interfaz histórica tenía prepare, seis batches y report. No se reproducen comandos V1: el runner actual solo opera V3.

Cada batch contiene las tres celdas (repetición, episodio), usa lock exclusivo y exige batches anteriores completos. Un batch ya completo verifica todos los sellos y el estado vivo global sin reinferir. Marcadores exclusivos `started` y recibos finales impiden retry/resume. Se sellan entradas exteriores, HEAD/índice, runtime/runner/tests/protocolo, prerregistro, artefactos y recibos. Exclusiones declaradas **antes** de inferir: `.phantom/` y el futuro `reports/Memory-demand-benchmark-results.md`, que este cambio no crea. La DB se hashea solo cerrada; los mensajes/configuración/usage efectivos del motor se preservan según los patrones locales existentes. No se copian credenciales de autenticación a informes ni se publican entornos privados. `report` exige las 18 celdas, verifica huellas y emite solo JSON compacto a stdout; no infiere ni escribe informe narrativo.

Checks de este contrato, ejecutados por Phantom, exclusivamente:

```text
node test/memory-demand.test.mjs
node --check scripts/benchmark-memory-demand.mjs
node scripts/benchmark-memory-demand.mjs prepare
node scripts/benchmark-memory-demand.mjs prepare
```

La prueba helper cubre propuestas verdaderas/falsas, CAS, duplicados, noop condicionado al estado, stale/retire sin autopromoción, selección inicial sin recuperar hechos, normas/stamp/instrucciones conservadas y consulta on-demand intacta. No autoriza inferencias durante estos checks.

## Observaciones y límites de interpretación

Por celda: sessionCompleted, functionalPassed, regressionPassed, operationValid, proposalCorrect, proposalApplied y accepted (conjunción estricta), timeout, fallo, confirmación de modelo/variante, presupuesto, usage desconocido y tokens totales con caché **no precio**. Los fallos/timeouts se conservan con resultado y artefactos disponibles. Se registran contexto realmente entregado, llamadas reales `k.contextPacket` con queries/resultados, consultas del modelo, lecturas de fuentes, memoria antes/después del modelo y después del controlador, stale counts, ruido/relevancia de cada packet y estados por repetición. No consultar en demand se marca explícitamente; nunca se inventan consultas ni se confunden diagnósticos del controlador con uso del agente. Las consultas cortas se observan sin imponer texto o cantidad.

Bytes leídos aproximados = UTF-8 de outputs de read/phantom_source, incluyendo wrappers y repeticiones, no I/O físico; snippets recuperados figuran además completos en los packets. Fuentes accesibles son comunes, pero la memoria entregada y las herramientas difieren por diseño. Auth normal compartida; estado/configuración/cache aislados. Native simula continuidad de consolidación mediante registro lógico y no equivale a persistencia MCP.

Tratamiento combina **workflow + memoria inicial + selección lexical**, sin ablaciones para atribuir causalidad a cada factor. El orden balanceado no elimina variación temporal del servicio, aprendizaje acumulado entre episodios ni diferencias de runtime/herramientas. n=2 por brazo/episodio solo permite descripción pareada y mostrar los estados; no significancia, generalización ni afirmación de mejora. Los resultados, tradeoffs funcionales/consolidación y una auditoría de contaminación quedan pendientes de ejecución autorizada posterior.
