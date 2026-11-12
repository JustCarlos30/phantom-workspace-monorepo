# MCPs de observabilidad, tracing y evaluación de agentes (corte: 4 nov 2026), desde la perspectiva de un harness engineer

> Convención: "[consultado 2026-11-04]" = la página se leyó en esa fecha y no muestra fecha propia. **Hecho verificado** = confirmado en la documentación oficial o en la fuente primaria. **Afirmación de proveedor** = lo dice el vendedor y no lo confirmó un tercero. **Directorio/agregador** = baja confianza.

## 1. ¿Qué midió el artículo de Pydantic "Observability tools agents want"? ¿Es independiente?

### Takeaway
Es un caso de estudio n=1 publicado el 2026-07-02 por Pydantic, que es el proveedor de Logfire, la herramienta que sale mejor parada. Mide la "forma de la herramienta" en una única tarea de diagnóstico sobre 400 spans sintéticos. El propio texto lo enmarca como "no es un leaderboard". Sirve como checklist de diseño de MCPs, no como benchmark comparativo.

### Cited Findings
- Fecha 2026-07-02, autor Anthony Abercrombie, categorías Logfire/MCP/Engineering. El editor es Pydantic, que fabrica Logfire. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Método: una investigación de 5 pasos (contar requests por escenario, encontrar el escenario más lento, reconstruir la forma del trace, hallar el span hijo que causa la latencia, devolver evidencia verificable). Se usó una app sintética "support-bot" hecha con Pydantic AI que emite spans OTel estándar: 100 requests (5 escenarios × 20), cada uno con 1 span raíz y 3 hijos, 400 spans en total. Escenarios: `normal`, `stale-policy`, `tool-catalog-miss`, `backend-latency`, `model-overconfidence`. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Señal plantada: `support-bot.lookup-order` = 3200 ms, de modo que los requests de backend-latency tardan 3270 ms frente a 120 ms en los demás escenarios. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Superficies comparadas: Logfire (MCP alojado `query_run`), ClickStack (MCP SQL + search + trace waterfall), Braintrust (MCP SQL), LangSmith (MCP local `fetch_runs`), Langfuse (MCP metrics + listado de observations), Arize Phoenix (MCP `get-spans`), Galileo (MCP signals + lectura con SDK). — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- No hubo un único modelo autónomo para todas las rutas. La mayoría se hizo con scripts deterministas, clientes MCP o llamadas SDK/API, y algunas sesiones MCP se hicieron con ayuda de Codex. Hubo una sola ejecución por ruta (n=1). — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Métrica de coste: número de caracteres del JSON compacto dividido entre 4, que es un proxy y no tokens facturados. Se excluyeron auth, setup, consulta de docs y listado de tools. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Resultados (proxy de tokens). Varios valores son **modelados**, no medidos:
  - Logfire: 2 llamadas, ~100 (medido).
  - ClickStack: 3 llamadas SQL, ~200. Con search/waterfall son 5 llamadas y ~3k.
  - Braintrust: 3-5 llamadas, ~85. La profundidad del trace quedó solo parcial.
  - LangSmith: 9 páginas de raíces, ~6k solo raíces (modelado) y ~109 llamadas estimadas para todos los traces.
  - Langfuse: 3 llamadas, ~150 en resumen (medido) y ~6k en lookup (modelado). La agrupación tuvo que hacerse en el cliente.
  - Phoenix: 1-2 llamadas, ~97k con el set completo de spans (modelado).
  - Galileo: 2 llamadas que devolvieron respuesta vacía, así que no se puntuó.
  — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Número de tools por MCP: Logfire 20, ClickStack 19, Langfuse 52, Galileo 9. Según los autores, ese número "no predijo la utilidad". — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Conclusión de los autores: MCP es transporte, no capacidad investigativa. Las superficies respaldadas por consultas (SQL), como Logfire y ClickStack, dan el camino más corto. Las basadas en modelo de objetos obligan a paginar o a agregar en el cliente. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)
- Limitaciones declaradas por los autores: es "a controlled case study of tool shape, not a model-independent leaderboard". No mide fiabilidad en producción, coste de ingesta, alerting, UI, retención ni preparación enterprise. Advierte que un agente descuidado puede escribir SQL malo. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)

