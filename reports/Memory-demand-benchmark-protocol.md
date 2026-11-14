# Memory-demand v1 — protocolo EXPERIMENTAL prerregistrado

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

Runner exporta helpers sin efectos main al importar. Comandos disponibles para el operador posterior:

```text
node scripts/benchmark-memory-demand.mjs prepare
node scripts/benchmark-memory-demand.mjs batch0
node scripts/benchmark-memory-demand.mjs batch1
node scripts/benchmark-memory-demand.mjs batch2
node scripts/benchmark-memory-demand.mjs batch3
node scripts/benchmark-memory-demand.mjs batch4
node scripts/benchmark-memory-demand.mjs batch5
node scripts/benchmark-memory-demand.mjs report
```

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
