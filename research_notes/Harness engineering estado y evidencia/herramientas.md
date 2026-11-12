# Herramientas para un harness eficiente: estado y evidencia

## 1. ¿Qué está disponible y qué puede afirmarse al corte del 4 de noviembre de 2026?

### Takeaway

Las cinco opciones tienen repositorios y releases oficiales anteriores o iguales al corte. No son productos del mismo nivel: Codex y Claude Agent SDK encapsulan un agente de programación; OpenCode aporta un agente y un servidor integrable; LangGraph aporta orquestación; mini-SWE-agent es una base pequeña cuyo bucle se puede inspeccionar y modificar. Véanse las fuentes fijadas de cada producto en la tabla siguiente.

**Criterio temporal:** corte inclusivo `2026-11-04T23:59:59Z` (UTC), elegido para resolver la ausencia de hora y zona en la petición. Consulta realizada en esta sesión, fechada 2026-11-04 por el entorno; algunas páginas servidas ya contienen una fecha posterior. Una página consultada hoy no demuestra por sí sola que una función existiera antes del corte.

### Cited Findings

#### Inventario fechado y reproducible

| Herramienta / componente | Evidencia disponible dentro del corte | Fecha de publicación UTC | Fuente histórica y alcance |
|---|---|---|---|
| Codex CLI | Release estable `rust-v0.166.0` | 2026-10-29 19:47:53 | [Release oficial](https://github.com/openai/codex/releases/tag/rust-v0.166.0). Se observaron también alphas del 4 de noviembre; no se toman como base estable. |
| Codex SDK TypeScript | Paquete `@openai/codex-sdk` `0.166.0` | 2026-10-29 19:56:16.187 | [Registro npm: campo time](https://registry.npmjs.org/@openai%2Fcodex-sdk); [README en tag del CLI](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/typescript/README.md). El README explica el wrapper JSONL del CLI. |
| Codex SDK Python | Paquete `openai-codex` `0.163.0`, última carga estable anterior al corte encontrada en PyPI | 2026-10-15 21:50:52.303892 | [Metadatos PyPI con historial de cargas](https://pypi.org/pypi/openai-codex/json); [README del SDK en tag 0.166.0](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/python/README.md). La existencia de código en el tag 0.166.0 no demuestra un wheel Python 0.166.0 publicado. |
| Claude Agent SDK Python | `v0.2.178` | 2026-11-04 00:54:29 | [Release](https://github.com/anthropics/claude-agent-sdk-python/releases/tag/v0.2.178); [README fijado](https://github.com/anthropics/claude-agent-sdk-python/blob/v0.2.178/README.md). El archivo [_cli_version.py](https://github.com/anthropics/claude-agent-sdk-python/blob/v0.2.178/src/claude_agent_sdk/_cli_version.py) declara CLI empaquetado `2.1.318`. |
| Claude Agent SDK TypeScript | `v0.3.318` | 2026-11-04 00:00:55 | [Release](https://github.com/anthropics/claude-agent-sdk-typescript/releases/tag/v0.3.318). La numeración no es intercambiable con Python ni con el CLI. |
| OpenCode | `v2.2.5`; paquete CLI `@opencode/cli` `2.2.5` | Release: 2026-10-30 23:17:23; npm: 23:14:07.128 | [Release](https://github.com/anomalyco/opencode/releases/tag/v2.2.5); [registro npm](https://registry.npmjs.org/@opencode%2Fcli); [README fijado](https://github.com/anomalyco/opencode/blob/v2.2.5/README.md). Es v2, no debe deducirse su contrato a partir de ejemplos v1. |
| LangGraph Python, núcleo | `1.2.19` | 2026-10-30 22:23:43 | [Release](https://github.com/langchain-ai/langgraph/releases/tag/1.2.19); [README fijado](https://github.com/langchain-ai/langgraph/blob/1.2.19/libs/langgraph/README.md). El release `sdk==0.4.12` del 3 de noviembre pertenece a otro componente del monorepo, no al núcleo. |
| mini-SWE-agent | `v2.4.6` | 2026-07-23 03:12:33 | [Release](https://github.com/SWE-agent/mini-swe-agent/releases/tag/v2.4.6); [bucle fijado](https://github.com/SWE-agent/mini-swe-agent/blob/v2.4.6/src/minisweagent/agents/default.py). No se atribuyen sus capacidades a una supuesta novedad de noviembre. |

Las fechas de releases se obtuvieron de `published_at` y se excluyeron drafts y prereleases al seleccionar bases estables. Endpoints oficiales consultados: [Codex](https://api.github.com/repos/openai/codex/releases?per_page=100), [Claude Python](https://api.github.com/repos/anthropics/claude-agent-sdk-python/releases?per_page=100), [Claude TS](https://api.github.com/repos/anthropics/claude-agent-sdk-typescript/releases?per_page=100), [OpenCode](https://api.github.com/repos/anomalyco/opencode/releases?per_page=100), [LangGraph](https://api.github.com/repos/langchain-ai/langgraph/releases?per_page=100), [mini](https://api.github.com/repos/SWE-agent/mini-swe-agent/releases?per_page=100). Se inspeccionó una página de hasta 100 releases por repositorio; mini devolvió 65. «Última encontrada» significa dentro de ese conjunto, no una certificación exhaustiva de todos los canales de distribución.

#### Documentación viva frente a evidencia histórica

- **Codex:** la [página viva del SDK](https://developers.openai.com/codex/sdk/) describe TypeScript y Python, y distingue SDK de app-server para clientes con autenticación, historial, aprobaciones y eventos. El [README TS fijado](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/typescript/README.md) confirma que TS lanza el CLI e intercambia JSONL; no se presupone que Python use ese mismo transporte. Los manifiestos del código fuente usan `0.0.0-dev`, de modo que se recurrió a los registros para acreditar versiones publicadas: [TS](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/typescript/package.json), [Python](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/python/pyproject.toml).
- **Claude:** la [overview viva](https://platform.claude.com/docs/en/agent-sdk/overview) identifica el SDK como Claude Code ejecutado en un proceso operado por el integrador; distingue Client SDK y Managed Agents. El [README Python v0.2.178](https://github.com/anthropics/claude-agent-sdk-python/blob/v0.2.178/README.md) confirma herramientas, hooks, MCP y CLI empaquetado. No se trasladan automáticamente al tag todas las funciones nuevas enlazadas por la documentación viva.
- **OpenCode:** la [página viva `/docs/sdk/`](https://opencode.ai/docs/sdk/) sirvió «Last updated: Nov 5, 2026», referencias a tipos v1.19.4 y clientes `@opencode-ai/sdk` y `/v2`. La ruta `https://opencode.ai/v2/docs/sdk/` devolvió 404. Incluso el [sdk.mdx del tag v2.2.5](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/web/src/content/docs/sdk.mdx) conserva ejemplos antiguos. Para permisos v2 se utiliza [services/www/src/docs/content/permissions.mdx del mismo tag](https://github.com/anomalyco/opencode/blob/v2.2.5/services/www/src/docs/content/permissions.mdx), que distingue expresamente v1 y v2. La interfaz exacta del SDK v2 queda por comprobar antes de integrar.
- **LangGraph:** la [overview viva](https://docs.langchain.com/oss/python/langgraph/overview) explica que LangGraph no prescribe prompts ni arquitectura del agente. El [README 1.2.19](https://github.com/langchain-ai/langgraph/blob/1.2.19/libs/langgraph/README.md) confirma durabilidad, streaming, persistencia y human-in-the-loop. Los nombres de productos adicionales en la página viva no se consideran una cronología de lanzamientos.
- **mini:** el [README de main](https://github.com/SWE-agent/mini-swe-agent/blob/main/README.md) describe bash, historial lineal y ejecuciones independientes. Para límites, guardado y control del bucle se usa el [código v2.4.6](https://github.com/SWE-agent/mini-swe-agent/blob/v2.4.6/src/minisweagent/agents/default.py); las afirmaciones promocionales de benchmarks del README no se usan para ordenar herramientas.

### Inferences

- **Elección de base del estudio:** usar releases estables anteriores al corte, y tratar cada combinación SDK/runtime como una unidad experimental. «SDK actualizado» no implica «runtime equivalente» entre lenguajes.
- **Riesgo de integración identificado:** en OpenCode, la coexistencia documental de v1 y v2 exige validar el esquema real del servidor instalado. La fecha de un tag ayuda a fijar evidencia, pero no convierte todos los documentos contenidos en él en contratos correctos del producto.

### Gaps

- No hay buscador web dedicado en esta sesión. El descubrimiento se hizo por URLs oficiales conocidas, enlaces internos, API de GitHub y registros npm/PyPI. No es un barrido exhaustivo de herramientas ni de anuncios; no se interpreta «no encontrado» como «no existe».
- No se instalaron ni ejecutaron agentes. Disponibilidad significa evidencia de publicación, no acceso verificado de una cuenta, región o plan concreto.
- Los tags son referencias versionadas, no snapshots certificados de toda la web ni identificadores inmutables por definición. Para una réplica formal conviene registrar también SHA y hashes de los paquetes descargados.
- No se verificaron fechas iniciales de lanzamiento de cada producto; las fechas anteriores acreditan releases concretas, no el nacimiento de cada herramienta.

## 2. ¿Cómo se comparan para trabajo real: control, estado, permisos, observabilidad, contexto, coste y dependencia?

### Takeaway

La decisión práctica es cuánto del bucle se quiere heredar y cuánto se necesita poseer. La matriz siguiente describe capacidades documentadas; las recomendaciones posteriores son inferencias de ingeniería, no resultados medidos de rendimiento.

### Cited Findings

#### Matriz funcional

| Dimensión | Codex SDK / CLI | Claude Agent SDK | OpenCode | LangGraph | mini-SWE-agent |
|---|---|---|---|---|---|
| **Control del bucle** | Bucle de Codex heredado; el cliente inicia/continúa turnos y recibe eventos. TS es wrapper del CLI; no equivale a escribir su política interna. [C1] | Bucle de Claude Code heredado; hooks deterministas y herramientas MCP permiten intervenir. `max_turns` limita trabajo. [A1] | Agente integrado; servidor/cliente permiten control programático. Extenderlo requiere respetar el contrato de la generación instalada. [O1][O2] | Control explícito mediante estado, nodos y aristas; combina pasos deterministas y agentic. No incluye por sí solo un coding agent completo. [L1][L2] | Bucle explícito `query → execute_actions → add_messages`; sustituible mediante métodos/subclases. [M1] |
| **Estado y durabilidad** | Threads guardados en `~/.codex/sessions` y `resumeThread`. Es continuidad conversacional; no acredita transacciones de acciones externas. [C1] | Sesiones en disco, resume/fork; documentación distingue conversación de filesystem. [A2] | API documentada de sesiones/mensajes y evidencia de almacenamiento en el componente de historia; no se acredita garantía exactly-once de acciones externas. [O2][O3] | Checkpointers para estado de thread y stores para memoria transversal; persistencia real requiere backend durable, no `InMemorySaver`. [L1][L3] | Serializa mensajes, configuración, coste y llamadas; guarda tras cada iteración si hay `output_path`. `run()` reinicia mensajes: guardar trayectoria no es un scheduler durable. [M1] |
| **Permisos / aislamiento** | SDK vivo ofrece presets read-only/workspace-write/full-access; release 0.166.0 documenta corrección de permisos al reanudar/fork. Verificar superficie de la versión/lenguaje elegidos. [C2][C3] | `allowed_tools` autoaprueba; **no elimina** herramientas. `disallowed_tools`, modo y callback completan la decisión. Hooks pueden denegar. Esto no prueba aislamiento del proceso a nivel OS. [A1] | V2: reglas action/resource/effect, allow/deny/ask y última coincidencia; shell conserva autoridad del usuario anfitrión. Los defaults no son una sandbox restrictiva. [O1] | Interrupts y human-in-the-loop son primitivas de control; el aislamiento y permisos de herramientas deben implementarse en la capa ejecutora. [L1][L2] | El bucle delega acciones al Environment; no se observa motor de autorización en `DefaultAgent`. La frontera efectiva depende del entorno elegido. [M1][M2] |
| **Observabilidad** | Eventos estructurados de tool calls/cambios; `turn.completed` expone usage en TS. La release incorpora instrumentación de traces. [C1][C3] | Stream de mensajes, hooks y datos de uso/coste; el coste monetario reportado es una estimación local. [A1][A3] | La documentación de SDK expone eventos SSE; el código v2 publica eventos de compaction y uso. Contrato de cliente por validar. [O2][O3] | Streaming, inspección de estado y opción de LangSmith para trazas/evaluación; LangGraph funciona sin LangChain. [L1][L2] | Trayectoria JSON con mensajes, `instance_cost`, `api_calls`, estado de salida y configuración: trazabilidad sencilla del bucle. [M1] |
| **Contexto** | Reutiliza thread; release 0.166.0 corrige cómputo de reasoning tokens en resume/fork para evitar compactación prematura. No se fija una ventana universal. [C1][C3] | Context management heredado de Claude Code; sesiones/forks conservan contexto conversacional. No equivale a preservar todo el texto original sin compactar. [A0][A2] | V2 contiene compactación automática/manual, resumen y cola reciente; contabiliza uso de compactación incluso fallida. [O3] | Memoria/estado son explícitos; selección, trimming y resumen para el modelo son responsabilidad de la arquitectura construida. [L1][L3] | Historial append-only en el bucle inspeccionado, enviado a `model.query(self.messages)`; no se observa compactación en esa clase. [M1] |
| **Coste operativo** | Registrar tokens de eventos, intentos y ejecución. Suscripción y API no son la misma unidad de coste. No hay coste por tarea demostrado aquí. [C1][C2] | Uso por paso y resultado; evitar doble conteo de IDs y acumulados de sesión. El presupuesto por llamada y los subagentes requieren atención al alcance. [A3] | Compactación también consume; registros de usage permiten instrumentarla. No se deduce menor coste de la apertura del código o del cambio de proveedor. [O3] | A inferencia se suman backend de checkpoints, instrumentación y desarrollo del workflow. Son partidas a medir, no tarifas del núcleo. [L1][L3] | `cost_limit`, `step_limit`, tiempo y errores de formato; el límite de coste se comprueba antes de la siguiente llamada y puede sobrepasarse en la llamada actual. [M1] |
| **Dependencia / portabilidad** | CLI/SDK, protocolo y semántica de Codex; Python declara Apache-2.0 del repo. Existen proveedores alternativos documentados en releases, pero no equivalencia universal. [C3][C4] | Dependencia del runtime Claude Code, sus mensajes y términos comerciales de Anthropic; no es un wrapper genérico intercambiable de modelos. [A0][A1] | Dependencia del servidor/Core y su API; cambio v1/v2 documentado afecta permisos y nombres de acciones. Validar proveedores concretos antes de asumir paridad. [O1][O4] | Runtime de orquestación utilizable sin LangChain; modelo/herramientas externos. Adopta semántica de checkpoints y estado propia; LangSmith es una integración adicional. [L1][L2] | Interfaces Model/Environment pequeñas; README describe múltiples adaptadores y entornos. Portabilidad debe verificarse en el adaptador y versión concretos. [M1][M2] |

#### Índice de fuentes de la matriz

- **[C1]** [Codex SDK TS, README en rust-v0.166.0](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/typescript/README.md): JSONL, threads, eventos y uso.
- **[C2]** [Codex SDK, documentación viva](https://developers.openai.com/codex/sdk/): transportes/superficies de integración y presets; no tomada como prueba histórica independiente.
- **[C3]** [Codex CLI release rust-v0.166.0, 29 octubre](https://github.com/openai/codex/releases/tag/rust-v0.166.0), y [rust-v0.165.0, 27 octubre](https://github.com/openai/codex/releases/tag/rust-v0.165.0): permisos, compaction, tracing y proveedor Vertex AI. Una corrección en release no es una garantía de ausencia de otros fallos.
- **[C4]** [Codex SDK Python, README en rust-v0.166.0](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/python/README.md): autenticación y licencia declarada.
- **[A0]** [Claude Agent SDK overview, documentación viva](https://platform.claude.com/docs/en/agent-sdk/overview): agente local, contexto y términos.
- **[A1]** [Claude Python README v0.2.178](https://github.com/anthropics/claude-agent-sdk-python/blob/v0.2.178/README.md): CLI, herramientas, hooks, MCP y semántica de allowlist.
- **[A2]** [Claude SDK sessions, documentación viva](https://code.claude.com/docs/en/agent-sdk/sessions.md): conversación versus filesystem, resume y fork. Las funciones adicionales como SessionStore no se incorporan al baseline sin verificación en la versión fijada.
- **[A3]** [Claude SDK cost tracking, documentación viva](https://code.claude.com/docs/en/agent-sdk/cost-tracking.md): estimaciones locales, caché, duplicación por IDs, ámbito de acumulados y subagentes. Los detalles dependientes del CLI deben comprobarse contra `2.1.318`.
- **[O1]** [OpenCode permisos v2 en v2.2.5](https://github.com/anomalyco/opencode/blob/v2.2.5/services/www/src/docs/content/permissions.mdx): reglas, defaults, shell, aprobaciones durables de proyecto y cambios v1/v2. También aclara que los permisos de un subagente personalizado son propios, no necesariamente subconjunto del padre.
- **[O2]** [OpenCode sdk.mdx en v2.2.5](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/web/src/content/docs/sdk.mdx): sesiones y SSE; material con referencias heredadas, no contrato v2 validado.
- **[O3]** [OpenCode compaction.ts en v2.2.5](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/core/src/session/compaction.ts): carga de historia desde DB, compactación, eventos y coste.
- **[O4]** [OpenCode README v2.2.5](https://github.com/anomalyco/opencode/blob/v2.2.5/README.md): distribución y agentes incluidos.
- **[L1]** [LangGraph README 1.2.19](https://github.com/langchain-ai/langgraph/blob/1.2.19/libs/langgraph/README.md): alcance del runtime y uso independiente de LangChain.
- **[L2]** [LangGraph overview, documentación viva](https://docs.langchain.com/oss/python/langgraph/overview): grafos, control, streaming, arquitectura e integración opcional con LangSmith.
- **[L3]** [LangGraph persistence, documentación viva](https://docs.langchain.com/oss/python/langgraph/persistence): checkpointer/store y límites de RAM. La consulta a `/durable-execution.md` devolvió esta página de persistencia; no se presenta como una segunda corroboración independiente.
- **[M1]** [mini DefaultAgent v2.4.6](https://github.com/SWE-agent/mini-swe-agent/blob/v2.4.6/src/minisweagent/agents/default.py): bucle, límites, serialización y guardado.
- **[M2]** [mini README main, fuente viva](https://github.com/SWE-agent/mini-swe-agent/blob/main/README.md): motivación minimalista, bash, adaptadores y entornos; no prueba de disponibilidad de cada adaptador en v2.4.6.

### Inferences

#### Decisión orientada a trabajo real

1. **Automatizar tareas de repositorio con poco desarrollo propio:** probar primero Codex SDK/CLI o Claude Agent SDK según el runtime que ya funciona en el equipo. El valor esperado es heredar herramientas y gestión de contexto. La calidad y el coste siguen pendientes de medición local.
2. **Necesitar un servicio de agente integrable y control sobre su implementación:** OpenCode es candidato, con una condición de integración concreta: resolver versión de servidor, esquema y cliente v2. El problema documental encontrado es trabajo de adopción medible, no razón para asignarle un puesto abstracto.
3. **Necesitar un proceso de negocio largo, con pausas y recuperación:** LangGraph encaja como capa externa: preparar tarea → ejecutar agente → verificar → revisión humana → reintentar/publicar. Puede envolver un coding agent existente; ese diseño conserva el bucle interno y hace explícito el workflow externo. Persistir un checkpoint no revierte una llamada externa: usar IDs de operación e idempotencia en la ejecución.
4. **Necesitar una línea base comprensible o experimentar con política de bucle:** mini-SWE-agent ayuda a aislar qué añade el harness. La menor cantidad de código no implica menor coste por tarea aceptada; hay que pagar también diseño de contexto, permisos, recuperación y mantenimiento.
5. **Adoptar la mínima capa suficiente:** empezar con un agente, verificación determinista y un registro de intentos. Añadir un grafo cuando haya una pausa/recuperación real que justificar; añadir subagentes cuando una medición muestre beneficio.

**Modelo de coste propuesto:** inferencia + herramientas de pago + cómputo/storage + revisión/reparación humana + mantenimiento amortizado. Registrar coste de caja y coste económico por separado cuando haya suscripción. No asignar coste cero a una ejecución incluida en un plan ni comparar su cuota mensual directamente con una llamada API.

### Gaps

- No hay evidencia comparable de calidad, latencia, recuperación o coste de estas cinco opciones en las tareas del usuario. No se produce un ranking de SWE-bench ni se comparan cifras de modelos/prompts/presupuestos distintos.
- No se auditó aislamiento de OS de cada distribución, ni equivalencia de proveedores, ventanas de contexto o compatibilidad de herramientas. Las políticas del agente y la sandbox del ejecutor son capas diferentes.
- No se reconstruyó el contrato del nuevo SDK OpenCode v2 ni se comprobaron sus paquetes publicados; se verificó el CLI v2 y se dejó explícito el problema de referencias heredadas.
- La documentación viva de Claude y LangGraph aporta detalle conceptual, pero no fecha por sí misma cada comportamiento. Donde la matriz solo tiene documentación viva, la fila debe validarse durante el piloto de versión fijada.
- No se fijan precios por millón de tokens: dependen de modelo, proveedor, caché y canal de contratación. Sin modelo y factura efectivos, una cifra monetaria sería falsa precisión.

## 3. ¿Qué experimento pequeño permitiría elegir con evidencia propia?

### Takeaway

**Propuesta, no experimento ejecutado:** piloto de seis tareas reales y cinco brazos, 30 ejecuciones iniciales. Medir como objetivo principal coste total por tarea aceptada, junto a calidad, tiempo humano, reintentos y presión de contexto; separar comparación de productos completos de comparación causal del harness.

### Cited Findings

- Hay señales suficientes para un registro común: Codex expone usage/eventos [C1](https://github.com/openai/codex/blob/rust-v0.166.0/sdk/typescript/README.md), Claude datos de coste/uso con advertencias de acumulación [A3](https://code.claude.com/docs/en/agent-sdk/cost-tracking.md), OpenCode contabiliza compactación [O3](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/core/src/session/compaction.ts) y mini serializa coste/llamadas [M1](https://github.com/SWE-agent/mini-swe-agent/blob/v2.4.6/src/minisweagent/agents/default.py). Esto habilita instrumentación, no demuestra igualdad de cobertura de métricas.
- LangGraph diferencia persistencia en memoria de backends persistentes [L3](https://docs.langchain.com/oss/python/langgraph/persistence); las sesiones de Claude no preservan por sí solas el filesystem [A2](https://code.claude.com/docs/en/agent-sdk/sessions.md). Por eso la prueba de interrupción debe verificar estado de trabajo y efectos, no solo que reaparezca el chat.

### Inferences

#### Diseño propuesto

1. **Seis tareas cerradas:** dos bugs con reproducer, dos cambios pequeños con criterio funcional inequívoco, una refactorización con invariantes y una tarea multietapa que requiera continuar después de una interrupción. Usar trabajo representativo del repositorio propio y guardar criterios antes de ejecutar.
2. **Cinco brazos:** Codex; Claude Agent SDK; OpenCode; mini; y **LangGraph + el mismo ejecutor mini** del brazo anterior. Este último par evalúa el coste/beneficio marginal de orquestación durable; «LangGraph solo» no sería un coding agent comparable. Excluir cualquier brazo que no pueda arrancar con su versión fijada y registrar ese fallo como coste de adopción, sin sustituirlo silenciosamente.
3. **Entorno:** mismo commit inicial, checkout aislado por ejecución, dependencias preparadas, misma descripción funcional y pruebas de aceptación. Registrar versiones de CLI, SDK, runtime, adaptadores, modelo exacto, proveedor y snapshot de precios. Mantener los controles de ejecución equivalentes y documentar diferencias inevitables.
4. **Presupuesto previo:** máximo 20 minutos por ejecución, 5 USD de inferencia estimada y un único intento de reparación posterior al primer resultado; el límite de 5 USD es un disparador de parada, no una promesa de corte exacto en todos los runtimes. Reservar 150 USD para inferencia inicial y contabilizar infraestructura/humanos aparte. Registrar cualquier sobrepaso y toda llamada fallida facturable.
5. **Comparación de producto:** permitir el modelo/runtime adecuado y disponible para cada producto, fijado durante el piloto. Etiquetar resultados «sistema completo»; no atribuir diferencias solo al harness.
6. **Comparación controlada:** mini versus LangGraph+mini con idéntico modelo, herramientas, prompts y límites internos. Si OpenCode acepta ese mismo modelo y semántica de herramientas, añadir comparación exploratoria, declarando diferencias. No forzar Codex/Claude a una falsa equivalencia de proveedor.
7. **Orden y variación:** aleatorizar orden de ejecución por tarea; sesiones nuevas para evitar contaminación. Registrar caché real y no presuponer caché fría. Conservar prompts, diffs y trazas. Si hay dos candidatos próximos, repetir ambos en tres tareas (seis ejecuciones extra; hasta 30 USD adicionales de presupuesto nominal), sin convertir el piloto en una afirmación estadística general.
8. **Interrupción:** en la tarea multietapa, detener de forma controlada el proceso después de una acción observada y antes de la siguiente, y reanudar. Medir tiempo humano de recuperación, contexto reconstruido y acciones duplicadas. Usar efectos de prueba locales; comprobar tanto diff/filesystem como historial. Comparar especialmente mini con LangGraph+mini para comprobar qué durabilidad se ha implementado realmente.

#### Hoja mínima de medición

| Variable | Definición propuesta |
|---|---|
| Aceptación | Pasa pruebas de aceptación reservadas y revisión humana de alcance/corrección, sin defecto bloqueante. «El agente dice terminado» no cuenta. |
| Calidad | Registrar por separado tests pasados/total, defectos bloqueantes, regresiones y cambios fuera de alcance. Revisión a ciegas del brazo cuando sea viable. |
| Coste por tarea aceptada | `suma de coste de TODOS los intentos del brazo / número de tareas aceptadas`. Incluir fallos, reparaciones, compactación y subagentes; si acepta cero, informar «sin aceptaciones», no un cociente favorable. |
| Coste económico | Añadir cómputo/storage, herramientas pagadas y minutos humanos por tarifa acordada; mostrar también el coste directo sin tarifa humana. |
| Tiempo | Wall-clock hasta aceptación, minutos activos de setup, supervisión, revisión, reparación y recuperación humana. Informar setup inicial del brazo aparte y amortizar bajo un volumen declarado. |
| Reintentos | Separar retry de transporte/proveedor, nueva llamada por formato/schema, repetición de herramienta, reparación de solución y reinicio completo de tarea. Guardar causa y coste. |
| Contexto | Tokens de entrada/salida por llamada; cache read/write por separado; pico de entrada reportada; número de compactaciones; lecturas repetidas; fallos atribuibles a pérdida de instrucciones. Registrar «no expuesto» si falta la métrica. |
| Recuperación | Resultado aceptado tras interrupción, minutos de intervención, llamadas repetidas y efectos duplicados. |
| Dependencia | Minutos para poner en marcha el brazo, incompatibilidades SDK/runtime, funciones propias necesarias y cambios de API encontrados. |

**Contabilidad:** deduplicar mensajes por ID de petición; no sumar indiscriminadamente acumulados de sesión. Guardar tokens brutos y precios usados, y conciliar con consumo/factura del proveedor cuando exista. Si una suscripción impide atribución monetaria por tarea, publicar consumo observable y coste asignado con su regla explícita; no mezclarlo como si fuera facturación API exacta. Estas decisiones responden, entre otros, a los ámbitos y estimaciones descritos en [Claude cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking.md).

**Regla de decisión previa:** descartar soluciones con defectos bloqueantes o recuperación inaceptable para el flujo objetivo. Entre las que cumplan, elegir según coste por tarea aceptada y minutos humanos, conservando resultados por tarea además de medianas. Usar máximos observados en este piloto; seis tareas no permiten estimar un p95 fiable. Si LangGraph no reduce pérdidas o intervención en la tarea interrumpida, su complejidad adicional todavía no está justificada por este experimento.

### Gaps

- No se ejecutó el piloto, no se crearon configuraciones y no se escribió código de aplicación. Estas notas contienen un protocolo propuesto, no resultados.
- Seis tareas bastan para detectar problemas de integración y fallos evidentes; no para demostrar superioridad universal. Para adoptar en producción, ampliar solo en las clases de tarea que importan y donde persistan dudas.
- Antes de ejecutar faltan repositorio/tareas concretos, modelos accesibles, tarifa humana acordada y contrato SDK OpenCode v2 validado. Esas decisiones deben quedar fijadas en el registro experimental.
