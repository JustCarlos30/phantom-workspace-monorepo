# MCP de indexación y memoria desacoplado del harness: diseño y valor diferencial

## 1. ¿Qué aporta MCP y qué soluciones públicas ya cubren parte del problema?

### Takeaway

MCP aporta una interfaz interoperable de descubrimiento y acceso al contexto; la selección, escritura, consolidación y vigencia de la memoria siguen siendo lógica del servicio y de su integración con el cliente. La oportunidad propuesta es continuidad verificable entre harnesses y snapshots de código, no simplemente «búsqueda + recuerdos por MCP».

### Cited Findings

**Alcance y corte.** Investigación pública consultada el **4 de noviembre de 2026**. No se dispone del código de Nahual: no se atribuyen a Nahual arquitectura, funcionalidades, calidad ni limitaciones. Las referencias a documentación viva describen lo observado en esta consulta, no una auditoría de todos los paquetes publicados ni una captura histórica inmutable.

- **Versión MCP verificada:** la página oficial marca `2026-07-28` como revisión **current**. El identificador fecha cambios incompatibles, no cada actualización compatible. Esta revisión usa metadatos por petición y `server/discover`; contempla compatibilidad con la inicialización de `2025-11-25` y anteriores. No sería correcto diseñar hoy suponiendo que todos los clientes usan exclusivamente el handshake de 2025. — [Versioning](https://modelcontextprotocol.io/specification/versioning).
- **Tools:** descubrimiento mediante `tools/list`, ejecución mediante `tools/call`, esquemas de entrada/salida y contenido estructurado. El modelo de interacción se describe como controlado por el modelo, pero la especificación no impone una interfaz concreta. La revisión actual recomienda estado explícito mediante identificadores: no hay sesión de protocolo en la que confiar para relacionar llamadas. — [Tools, revisión 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).
- **Resources:** datos identificados por URI y recuperables mediante `resources/read`; el host decide cómo incorporarlos. Suscripciones y notificaciones permiten avisar de cambios, pero el flujo documentado requiere que el cliente vuelva a leer. Publicar un recurso no equivale a incorporarlo automáticamente al contexto del modelo. — [Resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources).
- **Prompts:** plantillas descubribles y parametrizables, orientadas a selección por el usuario; no son un hook universal que se ejecute en cada turno. — [Prompts](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts).
- **Roots no es aislamiento:** la especificación dice expresamente que son orientación informativa y no control de acceso, y que el protocolo no obliga al servidor a permanecer dentro de ellas. Además, `roots` está **deprecado desde 2026-07-28**; recomienda parámetros de herramientas, URI de recursos o configuración del servidor para nuevas integraciones. — [Roots](https://modelcontextprotocol.io/specification/2026-07-28/client/roots).
- **Serena:** el README público documenta recuperación simbólica con servidores LSP o backend JetBrains, herramientas de edición/refactorización y memoria; el LLM orquesta el uso. Las utilidades básicas pueden desactivarse cuando se solapan con las del harness. No hay fundamento para describir Serena como una solución basada principalmente en embeddings o tree-sitter. — [README oficial](https://github.com/oraios/serena/blob/main/README.md).
- **Versión Serena:** la API oficial de releases devolvió `v2.1.0`, publicada el **19 de octubre de 2026**, como última release no preliminar. El README y la documentación consultados son vivos: no se asume que cada detalle de `main` esté incluido en esa release. — [Release v2.1.0](https://github.com/oraios/serena/releases/tag/v2.1.0); [API consultada](https://api.github.com/repos/oraios/serena/releases/latest).
- **Indexación y memoria Serena:** documenta precaché de símbolos LSP, actualización del índice cuando cambian archivos, onboarding y memorias de proyecto. También documenta referencias `mem:NAME` y comprobación de referencias obsoletas; por tanto, ni la persistencia ni los enlaces entre memorias constituyen por sí solos una novedad. — [Project Workflow](https://oraios.github.io/serena/02-usage/040_workflow.html).
- **Sourcegraph Code Search:** búsquedas de texto/regex, símbolos, commits y diffs, filtros de repositorio/ruta y contextos de revisión. La página permite búsqueda en ramas y commits sin requerir indexación previa de cada revisión; esto no significa ausencia total de índices en Sourcegraph. — [Code Search](https://sourcegraph.com/docs/code-search).
- **Sourcegraph ya ofrece MCP:** documenta `keyword_search`, `nls_search`, lectura por revisión y navegación a definiciones/referencias. `nls_search` se presenta como búsqueda semántica con correspondencia lingüística flexible y stemming; esa descripción no prueba que internamente use embeddings. Los endpoints incluyen distintas herramientas y pueden incluir agentes internos como Code Finder o Deep Search, que exceden el servicio mínimo aquí propuesto. La disponibilidad documentada es Enterprise. — [Sourcegraph MCP](https://sourcegraph.com/docs/api/mcp).
- **Memoria MCP de referencia:** el servidor público `@modelcontextprotocol/server-memory` documenta entidades, relaciones y observaciones atómicas persistidas en JSONL, búsqueda/apertura y borrado. Incluye instrucciones de ejemplo para provocar recuperación y escritura por el modelo, evidencia concreta de que el protocolo por sí solo no decide cuándo recordar. El README consultado también describe compatibilidad con ambas eras MCP y coordinación de escrituras entre procesos: no se presenta como un ejemplo incapaz de compartir datos entre clientes. — [Knowledge Graph Memory Server](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/README.md).

### Inferences

**Decisiones propuestas, no propiedades de MCP ni de Nahual:**

1. **Límite funcional:** servicio de contexto con indexación y memoria; el harness conserva planificación, edición del repositorio, shell, tests, permisos de sus acciones y bucle del agente. El servidor puede escribir su almacén y su índice sin convertirse en un ejecutor de coding.
2. **Aporte específico de MCP:** reutilizar un contrato de acceso entre varios clientes compatibles. No ofrece una ontología de memoria compartida ni portabilidad automática de formatos internos de otros productos. El contrato de registros, exportación y semántica de versiones sería trabajo propio.
3. **Integración mínima inevitable:** el modelo debe invocar las herramientas o el host debe realizar llamadas y seleccionar/inyectar resultados. Para captura automática, el cliente debe entregar eventos o transcripciones autorizadas, o existir un proceso de ingestión explícito. Un servidor no ve por conectarse todos los mensajes, cambios de tarea ni compactaciones del harness.
4. **Tools primero:** seis herramientas estables; resources opcionales para lecturas direccionables. Prompts opcionales como ayuda de uso, sin convertirlos en requisito de funcionamiento ni prometer ejecución automática. Comprobar las funcionalidades reales de cada cliente objetivo.
5. **Diferencial candidato:** recuerdos y hallazgos con evidencia, identidad de workspace/snapshot, invalidación visible, conflictos explícitos, lectura selectiva y continuidad entre clientes. Es una hipótesis de producto que requiere evaluación; no una ventaja demostrada sobre Serena o Sourcegraph.
6. **Aislamiento concreto:** configurar proyectos autorizados y verificar el acceso a cada identificador/URI. Un `project_id`, un nombre de herramienta o una capability anunciada no concede autorización. Evitar un «proyecto activo» global mutable compartido por clientes concurrentes. Esta decisión deriva de los límites documentados de roots y del estado explícito de tools.

### Gaps

- No se han probado clientes concretos ni sus versiones: compatibilidad declarada del protocolo no demuestra que cada harness implemente resources, suscripciones o la revisión de julio de 2026.
- No hay evidencia para comparar esta propuesta con Nahual ni para afirmar una carencia interna específica de Serena o Sourcegraph.
- No se fijó una versión binaria de Sourcegraph, tree-sitter, SQLite ni el paquete npm de memoria: las páginas consultadas documentan capacidades, no una instalación objetivo. Antes de elegir dependencias habrá que fijar versiones y verificar esos contratos. No se aportan cifras de adopción, ahorro o superioridad no medidas.
- La guía de flujo de Serena contiene una afirmación general sobre ausencia de debugger, mientras el README anuncia debugging del backend JetBrains. La documentación no es completamente uniforme; no se usa esa afirmación para juzgar el alcance del producto.

## 2. ¿Cómo separar búsqueda de código, fuente de verdad y tipos de memoria?

### Takeaway

La indexación representa fuentes existentes y debe poder reconstruirse; la memoria conserva observaciones, decisiones y experiencias cuya evidencia debe mantenerse. Empezar por búsqueda lexical y registros explícitos; añadir estructura, LSP o vectores solo cuando respondan a fallos observados del flujo real.

### Cited Findings

- **Tree-sitter** construye árboles de sintaxis concretos y los actualiza incrementalmente, incluso con errores de sintaxis. Su documentación no lo presenta como sustituto de resolución de tipos y referencias de un compilador. — [Introducción oficial](https://tree-sitter.github.io/tree-sitter/).
- **LSP** define capacidades como símbolos, definiciones y referencias, y documentos versionados con notificaciones de apertura/cambio/guardado. La especificación 3.17 consultada se identifica como anterior y su navegación marca **3.18 current**, **3.19 upcoming**; no se etiqueta 3.17 como vigente. El soporte efectivo depende de las capacidades del servidor de lenguaje. — [LSP 3.17, mecanismos citados y estado de versiones](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/).
- **SQLite FTS5** proporciona búsqueda de texto, prefijos, frases, operadores booleanos, BM25 y tokenización configurable, incluido trigram para subcadenas. La documentación advierte que los índices de contenido externo deben mantenerse consistentes con su tabla fuente y pueden reconstruirse. FTS5 está incorporado a SQLite desde 3.9.0, pero disponibilidad y opciones deben verificarse en la compilación elegida. — [FTS5](https://www.sqlite.org/fts5.html).
- **Búsqueda híbrida:** Azure AI Search documenta ejecución paralela de búsqueda textual y vectorial y fusión RRF. Describe vectores para similitud conceptual sin coincidencia literal y búsqueda lexical para exactitud en códigos, nombres y jerga especializada. Su página, actualizada el 1 de septiembre de 2026, describe un producto concreto, no una garantía universal de mejora para código. — [Hybrid search overview](https://learn.microsoft.com/en-us/azure/search/hybrid-search-overview).
- **Tipos de memoria:** LangGraph diferencia memoria semántica —hechos—, episódica —experiencias— y procedimental —reglas/instrucciones—. Distingue explícitamente memoria semántica de búsqueda semántica. El estado de corto plazo pertenece al thread y se persiste con checkpoints; la memoria de largo plazo puede compartirse entre threads mediante namespaces. — [Memory overview](https://docs.langchain.com/oss/python/concepts/memory).
- **Actualización:** la misma documentación contrasta perfiles reescritos con colecciones de documentos acotados, y escritura durante la interacción con procesamiento en segundo plano. Señala costes de latencia, recuperación y reconciliación; no existe una solución única. — [Memory overview: colecciones y escritura](https://docs.langchain.com/oss/python/concepts/memory).
- **Worktrees:** Git permite varios árboles de trabajo del mismo repositorio; comparten objetos y parte de las referencias, pero tienen `HEAD` e índice propios. El manual consultado figura actualizado en Git **2.56.0**, 28 de septiembre de 2026. — [git-worktree](https://git-scm.com/docs/git-worktree).

### Inferences

#### Propuesta: cuatro fuentes/representaciones distintas

| Categoría | Fuente de verdad propuesta | Representación recuperable | Regla de vigencia propuesta |
|---|---|---|---|
| Código/documentación | Blob de commit o bytes del workspace identificado | Texto, posiciones, símbolos, chunks, embeddings opcionales | Hash de contenido y snapshot; reconstruible |
| Memoria persistente | Registros explícitos versionados y sus evidencias | FTS/vectores y enlaces a fuentes | Activa, sustituida, refutada, obsoleta o sin verificar |
| Estado de tarea | Registro de tarea asociado a workspace y responsable | Objetivo, estado, pendientes, bloqueos, referencias | Revisión optimista, timestamps y cierre/caducidad |
| Contexto del modelo | Selección temporal hecha por cliente/modelo | Fragmentos recuperados dentro de un presupuesto | No constituye respaldo ni fuente canónica |

El almacén de memoria puede ser canónico respecto a **qué se registró**, sin ser autoridad sobre si ese registro es verdadero. Una observación del agente no equivale a un hecho comprobado del repositorio. Un ADR ya versionado debe referenciarse como fuente, evitando otra copia competidora.

#### Propuesta de recuperación escalonada

- **Lexical primero:** nombres exactos, rutas, mensajes de error, configuración, IDs y documentación. Para código, combinar búsqueda literal/regex con FTS: BM25 por tokens no sustituye todas las consultas sobre signos, mayúsculas, `snake_case` o `camelCase`. Seleccionar tokenizador y conservar los identificadores originales.
- **Tree-sitter condicional:** cuando haga falta partir por funciones/clases, mostrar estructura y actualizar análisis sintáctico. Mantener cabeceras, imports y ruta como contexto. No anunciar relaciones de referencias como semánticamente correctas si solo se detectaron coincidencias sintácticas.
- **LSP/Serena condicional:** cuando las tareas requieran definición, referencias y tipos con precisión. Reutilizar el backend existente si encaja; considerar coste de procesos, inicialización, compilaciones y soporte por lenguaje. «Semántico» en LSP significa relaciones de programa, no similitud de embeddings.
- **Embeddings condicionales:** consultas conceptuales que no comparten vocabulario, sobre todo decisiones y experiencias narradas. Registrar modelo/revisión/dimensiones y versión de chunking. Una migración de modelo puede exigir re-embebido; no mezclar espacios incompatibles.
- **Híbrida si aporta:** unir candidatos lexicales y vectoriales mediante RRF u otra fusión evaluada; filtros de autorización, proyecto y snapshot antes de exponer resultados. Evitar sumar directamente scores de escalas distintas. Reranking adicional solo si su ganancia compensa latencia y coste.

#### Propuesta de memoria para coding

| Tipo | Ejemplo ilustrativo, no hecho de un proyecto real | Campos y tratamiento propuestos |
|---|---|---|
| Episódica | «El intento X falló en el entorno Y; el cambio Z resolvió el fallo» | Acción, resultado, entorno, fecha, revisión, evidencia del test/log; conservar fracasos útiles |
| Semántica | «Este módulo usa una cola para desacoplar el procesamiento» | Afirmación atómica, fuentes, ámbito y validación; revalidar cuando cambien dependencias |
| Procedimental | «Para verificar este paquete, ejecutar este comando desde esta ruta» | Procedimiento y condiciones de aplicación, autor/origen, versión; recuperar como dato con autoridad explícita |
| Estado de tarea | «Queda verificar la migración; el último resultado comprobado fue…» | `task_id`, objetivo, estado, pendientes, bloqueos, workspace, referencias y revisión; no confundir pendiente con conocimiento estable |

**Separación instrucciones/datos:** un comentario de código o un recuerdo que contenga órdenes no debe convertirse por recuperación en una instrucción privilegiada. Devolver tipo, autor y autoridad/origen; el cliente conserva la política de instrucciones. La promoción de una experiencia a procedimiento es una escritura explícita con evidencia y alcance, no una consecuencia automática de alta similitud.

**Evitar resumen en cadena:** conservar registros atómicos y evidencias originales, con relaciones `derived_from` y `supersedes`. Un resumen es una vista regenerable desde esos registros y fuentes, no la única entrada del siguiente resumen. Si la evidencia ya no existe, marcarlo; si se olvidan registros, invalidar también vistas y resúmenes dependientes. No prometer conservación perfecta cuando solo se recibió un resumen del harness.

#### Propuesta para ramas, worktrees y cambios sin commit

1. Identidad explícita: `project_id`, `repo_id`, `workspace_id`, commit base resuelto y `snapshot_id`. La rama es etiqueta mutable; nunca basta como clave de contenido. Separar clones y worktrees incluso si comparten remoto o commit.
2. Índice base por contenido de commit más una capa de cambios del workspace: modificados, añadidos y eliminados. Los eliminados deben ocultar resultados de la base; no basta anexar chunks nuevos.
3. En consultas al árbol actual, los bytes guardados de ese worktree prevalecen sobre HEAD. El índice de staging de Git no representa necesariamente los bytes de trabajo. Resolver qué vista se pidió —commit, staging si se soporta, o árbol actual— de forma explícita.
4. Los buffers sin guardar solo son visibles si un cliente los transmite con URI, versión y ámbito de cliente/documento; un watcher de disco no los detecta. MVP propuesto: soportar archivos guardados, incluyendo cambios no committed, y declarar `unsaved_buffers: unsupported` si no hay integración.
5. Watcher más reconciliación por hashes y detección de cambio de HEAD; no tratar eventos del watcher como infalibles. Cambio de configuración, parser o chunker invalida sus derivados; cambio del modelo invalida embeddings afectados.
6. Una memoria ligada a contenido que cambió pasa a «requiere verificación», no se borra automáticamente como si fuese falsa. Un episodio histórico sigue siendo válido como historia aunque no sea una instrucción aplicable hoy. Una decisión de proyecto solo se comparte entre ramas si su alcance lo permite.
7. `search` devuelve referencias al snapshot que realmente consultó. `get` lee ese mismo snapshot o devuelve conflicto/obsolescencia; no entrega silenciosamente bytes nuevos bajo una cita vieja. Usar hashes para resolver la carrera entre búsqueda y lectura.

### Gaps

- No hay benchmark del repositorio objetivo para decidir embeddings, LSP, tamaño de chunks o reranker. La documentación de Azure no justifica extrapolar porcentajes de mejora a agentes de coding.
- No se verificó resolución de referencias con macros, generación de código, imports dinámicos o cada lenguaje objetivo. Debe declararse cobertura real y degradar a búsqueda lexical cuando corresponda.
- No hay una política acordada de duración de tareas, retención de episodios o autoridad de procedimientos. Son decisiones del producto; no defaults de MCP.

## 3. ¿Cuál sería la arquitectura mínima, su contrato y la decisión construir/reutilizar?

### Takeaway

Proponer un núcleo local pequeño: almacenamiento canónico versionado, índice lexical reconstruible y acceso MCP con proyecto/snapshot explícitos. Construir solo si la continuidad verificable entre clientes y workspaces produce un beneficio medible que no se logra configurando componentes públicos existentes.

### Cited Findings

- MCP permite herramientas con esquemas y resultados estructurados, y exige que el servidor aplique controles de acceso; los identificadores de estado no sustituyen autorización. Eso permite expresar un contrato pequeño sin adoptar capacidades ajenas al objetivo. — [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).
- Resources permiten URI y lectura selectiva; notificaciones de cambio no sustituyen las decisiones del cliente sobre el contexto. — [Resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources).
- FTS5 admite índices derivados de otra tabla y reconstrucción, con responsabilidad explícita sobre consistencia. — [SQLite FTS5](https://www.sqlite.org/fts5.html).
- Serena permite configurar herramientas y ya combina recuperación y memoria; su flujo distingue instancias por proyecto y acceso HTTP compartido. — [README](https://github.com/oraios/serena/blob/main/README.md); [Workflow](https://oraios.github.io/serena/02-usage/040_workflow.html).
- Sourcegraph ofrece MCP con herramientas de búsqueda, lectura y revisión, disponibilidad Enterprise, permisos de repositorio y controles de herramientas. — [Sourcegraph MCP](https://sourcegraph.com/docs/api/mcp).
- El servidor de memoria de referencia ya implementa persistencia local y escritura compartida con bloqueo. Su ejemplo sirve como alternativa y base de contraste; esas capacidades no deben venderse como diferenciación inédita. — [Memory server](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/README.md).
- Escritura de memoria en primer plano y segundo plano tienen compromisos distintos en latencia, frescura y complejidad de disparadores. — [LangGraph memory](https://docs.langchain.com/oss/python/concepts/memory).

### Inferences

#### Arquitectura mínima propuesta —condicional, sin implementación—

Flujo lógico: **cliente/harness → adaptador MCP → comprobación de ámbito/autorización → recuperación o mutación → almacén canónico + índices derivados**. Un indexador interno lee fuentes autorizadas y publica generaciones de índice; no ejecuta tareas de coding.

- **Un usuario, repositorios locales:** proceso local por stdio y SQLite para registros de memoria/tarea, manifiesto de documentos y FTS5. Configuración de proyectos fuera de la decisión libre del modelo. Archivos y Git siguen siendo fuentes de código. Memorias exportables con IDs y evidencia. No requiere LLM dentro del servidor en el primer alcance.
- **Varios clientes locales:** compartir almacenamiento con transacciones y control de concurrencia; no depender de que cada cliente lance una copia aislada con recuerdos distintos. Si procesos/workers adicionales resultan necesarios, distinguirlos de la API expuesta; no ampliar tools para reflejar cada componente interno.
- **Equipo o repositorios remotos:** solo si se necesita, servicio HTTP, identidad de usuario/proyecto y autorización por operación. Si ya existe Sourcegraph, reutilizar su búsqueda remota y conservar por separado la capa local de cambios sin commit y la memoria. No asumir que un servicio remoto observa archivos locales.
- **LSP/árboles/vectores:** backends opcionales tras medir el baseline lexical. El servicio no necesita implementar un framework de agentes, editor, shell ni motor de prompts para justificar su existencia.
- **Indexación:** activada por configuración y reconciliación interna; evitar una herramienta adicional de administración si no hace falta. Reindexado manual podría ser una operación operativa externa a MCP. `index_status` informa, no arranca trabajos de forma encubierta.

#### Superficie MCP propuesta: seis herramientas

Los nombres siguientes son **diseño propuesto**, no métodos estándar MCP. Parámetros comunes: ámbito de proyecto autorizado y, para código/estado, workspace y snapshot; límites de resultados/presupuesto explícitos. `search/get` leen código, memoria y tareas; las mutaciones siguientes afectan exclusivamente memoria/estado almacenado, nunca los archivos del repositorio.

| Herramienta | Responsabilidad mínima | Contrato importante |
|---|---|---|
| `search` | Buscar en `code`, `memory` o `task`, con filtros y modo soportado | Referencias, extractos breves, motivo de coincidencia, snapshot/generación, frescura y truncamiento; no volcar todo el corpus |
| `get` | Recuperar IDs/URI y rangos concretos | Contenido y evidencia, revisión/hash esperados; conflicto si no se puede satisfacer la versión pedida |
| `remember` | Crear registro atómico tipado, incluido checkpoint de tarea | Contenido, tipo, alcance, fuentes, autor/origen y clave de idempotencia; devolver ID y revisión |
| `update` | Corregir/sustituir memoria o actualizar estado de tarea | `expected_revision`, cambios y motivo; no sobrescribir silenciosamente una escritura concurrente |
| `forget` | Retirar registros del uso futuro y sus derivados | IDs precisos y ámbito; distinguir retirada lógica de purga y declarar qué se ha eliminado |
| `index_status` | Explicar cobertura y frescura | Workspace/snapshot observado e indexado, generación, pendientes, fallos, backend/versiones, última reconciliación y soporte de buffers |

Resources opcionales como `memory://…` o URI de snapshots pueden ofrecer lecturas equivalentes; `get` conserva acceso para clientes orientados a tools. URI estables y autorizadas, sin publicar la ruta interna del almacén como autoridad. Prompts no necesarios en el MVP.

#### Provenance, versiones e invalidación propuestas

- **Registro canónico:** `id`, `kind`, contenido, ámbito, autor/origen, fechas, `revision`, estado, fuentes y relaciones `derived_from`/`supersedes`. Un grado de confianza declarado no sustituye evidencia; distinguir contenido inferido, afirmado por usuario y comprobado.
- **Referencia de código:** repositorio, workspace cuando corresponda, commit/snapshot, ruta, hash y rango; símbolo si existe. Los números de línea sin versión son insuficientes. Para fuentes externas, URI, fecha y revisión/identificador si están disponibles.
- **Derivado:** versión del esquema/indexador/parser/chunker y, si se usa, modelo de embeddings. Un hash igual permite reutilizar contenido; una generación de índice hace observable qué conjunto se consultó.
- **Frescura:** diferenciar «fuente observada», «índice publicado», «fuentes dependientes cambiadas» y «verificación del recuerdo». Un `updated_at` reciente no prueba que el procedimiento siga funcionando.
- **Consistencia:** publicar generaciones completas o indicar cobertura parcial, no fingir un snapshot coherente mientras se mezclan ramas o generaciones. Si se pide actualidad estricta y no está disponible, responder pendiente/conflicto; si se permite información anterior, etiquetarla.
- **Olvido:** retirar de búsqueda, cachés, vectores y resúmenes dependientes. Tombstones sin contenido pueden impedir reingestión involuntaria desde una cola antigua. La purga del almacén activo no equivale a eliminación inmediata de backups ni de la fuente original; especificar ese alcance como parte de la semántica de `forget`.
- **Separación de proyectos:** resolver autorización antes de recuperación, incluidos filtros lexicales/vectoriales, cachés y lecturas por ID. Un error práctico a evitar es recuperar por similitud global y filtrar únicamente el texto visible después.

#### Coste operacional: dónde se paga realmente

| Opción | Coste/carga esperada —estimación cualitativa— | Condición para adoptarla |
|---|---|---|
| SQLite + FTS + registros explícitos | Disco, reconciliación, migraciones, copias de memoria y concurrencia | Baseline local, contenido acotado |
| Tree-sitter | Gramáticas, consultas por lenguaje, cambios sintácticos y chunking | Necesidad de estructura superior a texto |
| LSP | Procesos por lenguaje/workspace, arranque, dependencias y calentamiento | Navegación semántica requerida por tareas |
| Embeddings | Inferencia local o API, almacenamiento vectorial, re-embebidos y compatibilidad del modelo | Fallos de recall conceptual medidos |
| Reranker o extracción LLM | Inferencia adicional, latencia, colas y evaluación de errores | Mejora neta demostrada |
| Servicio compartido remoto | Despliegue, autorización por repositorio/usuario, disponibilidad, backups y operaciones | Necesidad real de colaboración/remoto |

Modelo de coste propuesto: **indexación inicial + reindexación del contenido cambiado + consultas + mantenimiento**. Si hay embeddings, añadir tokens indexados/reindexados y consultas; si hay LLM, añadir extracción/consolidación/reranking. Medir tokens devueltos al agente, no solo tamaño del índice. No se asignan euros, RAM, segundos ni porcentajes sin corpus, hardware, frecuencia de cambios y proveedores definidos.

#### Cuándo reutilizar y cuándo construir

- **Reutilizar Serena/configurarlo** cuando el problema dominante es navegación simbólica y sus memorias de proyecto bastan. Verificar que la configuración elegida expone solo la recuperación y memoria requeridas. Si se contempla incorporar código, revisar sus licencias por componente; el README distingue SolidLSP MIT y aplicación GPL-3.0-or-later, sin asumir que operar un servidor externo equivale a incorporar su código. — [Licencias documentadas](https://github.com/oraios/serena/blob/main/README.md).
- **Reutilizar Sourcegraph MCP** si ya se dispone del servicio y se necesita búsqueda/navegación en repositorios remotos e historial. Puede evitar mantener indexación remota propia; no sustituye por supuesto la capa del worktree local ni una política de memoria de tareas.
- **Reutilizar memoria de referencia** cuando entidades/observaciones simples son suficientes, o **archivos de proyecto versionados** cuando se trata de unas pocas convenciones estables. Evaluar primero esas opciones frente al coste de operar otro servicio.
- **Construir una capa pequeña** si se necesitan contratos no cubiertos en la evaluación: trazabilidad de decisiones y episodios, versiones y conflictos de memoria, continuidad entre clientes, snapshots/worktrees y olvido de derivados. Reutilizar backends en lugar de reescribir búsqueda, parsers y servidores de lenguaje a la vez.
- **No construir todavía** si solo hay un harness, el repositorio es pequeño o no se puede mostrar pérdida de contexto útil. La mera existencia de MCP no crea valor diferencial.

#### Validación propuesta antes de decidir

Comparar herramientas nativas del harness, Serena configurado y/o Sourcegraph existente con la capa propuesta sobre tareas reales equivalentes. Mantener constantes modelo, presupuesto y snapshot. Evaluar: recuperación de fuentes correctas, uso de referencias obsoletas, tiempo/tokens para retomar una tarea, pérdida o contradicción de recuerdos, latencia de consulta e indexación y coste de mantenimiento.

Casos discriminantes: dos worktrees con contenidos distintos; cambio de rama; edición guardada sin commit; eliminación/rename; segundo cliente que retoma una tarea; actualización concurrente; recuerdo cuya evidencia cambió; olvido que no reaparece en resúmenes. Si se declaran buffers sin guardar, incluirlos. El baseline debe demostrar dónde falla antes de añadir embeddings o automatismos de consolidación. Esto es una propuesta de evaluación, no resultados obtenidos.

### Gaps

- Falta definir usuarios/clientes objetivo, lenguajes, corpus, volumen de memoria, ritmo de cambio y necesidad de colaboración. Sin ello no hay dimensionamiento fiable ni decisión categórica construir/reutilizar.
- No se han medido beneficios económicos ni una ventaja frente a herramientas existentes; la diferenciación permanece como hipótesis comprobable.
- El servicio no puede garantizar captura o inyección universal al margen del harness. El siguiente trabajo de producto sería verificar el contrato con los clientes elegidos y sus versiones, manteniendo explícito qué invoca el modelo y qué automatiza cada host.