### Inferences
- **Benchmark de autoría del proveedor (señalado).** El diseño favorece estructuralmente a las herramientas con SQL libre, que es lo que vende Logfire. La tarea es de agregación analítica, donde SQL gana por construcción. No evalúa tareas como "crea un dataset y lanza un eval", donde Braintrust, Langfuse o Phoenix tienen ventaja.
- Comparar ~100 tokens de Logfire con ~97k de Phoenix mezcla un valor medido con uno modelado (descarga completa). No son magnitudes equivalentes.
- Para el harness engineer el hallazgo útil sí se sostiene con independencia del sesgo: para cerrar el loop conviene un MCP que permita consultas agregadas acotadas (SQL o equivalente) y que devuelva links a traces.

### Gaps
- No hay replicación independiente del experimento, ni datos con un modelo fijo (por ejemplo, la misma tarea con Claude o Codex autónomos y varias semillas).
- No se publica el código o dataset del experimento en la página leída (no verificado).

## 2. ¿Qué MCPs permiten a un agente de código consultar sus propios traces, depurarse y evaluar cambios de harness (cerrar el loop)?

### Takeaway
A noviembre de 2026, casi todos los vendors tienen un MCP remoto (streamable HTTP) con lectura de traces. Pocos combinan SQL o consultas agregadas con escritura de datasets, scorers y evals:
- **Braintrust** es el más completo para el ciclo "eval de variante de harness".
- **Logfire** y **ClickStack** son los mejores para consultas SQL ad hoc sobre telemetría OTel.
- **Langfuse** (OSS, self-host, lectura/escritura) es la opción abierta más completa.
- **Datadog, Grafana, Sentry y Honeycomb** son MCPs de observabilidad generalista o APM, más útiles para depurar que para hacer evals.

### Cited Findings

