# Evidencia empírica: memoria persistente e indexación para agentes

## 1. ¿Qué demuestra la evidencia y qué no demuestra?

### Takeaway

La evidencia revisada respalda recuperar contexto relevante y conservar información entre sesiones, pero no demuestra que un MCP especializado de memoria mejore universalmente a un coding agent moderno con archivos, grep, Git y buenas notas. La evidencia más favorable a Mem0/Zep es QA conversacional; la evidencia directa de código distingue beneficios de retrieval y feedback de los efectos, a veces nulos o negativos, de añadir contexto.

### Cited Findings

**Alcance y fecha.** Corte solicitado: **4 de noviembre de 2026**. Se consultaron directamente las URLs citadas; las versiones utilizadas son anteriores al corte. No hay buscador dedicado disponible: el intento de descubrimiento mediante búsqueda web de arXiv agotó el tiempo. Esta es una revisión dirigida, no una búsqueda sistemática ni una garantía de cobertura de publicaciones hasta noviembre de 2026. Un resultado local de herramientas permitió descubrir el estudio AGENTS.md; sus datos se verificaron después contra arXiv, incluida la versión v3. Las URLs de las tablas corresponden a páginas que respondieron y cuyo contenido se leyó; no implica ejecutar sus repositorios.

**Fechas verificadas:** LoCoMo v1, 27-02-2024; LongMemEval v1, 14-10-2024, v2, 04-03-2025; Mem0 v1, 28-04-2025; Zep v1, 20-01-2025; Agentless v1, 01-07-2024, v2, 29-10-2024. RepoCoder HTML v3 fechado 20-10-2023 y Reflexion HTML v4 fechado 10-10-2023. AGENTS.md v1, 12-02-2026, v3, 29-09-2026. Anthropic, 29-09-2025. Se usan versiones explícitas para separar resultados históricos de páginas de producto actuales. [LoCoMo](https://arxiv.org/abs/2402.17753), [LongMemEval](https://arxiv.org/abs/2410.10813), [Mem0](https://arxiv.org/abs/2504.19413), [Zep](https://arxiv.org/abs/2501.13956), [Agentless](https://arxiv.org/abs/2407.01489), [RepoCoder](https://arxiv.org/html/2303.12570v3), [Reflexion](https://arxiv.org/html/2303.11366v4), [historial AGENTS.md](https://arxiv.org/abs/2602.11988v1), [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

#### Tabla de estudios y denominadores

| Estudio / fecha / fuente primaria | Tarea y muestra | Baseline | Métrica y resultado verificable | Limitación para decidir sobre un MCP de coding |
|---|---|---|---|---|
| [LoCoMo v1, 2024](https://arxiv.org/html/2402.17753v1), tablas 2–3 | QA sobre 50 conversaciones generadas y editadas por humanos; media 304,9 turnos, 19,3 sesiones, 9.209 tokens | GPT-3.5 con contexto limitado; GPT-3.5-turbo-16K; RAG sobre diálogo, observaciones o resúmenes | F1 global: contexto largo 16K **37,8**; RAG diálogo top-25 **35,8**; observaciones top-5 **41,4**; resúmenes top-5 **32,5**; humanos **87,9** | F1 léxico, modelos antiguos, diálogos sociales sintéticos; no cambios de código ni continuidad de trabajo. No confundir estos 50 diálogos con los 10 de la evaluación Mem0 |
| [LongMemEval v2, 2025](https://arxiv.org/html/2410.10813v2), figura 3 y §5 | 500 preguntas; extracción, razonamiento multisesión/temporal, actualizaciones y abstención. S: ~115k tokens/pregunta; M: ~1,5M | Contexto completo vs sesiones de evidencia exclusivamente; variantes de índice/retrieval/lectura | GPT-4o sin Chain-of-Note: **87,0% oracle → 60,6% S**, −26,4 puntos; caída relativa **30,3%**. Con CoN: **92,4% → 64,0%** | Oracle conoce la evidencia: no es una solución desplegable. Historias construidas con evidencia insertada entre distractores; QA con juez LLM, no productividad coding |
| [Mem0 v1, 2025](https://arxiv.org/html/2504.19413v1), tabla 2 | QA LoCoMo sobre **10 conversaciones**, media ~26k tokens; excluye preguntas adversariales; GPT-4o-mini | ChatGPT memory; RAG denso con tamaños 128–8192 y k=1/2; contexto completo | J global: OpenAI **52,90**, RAG 256×2 **60,97**, Zep **65,99**, Mem0 **66,88**, Mem0g **68,44**, contexto completo **72,90** | Autores del proveedor; solo 10 historias; juez LLM. RAG no es búsqueda híbrida optimizada ni coding agent con grep. ChatGPT memory se ingiere vía interfaz: no API equivalente |
| [Mem0 v1, tabla 2 y §4.5](https://arxiv.org/html/2504.19413v1) | Eficiencia al responder esas preguntas | Contexto completo, media 26.031 tokens | Mem0: **1.764 tokens recuperados**, p95 total **1,440 s**; completo: **17,117 s**. Mem0g: **3.616 tokens**, **2,590 s** | Tokens de contexto recuperado, no factura total con extracción, consolidación, embeddings, almacenamiento e invalidaciones. Latencia de consulta no equivale a latencia de escritura a disponibilidad |
| [Zep/Graphiti v1, 2025](https://arxiv.org/html/2501.13956v1), tabla 1 | DMR: 500 conversaciones, cinco sesiones de hasta 12 mensajes; una pregunta por conversación | MemGPT, resúmenes, contexto completo | GPT-4-turbo: MemGPT **93,4%**, completo **94,4%**, Zep **94,8%**. GPT-4o-mini: completo **98,0%**, Zep **98,2%** | Saturación: diferencia Zep/completo mini de **0,2 puntos**, equivalente a una pregunta sobre 500. Los propios autores reconocen que cabe fácilmente en contexto |
| [Zep/Graphiti v1, tablas 2–3](https://arxiv.org/html/2501.13956v1) | LongMemEval S, ~115k tokens de historia | Mismo modelo con contexto completo | GPT-4o: **60,2% → 71,2%**, +11,0 puntos; latencia **28,9 → 2,58 s**; contexto **115k → 1,6k**. Mini: **55,4% → 63,8%**, +8,4 puntos; **31,3 → 3,20 s** | Proveedor evalúa su producto; compara sistema completo con contexto completo, no ablación grafo vs híbrido sin grafo. No coste total de ingestión. Mediciones dic-2024/ene-2025 |
| [RepoCoder v3, 2023](https://arxiv.org/html/2303.12570v3), tabla 3 | Completar funciones Python: **373 funciones de seis repos**, validación mediante tests | GPT-3.5-Turbo solo contexto del archivo; RAG primera iteración | Pass rate: **23,32%** in-file, **38,34%** primera recuperación, **42,63%** dos iteraciones; +19,31 puntos vs in-file y +4,29 vs RAG de una iteración | Evidencia directa de retrieval para código, no memoria de sesiones ni agente autónomo moderno. Baseline in-file es más débil que agente con herramientas. Retrieval principal es **sparse/Jaccard**, no requiere embeddings |
| [Reflexion v4, 2023](https://arxiv.org/html/2303.11366v4), tablas 1–3 | Generación de funciones, tests autogenerados, feedback y reflexión entre intentos | GPT-4 generación directa y ablaciones | HumanEval Python **80,1% → 91,0%**. MBPP Python **80,1% → 77,1%**. En 50 problemas difíciles de HumanEval Rust: base **60%**, sin tests **52%**, sin reflexión **60%**, completo **68%** | Un envío final evaluado con tests ocultos, pero varios intentos internos: pass@1 no significa una sola llamada. Memoria de una experiencia en coding, no almacén multisesión. Cambian feedback y cómputo además de memoria |
| [Evaluating AGENTS.md v3, 29-09-2026](https://arxiv.org/html/2602.11988v3), §4, tablas 2–3 | Cuatro combinaciones agente/modelo; SWE-bench Lite **300 tareas / 11 repos** y CTXbench **138 / 12 repos** | Sin archivo de contexto vs generado vs comprometido por desarrollador | Sin mejora significativa de resolución: None/LLM **p=0,87** en SWE y **p=0,37** en CTX; None/Dev **p=0,21**. Generados aumentan coste medio **20% / 23%**, respectivamente | Contraste ajeno a Mem0/Zep; mide contexto estático inyectado, no retrieval selectivo ni memoria incremental. Una ejecución por agente/tarea; Python; tareas/tests CTX parcialmente generados y revisados |
| [Agentless v2, 2024](https://arxiv.org/abs/2407.01489) | Reparación de issues en SWE-bench Lite | Agentes open-source disponibles entonces | **96/300 = 32,00%** resueltos; coste reportado **$0,70** por tarea | Aquí solo se revisó abstract/ficha. Referencia de baseline simple de localización/reparación/validación, no experimento de memoria y no cifra competitiva actual |
| [Anthropic Engineering, 29-09-2025](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | Experiencia de ingeniería de agentes de horizonte largo y Claude Code | Búsqueda just-in-time, notas, compactación y combinaciones | Describe CLAUDE.md + glob/grep; notas persistentes externas; compactación que conserva decisiones y bugs | Fuente primaria de implementación, comercial, **sin ablación cuantitativa** que demuestre superioridad de grep o de notas frente a un MCP |

#### Qué significan realmente los porcentajes comerciales

- **Mem0 «26% mejor»**: `(66,88−52,90)/52,90 = 26,43%` relativo en J contra la variante **OpenAI memory** de su experimento; diferencia absoluta **13,98 puntos**. No es contra GPT-4 en general, ni contra contexto completo, ni +26% de issues resueltos. Contra el mejor RAG de tabla 2: **+5,91 puntos**. Contra completo: **−6,02 puntos**. [Mem0, tabla 2](https://arxiv.org/html/2504.19413v1).
- **Mem0 ahorro**: de 26.031 a 1.764 tokens recuperados = **93,22% menos contexto**; de 17,117 a 1,440 s p95 = **91,59% menos latencia de consulta**. Cálculos sobre la tabla, no estimación de ahorro total en dólares. Agregar grafo gana **1,56 puntos J** (68,44−66,88), duplica aproximadamente contexto y sube p95 de 1,44 a 2,59 s. Además empeora single-hop y multi-hop en tabla 1: grafo no gana universalmente. [Mem0](https://arxiv.org/html/2504.19413v1).
- **Zep «hasta 18,5%»**: tabla 2 pasa de 60,2 a 71,2: **+11 puntos**, ~**18,27% relativo** usando las cifras redondeadas. No +18,5 puntos. Para preguntas multisesión con GPT-4o: **44,3 → 57,9%**, +13,6 puntos; para información del assistant: **94,6 → 80,4%**, −14,2 puntos. [Zep, tablas 2–3](https://arxiv.org/html/2501.13956v1).
- **No agregar benchmarks como si midieran lo mismo**: LoCoMo original usa F1 y 50 conversaciones ~9k tokens; Mem0 evalúa diez conversaciones ~26k con J y sin adversariales; LongMemEval tiene 500 preguntas e historias mucho más largas. No comparar directamente sus porcentajes. [LoCoMo](https://arxiv.org/html/2402.17753v1), [Mem0](https://arxiv.org/html/2504.19413v1), [LongMemEval](https://arxiv.org/html/2410.10813v2).
- **Cambió la interpretación estadística de AGENTS.md**: v1 enfatizaba caídas; v3 incorpora pruebas y concluye que no hay mejora significativa de resolución frente a no archivo. Sería incorrecto presentar la caída como daño universal demostrado. El coste adicional sí es significativo en su análisis. [v1](https://arxiv.org/html/2602.11988v1), [v3](https://arxiv.org/html/2602.11988v3).

### Inferences

- **Confianza moderada:** seleccionar evidencia reduce mucho el contexto de consulta frente a reenviar todo el historial; puede mejorar QA en historias largas. La magnitud depende de longitud, lector, recuperación, caché y tarea.
- **Confianza moderada:** retrieval sirve para código cuando descubre APIs, ejemplos y dependencias fuera del archivo; RepoCoder demuestra un mecanismo útil, no una mejora estimable del mismo tamaño para un agente de 2026.
- **Confianza baja:** memoria semántica automática aporta beneficio neto adicional sobre índice híbrido + notas mantenidas. Ninguno de los estudios anteriores aísla esa comparación para continuidad coding multisesión.
- La continuidad tiene al menos tres resultados distintos: recordar un dato; respetar una decisión al actuar; terminar bien la siguiente tarea con menos trabajo. Los benchmarks de QA validan principalmente el primero y parte del razonamiento necesario para el segundo. No prueban el tercero.

### Gaps

- No se verificó una réplica independiente de las cifras de Mem0 o Zep bajo un mismo harness, modelo y protocolo. LongMemEval/LoCoMo son contraste metodológico externo, no réplicas del producto. Mem0 evaluar Zep es comparación entre competidores, no validación independiente.
- No se verificó un estudio que compare exactamente archivos/grep, índice sin memoria e índice+memoria en programación con reinicios reales de sesión. No equivale a afirmar que no exista.
- La búsqueda de coding quedó limitada a fuentes identificables directamente y un estudio de 2026 descubierto localmente; no hay cobertura exhaustiva de 2025–2026 ni base para declarar un estado del arte al corte.
- Faltan denominadores por subgrupo y análisis de variación entre usuarios/repos en varias afirmaciones comerciales; miles de preguntas sobre diez conversaciones no son miles de historias independientes.

## 2. ¿Dónde aporta frente a archivos, grep, búsqueda híbrida, contexto largo y resúmenes?

### Takeaway

El valor potencial está en encontrar y reutilizar información costosa de redescubrir, especialmente decisiones, restricciones y pruebas fallidas que el código no explica. Los archivos ya son memoria persistente: el diferencial de un MCP debe ser selección, actualización y trazabilidad; guardar texto o envolver búsqueda en MCP no demuestra por sí mismo un beneficio.

### Cited Findings

- **Frente a contexto largo:** no hay ganador universal. Mem0 pierde calidad contra contexto completo en ~26k tokens; Zep mejora calidad contra completo en ~115k. LongMemEval encuentra 87,0→60,6% al pasar de evidencia oracle a historia S con GPT-4o. Longitud y ruido importan, pero no se puede atribuir toda diferencia al grafo o a la persistencia. [Mem0](https://arxiv.org/html/2504.19413v1), [Zep](https://arxiv.org/html/2501.13956v1), [LongMemEval](https://arxiv.org/html/2410.10813v2).
- **Frente a resúmenes:** LongMemEval encuentra que reducir a hechos pierde información y perjudica el agregado aunque ayude en multisesión; propone conservar rondas y enriquecer claves. LoCoMo obtiene F1 32,5 con resúmenes top-5 frente a 41,4 con observaciones top-5. La unidad y presupuesto no son idénticos: es evidencia de tradeoff, no ranking universal. [LongMemEval §5.2–5.3](https://arxiv.org/html/2410.10813v2), [LoCoMo tabla 3](https://arxiv.org/html/2402.17753v1).
- **Frente a grep y archivos:** Anthropic describe un agente de producción basado en referencias, archivos y búsqueda just-in-time, complementado por notas y compactación. Eso establece que existe una alternativa operacional plausible y barata; no prueba superioridad experimental. [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- **Frente a búsqueda híbrida:** Zep combina BM25, vectores, recorrido de grafo y reranking. El experimento mide el conjunto: no identifica cuánto aporta cada parte. El RAG de Mem0 es denso de chunks y k=1/2; no representa una optimización exhaustiva de híbrido. RepoCoder obtiene sus resultados principales con Jaccard y reporta rendimiento equivalente con el retriever denso probado. [Zep §3](https://arxiv.org/html/2501.13956v1), [Mem0 §3.3](https://arxiv.org/html/2504.19413v1), [RepoCoder §4.2 y §5.1](https://arxiv.org/html/2303.12570v3).
- **Personalización:** LongMemEval incluye preguntas de preferencias. En Zep/GPT-4o el subgrupo pasa de 20,0 a 56,7%; esto es QA/rúbrica sobre preferencias, no satisfacción longitudinal ni reducción medida de correcciones de un programador. [LongMemEval](https://arxiv.org/html/2410.10813v2), [Zep tabla 3](https://arxiv.org/html/2501.13956v1).
- **Extracción y contradicciones:** Mem0 usa LLM para ADD/UPDATE/DELETE/NOOP. Graphiti extrae entidades/hechos, resuelve identidades y contradicciones y conserva tiempos de vigencia/transacción; la arquitectura prioriza información nueva para invalidar aristas. Son mecanismos de gestión, no tasas demostradas de eliminación de errores. [Mem0 §2](https://arxiv.org/html/2504.19413v1), [Zep §2](https://arxiv.org/html/2501.13956v1).
- **Obsolescencia e ingestión:** Zep mantiene episodios originales y relaciones temporales; Mem0 reporta incidencias de resultados diferentes tras esperar horas en el Zep evaluado, y un footprint medio de 7k tokens Mem0, 14k con grafo y >600k en Zep. Este último reporte procede del competidor, describe almacenamiento representado como tokens, **no tokens LLM facturados**, y no se replicó: no usarlo como coste actual de Graphiti. [Zep §2.1–2.3](https://arxiv.org/html/2501.13956v1), [Mem0 §4.5](https://arxiv.org/html/2504.19413v1).
- **Recuperación irrelevante y consolidación errónea:** en LoCoMo subir observaciones de top-5 a top-50 reduce F1 41,4→37,8; se identifican atribuciones de speaker erróneas, detalles inventados y selección de eventos insignificantes. En Reflexion MBPP empeora y los autores relacionan fallos con tests autogenerados que validan soluciones incorrectas. [LoCoMo §6](https://arxiv.org/html/2402.17753v1), [Reflexion §4.3](https://arxiv.org/html/2303.11366v4).

### Inferences

**Recomendación de producto, pendiente del piloto:** un MCP acotado a índice y memoria es razonable como experimento. Empezaría por estas propiedades:

1. Fuentes originales conservadas: repo/documentación, sesiones, ADR y notas; el índice es reconstruible y cada resultado cita ruta/rango/fecha y versión.
2. Índice incremental léxico primero; vectores como complemento medido para preguntas conceptuales. Identificadores, rutas y errores exactos necesitan buen acceso literal. Un índice híbrido es una hipótesis de diseño, no un requisito demostrado por estos papers.
3. Memorias pequeñas: decisión + motivo + alternativas rechazadas + alcance + evidencia. Separar preferencia explícita, hecho verificado, hipótesis y estado pendiente. No convertir una propuesta del assistant en decisión del usuario.
4. `valid_from`, `supersedes`, repo/branch/commit y estado vigente/obsoleto/en conflicto. El código y tests actuales verifican hechos de implementación; un recuerdo antiguo no los reemplaza. Una decisión vigente del usuario puede seguir siendo normativa aunque el código aún no la cumpla.
5. Recuperación bajo demanda y presupuesto pequeño; posibilidad de cero resultados. Mantener lectura de archivos/grep para confirmar y ampliar. Evitar inyectar automáticamente todo el perfil o la historia del proyecto.
6. Escrituras inicialmente al cerrar hitos o ante decisiones explícitas; medir extracción antes de automatizarla a cada turno. Guardar errores diagnosticados con evidencia, no «lecciones» derivadas de tests no fiables.

**Dónde espero mayor aporte:** razones de arquitectura ausentes del código, restricciones de compatibilidad, comandos de entorno difíciles de descubrir, enfoques descartados, estado de una tarea suspendida y preferencias explícitas repetidas. **Dónde espero poco:** hechos presentes claramente en archivos actuales y consultas por símbolo que grep ya resuelve barato. Son predicciones para el piloto, no resultados empíricos.

**Coste marginal correcto:** `ingestión inicial + actualizaciones + extracción/consolidación + embeddings/rerank + almacenamiento/operación + consultas + reparación de errores`. El ahorro de consulta solo compensa si se reutiliza suficientemente lo ingerido. Punto de equilibrio aproximado: `N × (coste consulta baseline − coste consulta nueva) > ingestión + mantenimiento`, siempre que la calidad no empeore. Medir caché de prompts, razonamiento y tokens de salida; comprimir contexto no implica idéntico ahorro de factura.

### Gaps

- No hay cifra robusta revisada de retención correcta de decisiones arquitectónicas durante meses, tasa de contradicciones por commit, reducción de interrupciones humanas o retorno económico de mantenimiento.
- No hay base para exigir un grafo temporal completo al inicio: sus ventajas específicas en coding sobre filtros temporales y registros versionados siguen sin aislarse.
- Las publicaciones de producto no permiten estimar coste ni latencia de tu MCP sin definir modelo, volumen, hardware y patrón de reutilización. MCP es interfaz de integración; su beneficio causal no se midió aquí.

## 3. ¿Cómo medir el aporte marginal con un piloto económico?

### Takeaway

Comparar las mismas continuaciones de trabajo en tres condiciones, con el mismo conocimiento de origen y presupuesto, permite distinguir ahorro de búsqueda de memoria útil. Un piloto de 12 casos y 36 continuaciones sirve para decidir si iterar, no para publicar porcentajes generales.

### Cited Findings

- La separación índice–retrieval–lector de LongMemEval permite localizar si falla guardar, encontrar o usar la evidencia; sus etiquetas de ubicación permiten medir recall además de calidad final. [LongMemEval §3–5](https://arxiv.org/html/2410.10813v2).
- RepoCoder valida funciones con ejecución, y AGENTS.md mide resolución, pasos y coste: recuperar bien o seguir instrucciones no garantiza terminar mejor. [RepoCoder](https://arxiv.org/html/2303.12570v3), [AGENTS.md v3](https://arxiv.org/html/2602.11988v3).
- Las ablaciones de Reflexion muestran por qué hay que controlar feedback y cómputo, no comparar «más memoria y más intentos» con una generación directa como si solo cambiara la persistencia. [Reflexion §4.3](https://arxiv.org/html/2303.11366v4).

### Inferences

#### Diseño propuesto; cifras de planificación, no resultados

**Muestra:** 12 continuaciones reales pequeñas de 2–3 repos propios, tomadas de sesiones ya realizadas y con commit de partida reproducible. Dos casos por categoría: localizar/usar una API existente; retomar implementación incompleta; recordar decisión y motivo; no repetir intento fallido; respetar preferencia explícita; manejar corrección/obsolescencia. Incluir casos donde memoria no debería ayudar. No seleccionar solo fallos conocidos del baseline.

**Preparación común:** congelar repo, issue, conversación previa y archivos de notas/ADR. Crear una continuación nueva sin transcript en contexto. Todos los brazos acceden a los mismos originales; ninguno ve commits, solución, tests ocultos ni mensajes futuros. Un mismo punto de control previo produce notas y memorias antes de conocer la continuación. Si C usa extracción automática, congelar y registrar su salida y coste.

| Brazo | Disponible al agente | Contraste |
|---|---|---|
| A — baseline competente | Lectura/edición, glob/grep, Git permitido, documentación y un handoff breve/NOTES.md con comandos, decisiones y pendientes; transcripts archivados accesibles por lectura/grep | Baseline realista de archivos persistentes y resumen, no agente deliberadamente amnésico |
| B — índice sin memoria derivada | Todo A + búsqueda sobre código, docs, notas y transcripts originales; mismo snapshot; índice léxico + semántico si es barato | B−A estima utilidad de indexar/recuperar |
| C — índice + memoria | Todo B + decisiones/hechos/estado derivados, versionados y citados; mismo retriever, filtros y presupuesto combinado | C−B estima utilidad marginal de extracción/consolidación de memoria |

**Controles:** mismo modelo/versionado, harness, herramientas de edición/test, temperatura, límites de tiempo y tokens. B y C comparten presupuesto máximo recuperado —p. ej. 3k tokens— y misma política de consulta; C debe repartirlo entre originales y recuerdos. Ninguna condición recibe un modelo mejor ni intentos adicionales. El handoff breve existe en todos: C compite contra resúmenes útiles, no solo contra historial bruto.

**Ejecución barata:** una corrida por caso y brazo, orden aleatorio, entornos aislados = **36 continuaciones**. Tope orientativo 8 minutos/continuación y presupuesto monetario fijado con la tarifa real disponible. Inspeccionar 2 casos antes solo para detectar errores del harness, excluirlos de la muestra final o congelar configuración antes de medir. Si dos brazos quedan cerca y la decisión depende de ello, repetir únicamente casos discordantes y reportarlos como diagnóstico, no como muestra independiente ni selección de ganadores.

**Métricas primarias, registradas antes:**

- Éxito `n/12`: tests de aceptación y regresión, más rúbrica corta de restricciones/decisiones; una solución que pasa tests pero viola una decisión requerida no cuenta como éxito completo. Registrar ambos componentes por separado.
- Tokens reales totales de entrada, caché, razonamiento y salida; coste de herramientas/modelos; ingestión y mantenimiento separados y amortizados a 1, 5 y 20 usos del mismo corpus. Calcular coste por éxito sobre todo el gasto, incluidos fallos.
- Tiempo end-to-end por continuación y tiempo hasta primera acción útil; mediana y rango de 12 casos. Con esta muestra no reportar p95 como estimación estable.

**Diagnóstico secundario:** pasos de búsqueda/lectura, reexploraciones repetidas, correcciones y minutos humanos; recall@k de evidencia necesaria y precisión de los recuerdos usados; afirmaciones sin fuente; selección de decisión obsoleta; contradicciones detectadas/omitidas; tiempo desde escritura hasta poder recuperar el recuerdo. Etiquetar un conjunto mínimo de evidencias por caso antes de ejecutar; revisar causalidad en trazas, no aceptar «memoria utilizada» autodeclarada.

**Microprueba de memoria de escritura:** auditar hasta 20 recuerdos derivados de esos historiales contra su cita, tipo y vigencia. Contar falsos hechos, omisiones críticas, duplicados y conflictos. Este control barato detecta una mala extracción que una métrica de retrieval sobre recuerdos ya preparados podría ocultar.

**Lectura de resultados:** tabla por caso con A/B/C, éxito, coste, tiempo, evidencia y error. Reportar victorias/empates/derrotas pareadas y fracciones; con 12 casos, un solo caso son 8,3 puntos. No inferir significancia ni generalidad de diferencias pequeñas. Propuesta de criterio de producto: mantener B si ahorra claramente exploración/coste con calidad equivalente; añadir C si rescata al menos dos continuaciones realmente dependientes de historia sin introducir fallos críticos nuevos, o reduce ~20% el coste/tiempo mediano a calidad equivalente. Son umbrales prácticos elegidos de antemano, no umbrales estadísticos.

**Atribución y siguiente paso:** si B mejora y C no, el resultado favorece un MCP de indexación. Si C solo gana con información que A/B no podían consultar, corregir la igualdad de fuentes y repetir esos casos. Si C gana por seleccionar hechos desde las mismas fuentes, inspeccionar si una mejora pequeña del handoff/ADR obtiene lo mismo antes de ampliar infraestructura. Si interesa aislar almacenamiento de extracción, renderizar las mismas memorias C como Markdown accesible a grep y reejecutar 2–3 casos: prueba diagnóstica barata, no cuarto brazo completo.

**Decisión recomendada hoy:** construir primero una prueba mínima de índice reconstruible y registros de decisiones con procedencia. Invertir en extracción automática, consolidación compleja o grafos después de observar C−B positivo. El argumento de valor defendible es menos redescubrimiento y mejores continuaciones verificadas; no trasladar porcentajes de LoCoMo al éxito de programación.

### Gaps

- El piloto no se ejecutó en esta investigación y no hay mediciones del repositorio del usuario. Los presupuestos y criterios son propuestas.
- Doce casos pueden detectar defectos y efectos grandes, pero no mejoras marginales pequeñas, personalización durante meses ni rendimiento a escala. La siguiente inversión debería depender del patrón de fallos observado, no de ampliar automáticamente la campaña.