**Braintrust (SaaS, con plano de datos híbrido; MCP alojado)** [consultado 2026-11-04]
- Endpoint `api.braintrust.dev/mcp` (UE: `api-eu.braintrust.dev/mcp`). Se habilita en Settings > MCP Servers. — [Braintrust docs](https://www.braintrust.dev/docs/integrations/developer-tools/mcp); [Metabase](https://www.metabase.com/integrations/braintrust)
- Tool `sql_query` sobre experimentos, datasets y logs (SELECT/WHERE/GROUP BY/ORDER BY/LIMIT). Si el resultado es grande devuelve un `overflow_url`. También `infer_schema` y `summarize_experiment` (con comparación contra baseline). — [Braintrust blog](https://www.braintrust.dev/blog/braintrust-mcp); [changelog](https://braintrust.dev/docs/changelog) (vía resumen de búsqueda; los nombres de tools varían entre fuentes)
- Escritura: crear prompts versionados, evaluadores y scorers, editar datasets y ejecutar evals. Funciona desde Claude Code, Cursor y Codex. — [Braintrust blog](https://www.braintrust.dev/blog/braintrust-mcp)
- Contexto: Serie B de $80M a una valoración de $800M (feb 2026), según un post de terceros. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

**Pydantic Logfire (SaaS; self-hosted en Enterprise; MCP remoto)** [consultado 2026-11-04]
- Endpoints `https://logfire-us.pydantic.dev/mcp` y `https://logfire-eu.pydantic.dev/mcp` (streamable HTTP). Usa OAuth de navegador por defecto, o una API key con scope `project:read` como Bearer. En self-hosted se usa la URL propia (`…/mcp`). El MCP local está **deprecado**. — [Logfire docs](https://pydantic.dev/docs/logfire/guides/mcp-server/)
- Tools: `query_run` (SQL sobre telemetría), `query_schema_reference`, `query_find_exceptions_in_file`, CRUD de dashboards, alertas SQL, issues (`issue_list`, `issue_set_states`), variables gestionadas (feature flags), `local_dev_session` y `agent-feedback` (Enterprise/self-hosted). — [Logfire docs](https://pydantic.dev/docs/logfire/guides/mcp-server/)
- Los admins pueden restringir a solo lectura. Logfire Cloud tiene límite de queries concurrentes y un presupuesto diario por organización; cuando se agota, las queries MCP se rechazan. — [Logfire docs](https://pydantic.dev/docs/logfire/guides/mcp-server/)
- El MCP local antiguo exponía `arbitrary_query` con un lookback máximo de 7 días. — [Glama](https://glama.ai/mcp/servers/@pydantic/logfire-mcp/tools/arbitrary_query) (directorio)

**Langfuse (OSS MIT en el core; Cloud y self-host; MCP nativo)** [consultado 2026-11-04]
- Endpoint `/api/public/mcp` en Cloud EU, US, JP y HIPAA, y en self-hosted (`https://your-domain.com/api/public/mcp`). Transporte streamableHttp, stateless. Auth Basic con `pk-lf:sk-lf` en base64, por proyecto. **Lectura y escritura activadas por defecto**; para dejarlo en solo lectura se usa un allowlist en el cliente. — [Langfuse docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)
- Tools nombradas: `listPrompts`, `listObservations`, `getObservationFilterValues`. La lista completa está en mcp.reference.langfuse.com. Pydantic contó 52 tools (jul 2026) y un directorio cuenta 86, así que el número es inconsistente. — [Langfuse docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server); [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want); [Oodle](https://www.oodle.ai/guides/mcp/langfuse) (directorio)
- Langfuse recomienda su "Agent Skill" (CLI) en lugar del MCP cuando el agente tiene bash. — [Langfuse docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)
- Self-host detrás de un proxy: hay que preservar el header Host o fijar `LANGFUSE_MCP_ALLOWED_HOSTS`; si no, devuelve 403. — [Langfuse docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)
- Existen MCPs comunitarios como avivsinai/langfuse-mcp (~48 tools, modo read-only y grupos de tools). — [GitHub](https://github.com/avivsinai/langfuse-mcp)

**ClickHouse / ClickStack (OSS + Managed + BYOC)**
- MCP de ClickStack anunciado en mayo de 2026 en el ClickStack open source, con tools semánticas de alto nivel en vez de SQL crudo. Se extendió a Managed ClickStack el 2026-06-24. Endpoint `https://mcp.clickhouse.cloud/clickstack`, **solo OAuth 2.0** (sin API keys); hay que habilitar MCP en la consola. Soporta OSS, BYOC y Cloud, pero no HyperDX v1. — [ClickHouse blog](https://clickhouse.com/blog/announcing-managed-clickstack-mcp-server); [ClickStack MCP docs](https://clickhouse.com/docs/use-cases/observability/clickstack/mcp); [Open House](https://clickhouse.com/blog/observability-mcp-server-ai-notebooks)
- Managed ClickStack es GA y ClickStack Cloud (serverless) está en private preview, ambos desde mayo de 2026. — [ClickHouse Open House](https://clickhouse.com/blog/observability-mcp-server-ai-notebooks)
- **Afirmación de proveedor:** 25% menos tool calls y mejores scores que el MCP genérico de ClickHouse, según un benchmark interno. — [ClickHouse blog](https://clickhouse.com/blog/announcing-managed-clickstack-mcp-server)

**Arize Phoenix (OSS, self-host; Arize AX como SaaS)**
- Phoenix trae un endpoint MCP remoto integrado (`/mcp` de la instancia) para consultar traces, datasets y experimentos. El paquete npm `@arizeai/phoenix-mcp` (>30 tools: prompts, datasets, experimentos) queda en modo mantenimiento. — [GitHub Arize-ai/phoenix](https://github.com/Arize-ai/phoenix) (vía resumen de búsqueda); [directorio](https://www.augmentcode.com/mcp/arize-phoenix-mcp-server)
- Phoenix se apoya en las convenciones GenAI y OpenInference de OTel. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

**LangSmith (SaaS; self-host en Enterprise)**
- MCP oficial (paquete `langsmith-mcp-server`, con API key): threads y traces (`fetch_runs`), fetch/push de prompts, datasets y experimentos, y uso de facturación. — directorios, [augmentcode](https://www.augmentcode.com/tools/best-ai-agent-observability-tools); Pydantic lo usó como MCP **local** con `fetch_runs` paginado — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)

**Galileo (SaaS)**
- MCP de primera parte documentado como integración IDE (evals, experimentos, datasets, prompts y señales de log-stream). Pydantic contó 9 tools. Galileo abrió como open source su "Agent Control Plane" el 2026-03-11. — [Pydantic](https://pydantic.dev/articles/observability-tools-agents-want); [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

**Datadog (SaaS)**
- MCP oficial **GA en marzo de 2026** (un post de terceros da el 9 de marzo). Es modular, con toolsets que incluyen LLM Observability; las cifras de tools varían (50+ o 140+ según la fecha de la reseña). Hay una nota de que usa la ruta `/api/unstable/` pese a ser GA. — [datadog-labs/mcp-server](https://github.com/datadog-labs/mcp-server); [ChatForest](https://chatforest.com/reviews/datadog-mcp-server/) (reseña de terceros); [dev.to](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

**Grafana (OSS + Cloud)**
- `mcp-grafana` es open source y existe una versión alojada `mcp.grafana.com/mcp` para Grafana Cloud. Cubre dashboards, Prometheus, Loki, Tempo (traces), alerting, OnCall e incidentes. — [ChatForest](https://chatforest.com/reviews/monitoring-observability-mcp-servers/) (terceros)

**Honeycomb (SaaS)**
- Deprecó su MCP self-hosted en favor de un endpoint MCP alojado, con soporte para Cursor, Claude Code, AWS DevOps Agent y otros clientes. — [IAN blog](https://iancloud.ai/blog/mcp-servers-observability-telemetry-stack-2026); [ChatForest](https://chatforest.com/categories/observability-monitoring/) (terceros)

**Sentry (SaaS + self-host)**
- MCP alojado en `mcp.sentry.dev/mcp` con OAuth, más una opción stdio local para Sentry self-hosted. Da acceso a errores, traces, logs e issues, y puede invocar Seer (análisis de causa raíz). — [eSEOspace](https://eseospace.com/blog/sentry-mcp-server/); [GitHub getsentry/sentry-mcp](https://github.com/mcp/getsentry/sentry-mcp)
- Sentry AI Agent Monitoring: traza ejecuciones de agentes, tool calls, interacciones con modelos y handoffs, además de la ejecución de tools de servidores MCP. — [Sentry docs](https://docs.sentry.io/ai/monitoring); [Sentry Insights Agents](https://docs.sentry.io/product/insights/agents/)
- Monitorización de servidores MCP lanzada el 2025-08-14. — [SiliconANGLE](https://siliconangle.com/2025/08/14/sentry-launches-mcp-server-monitoring-give-developers-deeper-operational-insight/)

**Otros / OSS de nicho**
- Iris (MIT): MCP con `log_trace`, `evaluate_output` y `get_traces`. El autor del post de dev.to es su fundador (sesgo), y el tier cloud quedó sin fecha en ago 2026. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)
- New Relic lanzó su Agentic Platform en feb 2026, e IBM Instana añadió observabilidad específica de MCP. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

### Inferences
- Bucle recomendado para comparar variantes de harness:
  1. El harness (Claude Code o Codex) exporta OTel a un backend.
  2. El agente consulta por MCP agregados por `session.id` o variante (coste, tokens, éxito de tools).
  3. Los resultados se cargan como dataset o experimento en Braintrust, Langfuse o Phoenix para puntuarlos.
- Braintrust y Langfuse son los únicos de la lista con MCP documentado que **escribe** datasets/evals desde el agente; Phoenix lo ofrece vía tools de datasets y experimentos.
- Escritura por defecto (Langfuse) y scopes OAuth amplios (Sentry) son un riesgo para agentes autónomos. Conviene usar allowlists de solo lectura en el harness.
- **Coste por tarea aceptada**: ningún MCP lo trae como métrica nativa. Hay que construirlo con SQL o consultas uniendo `claude_code.cost.usage` (o `api_request.cost_usd`) con un evento de aceptación (`code_edit_tool.decision`, `commit.count`, `pull_request.count`, o un score del eval). Por eso los backends con SQL (Logfire, ClickStack, Braintrust `sql_query`, Grafana/Prometheus) encajan mejor.

### Gaps
- **Precios:** no obtuve tarifas oficiales actualizadas (nov 2026) de ningún vendor dentro del presupuesto de búsqueda. Hay que consultar las páginas de pricing directamente.
- No verifiqué en documentación oficial la lista de tools ni el estado GA/beta de Phoenix, LangSmith, Galileo, Honeycomb ni Grafana. La información procede de directorios o reseñas de terceros.
- No confirmé si el MCP de Langfuse expone escritura de datasets, scores o evals (la doc oficial no lo detalla).
- No hay datos sobre si el MCP de Datadog permite lanzar evals de LLM Observability o solo leer.

## 3. ¿Cómo exportan OTel Claude Code, Codex y otros harnesses, y qué backends con MCP los ingieren?

### Takeaway
Claude Code exporta métricas y eventos/logs por OTLP de forma estable, y traces en **beta**. Incluye coste en USD y tokens por request, decisiones de edición y commits/PRs, lo que basta para calcular el coste por tarea aceptada. Codex CLI exporta logs y traces OTLP mediante `[otel]` en `config.toml`. Cualquier backend que acepte OTLP (Logfire, Langfuse, Phoenix, ClickStack, Honeycomb, Grafana/Tempo, Datadog, Sentry) puede ingerirlos y consultarse después por su MCP.

### Cited Findings
- Claude Code: telemetría opt-in con `CLAUDE_CODE_ENABLE_TELEMETRY=1`.
  - Exporters `OTEL_METRICS_EXPORTER` (otlp/prometheus/console/none) y `OTEL_LOGS_EXPORTER`.
  - `OTEL_EXPORTER_OTLP_PROTOCOL` (grpc, http/json, http/protobuf), **sin protocolo por defecto**.
  - La temporalidad de métricas por defecto es `delta`.
  — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage) [consultado 2026-11-04]
- Métricas de Claude Code: `claude_code.cost.usage` (USD), `token.usage` (input/output/cacheRead/cacheCreation), `lines_of_code.count`, `commit.count`, `pull_request.count`, `code_edit_tool.decision` (accept/reject), `active_time.total` y `session.count`. — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage)
- Eventos de Claude Code: `user_prompt`, `assistant_response`, `tool_result`, `tool_decision`, `api_request` (con `cost_usd` y tokens), `api_error`, `api_refusal` y `api_request_body`/`api_response_body` (con `OTEL_LOG_RAW_API_BODIES`). Se correlacionan con `prompt.id`, `request_id` y `tool_use_id`. — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage)
- **Traces (beta)** de Claude Code: requieren `CLAUDE_CODE_ENHANCED_TELEMETRY_BETA=1` y `OTEL_TRACES_EXPORTER=otlp`.
  - Jerarquía: `claude_code.interaction` → `llm_request`, `hook`, `tool` (→ `tool.blocked_on_user`, `tool.execution` y subagentes).
  - Inyecta `TRACEPARENT` en los subprocesos Bash, lo que permite unir el trace del agente con el de los tests que lanza.
  — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage)
- Privacidad en Claude Code: el contenido va redactado por defecto. Se habilita con `OTEL_LOG_USER_PROMPTS`, `OTEL_LOG_TOOL_DETAILS`, `OTEL_LOG_TOOL_CONTENT` y `OTEL_LOG_RAW_API_BODIES`. `OTEL_RESOURCE_ATTRIBUTES` sirve para etiquetar (útil para marcar la **variante de harness**). Un `.claude/settings.json` de repo no puede activar telemetría. — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage)
- La doc de Claude Code solo nombra Prometheus y "colectores OTLP" genéricos, sin vendors concretos. — [Claude Code docs](https://code.claude.com/docs/en/monitoring-usage)
- Codex CLI:
  - La sección `[otel]` en `~/.codex/config.toml` es opt-in, con pipelines separados `otel.exporter` (logs) y `otel.trace_exporter` (traces), por HTTP o gRPC.
  - `log_user_prompt` controla la redacción del prompt. El span raíz se llama `session_loop` y el servicio `codex_cli_rs` (las fuentes discrepan).
  - Hay discrepancias sobre si exporta métricas.
  — [Codex PR #2103](https://github.com/openai/codex/pull/2103) (sep 2025); [blog D. Vaughan, 2026-04-16](https://codex.danielvaughan.com/2026/04/16/codex-cli-opentelemetry-observability-tracing-agent-sessions/); [guía Coralogix](https://docs-docusaurus.kinsta.page/integrations/ai-observability/codex-cli/) (terceros, sintaxis inconsistente)
- Langfuse documenta tracing de MCP (propagación de contexto entre cliente y servidor MCP). — [Langfuse MCP tracing](https://langfuse.com/docs/observability/features/mcp-tracing)

### Inferences
- Para A/B de harness, se etiqueta cada variante con `OTEL_RESOURCE_ATTRIBUTES=harness.variant=X` y luego se consulta por MCP con SQL: coste sumado por variante dividido entre las tareas aceptadas.
- Como los traces de Claude Code son beta y los atributos `claude_code.*` no siguen `gen_ai.*`, cada backend tiene que mapearlos. Los backends SQL (Logfire, ClickStack) son más tolerantes a esquemas no estándar que los que esperan OpenInference o `gen_ai.*` (Phoenix, Langfuse).

### Gaps
- No verifiqué en la documentación oficial de OpenAI la sintaxis actual de `[otel]` en Codex (las fuentes son blogs).
- No investigué otros harnesses (Gemini CLI, Cursor, OpenCode, Aider) por límite de presupuesto.
- No hay una guía oficial de un vendor que muestre ingesta de traces de Claude Code más consulta MCP de punta a punta verificada.

## 4. Estado de las convenciones semánticas OTel GenAI / MCP en 2026

### Takeaway
A nov 2026, todo lo `gen_ai.*`, incluidas las convenciones MCP, sigue en estado **Development** (no Stable). Las convenciones MCP llegaron en v1.39. El 2026-06-12 (semconv v1.42.0) GenAI y MCP se movieron a un repositorio propio, `open-telemetry/semantic-conventions-genai`, y no hay calendario público de estabilización.

### Cited Findings
- Todos los atributos, spans y métricas `gen_ai.*` siguen marcados como Development. Los únicos estables en un span GenAI son heredados del core (`error.type`, `server.address`, `server.port`). — [dev.to azena-ai](https://dev.to/azena-ai/opentelemetrys-genai-semantic-conventions-are-not-stable-yet-heres-what-actually-shipped-in-2026-3mke); [Dash0, act. 2026-09-14](https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained)
- Nombres de span MCP: patrón `{mcp.method.name} {target}`, donde el target coincide con `gen_ai.tool.name` o `gen_ai.prompt.name`. Introducidas en v1.39. — [Greptime, 2026-05-09](https://www.greptime.com/blogs/2026-05-09-opentelemetry-genai-semantic-conventions); [dev.to](https://dev.to/mr_manushukla/opentelemetry-genai-conventions-zero-stable-genai-attributes-in-2026-and-what-to-ship-anyway-1l5h)
- Movimiento a `open-telemetry/semantic-conventions-genai` el 2026-06-12 con v1.42.0. Las páginas antiguas quedan como redirecciones. — fuentes secundarias resumidas en la búsqueda ([Dash0](https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained); [dev.to azena-ai](https://dev.to/azena-ai/opentelemetrys-genai-semantic-conventions-are-not-stable-yet-heres-what-actually-shipped-in-2026-3mke))
- **Contradicción:** businesstechnavigator.com (2026-06-22) afirma que se "estabilizaron" en junio de 2026, y otras fuentes dicen "stable desde v1.37". Ambas afirmaciones contradicen a las demás fuentes y se consideran poco fiables. — [businesstechnavigator](https://businesstechnavigator.com/news/opentelemetry-genai-semantic-conventions-agents-2026)
- Un post de marzo de 2026 dice que las convenciones de agent spans y MCP están "publicadas", lo cual es compatible con "publicadas en Development". — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)
- Sin verificar (fuente única): la spec MCP 2026-07-28 habría deprecado el Logging a nivel de protocolo (junto con Roots, Sampling y HTTP+SSE) con un plazo de 12 meses. — resumen de búsqueda sin fuente primaria confirmada ([dev.to mrclaw207](https://dev.to/mrclaw207/mcp-observability-is-still-a-gap-heres-what-to-do-about-it-700))

### Inferences
- Para evitar que los dashboards y queries se rompan con renombrados de atributos, conviene fijar la versión de semconv en el colector o usar backends SQL que toleren cambios de nombre.
- Claude Code emite su propio namespace `claude_code.*` en lugar de `gen_ai.*`, así que quien quiera vistas "GenAI-nativas" (Phoenix, Langfuse, Datadog LLM Obs) puede necesitar un processor de transformación en el colector OTel.

### Gaps
- No pude leer directamente el repo `open-telemetry/semantic-conventions-genai` para confirmar la versión y el estado exactos a 2026-11-04.
- La deprecación del logging en la spec MCP 2026-07-28 queda sin confirmar en modelcontextprotocol.io.

## 5. Eventos de mercado 2026 e implicaciones

### Takeaway
El evento clave es la compra de Langfuse por ClickHouse (2026-01-16). Langfuse sigue con licencia MIT en el core y con Cloud independiente, y converge con ClickStack en el mismo motor. Hay además consolidación y capital en el sector (Braintrust Serie B, Datadog MCP GA, ClickStack MCP), aunque tampoco faltan señales escépticas sobre MCP.

### Cited Findings
- 2026-01-16: ClickHouse adquiere Langfuse junto con una Serie D de $400M (liderada por Dragoneer, valoración de ~$15B según prensa). El precio no se divulgó. — [ClickHouse blog](https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability.md); [Langfuse](https://langfuse.com/blog/joining-clickhouse); [SiliconANGLE](https://siliconangle.com/2026/01/16/database-maker-clickhouse-raises-400m-acquires-ai-observability-startup-langfuse/); [BusinessWire](https://businesswire.com/news/home/20260116008883/en/ClickHouse-Raises-$400M-Series-D-Led-by-Dragoneer-to-Accelerate-Expansion-Across-Analytics-and-AI-Infrastructure); [WebProNews](https://www.webpronews.com/clickhouse-acquires-langfuse-raises-400m-at-15b-valuation-for-ai-push)
- Langfuse ya corría sobre ClickHouse. Según ClickHouse, sigue siendo 100% open source bajo MIT en el core y Langfuse Cloud continúa como servicio independiente. — [ClickHouse blog](https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability.md)
- Feb 2026: Braintrust levanta una Serie B de $80M a una valoración de $800M. También en feb 2026, New Relic lanza su Agentic Platform. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2) (fuente con sesgo de proveedor)
- Mar 2026: Datadog MCP pasa a GA. El 2026-03-11, Galileo abre como open source su Agent Control Plane. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2); [ChatForest](https://chatforest.com/reviews/datadog-mcp-server/)
- 2026-03-11: el CTO de Perplexity dice que se alejan de MCP hacia APIs y CLIs directas. Langfuse también recomienda su Skill/CLI frente al MCP cuando hay bash. — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2); [Langfuse docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)
- May y jun 2026: ClickStack MCP (OSS, y Managed desde el 2026-06-24). Managed ClickStack GA. — [ClickHouse](https://clickhouse.com/blog/announcing-managed-clickstack-mcp-server)
- Dic 2025: Anthropic dona MCP a la Agentic AI Foundation (Linux Foundation). — [dev.to Ian Parent](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)

### Inferences
- Elegir Langfuse en 2026 es ahora apostar por el ecosistema ClickHouse: OSS y self-host siguen viables, y además existe la ruta natural de unir traces LLM (Langfuse) con telemetría general (ClickStack) en el mismo motor SQL. Si la cláusula MIT se mantiene, el riesgo de lock-in es bajo, pero conviene vigilar las features "EE".
- Que vendors (Langfuse) y usuarios grandes (Perplexity) recomienden CLI o skills frente a MCP sugiere que el harness engineer debería evaluar ambas superficies, y que el coste de contexto de los MCPs con 50-140 tools es real (coincide con la tesis de Pydantic).

### Gaps
- No encontré análisis independientes del impacto de la adquisición en el roadmap ni en la licencia de Langfuse más allá de las declaraciones de las propias empresas.
- No verifiqué de forma independiente la ronda de Braintrust ni las fechas de New Relic (fuente única y sesgada).
