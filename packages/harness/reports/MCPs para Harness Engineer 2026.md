# Conecta pocos MCPs, filtrados y medidos

**En noviembre de 2026, un harness engineer necesita pocos MCPs. Los que valen la pena son los que dan algo que la shell no da: documentación posterior al corte de entrenamiento (Context7, DeepWiki, docs de vendor), acceso gobernado con OAuth y solo lectura impuesta por el servidor (GitHub, Supabase, Sentry, Linear) y consultas agregadas sobre las trazas del propio agente (Logfire, ClickStack, Braintrust, Langfuse).** Para todo lo que ya tiene una CLI madura que el modelo conoce (`git`, `gh`, `psql`, Playwright), CLI más una skill corta es la opción por defecto. **La única comparación primaria publicada, GitHub MCP frente a `gh`, da el mismo 100 % de éxito y entre 1,3 y 80 veces más tokens con MCP. No hay medición independiente de que un MCP mejore la tasa de éxito frente a una CLI.** Esa diferencia de tokens se reduce mucho cuando el cliente difiere las definiciones (tool search). El coste que sigue mandando es el tamaño de las respuestas, y se controla con toolsets, filtros de campos y topes de salida. La spec cambió de base: la revisión **2026-07-28** elimina sesiones y handshake, convierte Tasks en extensión y depreca Sampling, Roots, Logging y Dynamic Client Registration. Conviene construir los servidores propios sin esas piezas. La seguridad tampoco la resuelven los escáneres. Se decide al configurar: allowlist gestionada, versiones fijadas, read-only por defecto, contenedores para servidores locales y no reunir en una misma sesión datos privados, contenido no confiable y canal de salida. La recomendación práctica es un set inicial de cuatro o cinco servidores, cada uno con su filtro, y conservar cada uno solo si mejora el **coste por tarea aceptada** en tareas propias.

**Alcance y método.** El corte es inclusivo: **4 de noviembre de 2026, fin de día UTC**. El informe sintetiza las cuatro notas de `research_notes/MCPs para Harness Engineer 2026/` (protocolo y construcción, desarrollo y contexto, observabilidad y evals, seguridad y gobernanza) y reutiliza los informes previos *Harness engineering estado y evidencia*, *Harness mínimo con criterio* y *MCP de memoria e indexación*. Los MCP de memoria no se reinvestigaron, solo se enlazan. A lo largo del texto se distinguen tres niveles: **verificado** (spec, documentación o repositorio oficial, paper), **afirmación de proveedor** (el vendor sobre su producto o un competidor sobre otro) y **secundaria** (blogs, agregadores, directorios). Cuando dos fuentes chocan, prevalece la primaria y se dice. No se instalaron servidores ni se reprodujeron benchmarks. Los READMEs consultados casi nunca muestran versión ni fecha de release, así que "mantenido en 2026" se infiere de commits y actividad, no de un changelog fechado. Las configuraciones de la sección 6 son plantillas de partida que hay que comprobar contra la documentación vigente de cada servidor y cliente.

## 1. La spec 2026-07-28 rompe con sesiones y deprecaciones

El protocolo tuvo dos revisiones en los últimos doce meses, y la segunda obliga a revisar los harnesses existentes. La **2025-11-25** añadió tasks experimentales, elicitation en modo URL, tool calling dentro de sampling, Client ID Metadata Documents (CIMD) como registro OAuth recomendado, iconos y una guía oficial de nombres de tools. Para el diseño de tools importa un detalle: los errores de validación de entrada deben devolverse como **Tool Execution Errors, "para permitir la autocorrección del modelo"**, no como errores de protocolo ([changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog)). En diciembre de 2025 Anthropic donó MCP a la **Agentic AI Foundation**, bajo la Linux Foundation, junto con goose y AGENTS.md ([blog MCP](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/)). En enero de 2026, MCP Apps (interfaces `ui://` en iframe sandbox) se convirtió en la primera extensión oficial ([blog MCP](https://blog.modelcontextprotocol.io/)).

La revisión **2026-07-28**, final desde el 28 de julio, es la ruptura. **Desaparecen las sesiones de protocolo, el header `Mcp-Session-Id` y el handshake `initialize`**. Cada petición lleva versión y capacidades en `_meta`, y el estado entre llamadas viaja en handles explícitos creados por el servidor. Cuando el servidor necesita algo del usuario a mitad de una llamada, ya no inicia peticiones propias: devuelve `input_required` y el cliente reintenta (patrón MRTR). Tasks pasa a ser extensión. Desaparece la reanudación de streams SSE, de modo que si el stream cae, el cliente reemite la petición. Para el harness hay además dos cambios útiles. Los servidores **deberían devolver las tools en orden determinista para mejorar el acierto de la caché de prompts**, y los headers `Mcp-Method`/`Mcp-Name` facilitan el enrutado en gateways. Quedan **deprecados Roots, Sampling, Logging, el transporte HTTP+SSE y Dynamic Client Registration**, con retirada no antes del 28 de julio de 2027 ([changelog 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog); [guía de migración AAIF](https://aaif.io/blog/mcp-2026-07-28-whats-changing-and-how-to-migrate)). La consecuencia práctica: **un servidor propio nuevo no debería apoyarse en sampling, roots ni logging de protocolo**. Las rutas van como parámetros, las llamadas al LLM van directas al proveedor y la telemetría sale por stderr u OpenTelemetry.

El ecosistema de distribución madura más despacio que la spec. El **MCP Registry sigue en preview** desde septiembre de 2025, con la API congelada en v0.1 y un aviso de que "pueden ocurrir breaking changes o resets de datos". No hay anuncio de GA a la fecha de corte ([registry v1.3.5](https://pkg.go.dev/github.com/modelcontextprotocol/registry@v1.3.5)). Para servidores locales existe el formato `.mcpb` de instalación en un clic. Los SDK Tier 1 son TypeScript, Python, Go y C#, y Rust y Ruby se sumaron después según fuentes secundarias. El Inspector v2 es el oficial desde el 28 de julio. Conviene fijar al menos la **2.12.0**, que corrigió tres vulnerabilidades de versiones v2 anteriores (secundaria: [repo Inspector](https://github.com/modelcontextprotocol/inspector)). No existe una matriz oficial de qué cliente implementa qué parte de la spec. Un registro secundario contó 13 clientes con elicitation documentada, incluidos Claude Code, Codex CLI, Cursor y VS Code, y Gemini CLI no aparecía ([developersdigest, 18-10-2026](https://www.developersdigest.tech/blog/mcp-client-features-explained-2026)). **Antes de diseñar sobre Tasks, Apps o elicitation hay que comprobar el soporte en cada cliente objetivo.**

## 2. CLI y MCP empatan en éxito y se separan en tokens

La pregunta "¿MCP o CLI?" tiene más opinión que datos. La evidencia primaria se reduce a un repositorio con una sola ejecución por tarea y a casos ilustrativos de los propios vendors.

| Evidencia | Qué midió | Resultado | Nivel |
|---|---|---|---|
| Scalekit, GitHub MCP frente a `gh` | Claude Sonnet 4, 5 tareas de GitHub, **una ejecución** (la metodología pedía 30) | **100 % de éxito en ambos**. Tokens CLI 1.365–13.524 frente a MCP 17.347–400.013. En la tarea de metadata, MCP necesitó 2 llamadas y 7,7 s y la CLI 8 llamadas y 50,8 s, por ensayo y error con `gh` | Verificado en repo, n muy pequeño ([repo](https://github.com/scalekit-inc/mcp-vs-cli-benchmark)) |
| Versión divulgada del mismo estudio | "75 runs, CLI 100 % frente a MCP 72 %" | Los fallos serían timeouts contra el endpoint remoto de GitHub, no fallos del protocolo | Secundaria; **contradice al repo, no verificada** ([MindStudio](https://www.mindstudio.ai/blog/mcp-servers-35x-more-tokens-cli-tools-reliability-benchmark)) |
| Checkly, Playwright MCP frente a CLI+skill | 1 tarea, 3 ejecuciones en Claude Code, 30-07-2026 | ~48–50k frente a ~45–48k tokens: **la ventaja de 4x anunciada se desvanece** con carga diferida y resource links | Secundaria con método declarado ([Checkly](https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/)) |
| Wrapper CLI propio frente a AWS MCP | Benchmark de un practicante | −43 % a −60 % de tokens de entrada con **igual éxito**, a cambio de escribir y mantener el wrapper | Secundaria ([DEV](https://dev.to/webramos/mcp-vs-cli-for-ai-agents-a-real-aws-benchmark-and-why-the-popular-narrative-asks-the-wrong-4h8)) |
| Anthropic, tool search | Evals MCP internas, 24-11-2025 | Contexto inicial ~77k → ~8,7k tokens (−85 %). Precisión de selección Opus 4 49 % → 74 %; Opus 4.5 79,5 % → 88,1 % | Afirmación de proveedor sobre su producto ([Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)) |
| Anthropic, code execution con MCP | Ejemplo Drive → Salesforce, 04-11-2025 | ~150.000 → ~2.000 tokens (−98,7 %), con sandbox obligatorio | Proveedor, **un ejemplo ilustrativo** ([Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp)) |
| Cloudflare Code Mode | API de 2.594 endpoints | ~1,17 M tokens como tools nativas frente a ~1.000 con `search()` + `execute()` en un Worker aislado | Proveedor ([docs Cloudflare](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/)) |

Todas las fuentes coinciden en algo: **la CLI es más barata cuando el harness carga todas las definiciones MCP de entrada. Ninguna fuente primaria muestra que la CLI sea más fiable ni que el MCP mejore el éxito.** Con tool search activo, las definiciones dejan de ser un coste fijo y pasa a dominar el volumen de las respuestas. El caso extremo de Scalekit, 400.013 tokens para resumir PRs por contribuidor, viene de volcar JSON grande, no de los schemas. Esto desplaza la optimización a parámetros como `fields` y `minimal_output` del GitHub MCP, a los resource links que escriben a disco y a los topes del cliente. Claude Code limita la salida MCP a **25.000 tokens** por defecto (`MAX_MCP_OUTPUT_TOKENS`) y guarda en fichero los resultados de texto de más de 50.000 caracteres ([docs Claude Code MCP](https://code.claude.com/docs/en/mcp)). Un matiz sobre tool search: la documentación de Claude Code lo da por activado por defecto, pero **con gateways o `ANTHROPIC_BASE_URL` de terceros puede quedar desactivado**, y entonces vuelven a pesar los ~8–26k tokens de un GitHub MCP completo. El umbral de activación automática de ~10 % del contexto aparece solo en fuentes secundarias.

Los benchmarks académicos de agentes con MCP explican por qué lo más rentable es reducir pasos y herramientas visibles. En **MCPMark**, el mejor modelo logra **52,56 % pass@1 pero solo 33,86 % pass^4**, con unas 17 llamadas por tarea ([arXiv 2509.24002](https://arxiv.org/abs/2509.24002)). En **DynamicMCPBench** (aceptado en EMNLP 2026), los mejores modelos resuelven aproximadamente la mitad de las tareas sobre 121 servidores vivos, **un 31 % no lo resuelve ningún modelo** y la precisión cae **del 39 % en cadenas cortas al 13 % en las largas** ([arXiv 2607.20531](https://arxiv.org/abs/2607.20531)). En **LiveMCPBench**, los errores al elegir la herramienta explican casi la mitad de los fallos ([arXiv 2508.01780](https://arxiv.org/abs/2508.01780)). En MCP-Universe, Cursor no superó a un ReAct estándar ([arXiv 2508.14704](https://arxiv.org/abs/2508.14704)). Varios de esos modelos ya están superados, así que las cifras absolutas valen como referencia. Lo que sigue vigente es la forma de los fallos: **fiabilidad que cae con la repetición y con la longitud de la cadena, y errores al elegir la herramienta**.

### Regla de decisión: MCP, CLI+skill o código

La regla que respalda esta evidencia se aplica en orden, por capacidad y no por servidor:

1. **¿El agente tiene shell con sandbox y existe una CLI madura que el modelo ya conoce** (`git`, `gh`, `psql`, `aws`, `kubectl`, Playwright CLI)? Entonces **CLI + una skill breve** con los comandos y flags útiles. Es más barato en reposo (en una medición, la mediana fue de **78 tokens por skill frente a 177,5 por tool**, secundaria: [Towards AI](https://pub.towardsai.net/4f4bd109e294)) y al menos igual de fiable en los datos disponibles.
2. **Elegir MCP cuando aporta algo que la CLI no tiene**:
   - el cliente no tiene shell (Desktop, web, agente cloud);
   - hace falta OAuth o acceso multiusuario gestionado;
   - el servicio no tiene CLI (DeepWiki, docs de vendor, Linear);
   - la frontera de permisos debe imponerla el servidor y no una instrucción, como el usuario Postgres de solo lectura de Supabase o el lockdown de GitHub;
   - hace falta estado persistente con introspección (sesión de navegador, DevTools);
   - hay que distribuir la misma capacidad a varios clientes.
3. **Si el catálogo es grande o las respuestas son voluminosas**, activar tool search o carga diferida, filtrar toolsets y poner tope a la salida. Si los datos intermedios no necesitan pasar por el modelo, mover el trabajo a **code execution o Code Mode**, aceptando que el sandbox se vuelve un control obligatorio.
4. **Medir y retirar.** Comprobar el coste real con `/context` en el propio setup, porque las cifras publicadas para GitHub van de 8k a 55k según toolsets y versión. Conservar el servidor solo si mejora el coste por tarea aceptada, como se propuso en *Harness mínimo con criterio*.

Los propios vendors avalan la regla. **El README de Playwright MCP recomienda a los coding agents usar Playwright CLI + skills** y reservar el MCP para bucles con estado persistente ([microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp)). Langfuse recomienda su skill/CLI cuando el agente tiene bash ([Langfuse MCP](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)). Context7 (`ctx7`) y Chrome DevTools (`chrome-devtools`) publican CLI y skill junto al servidor ([Context7](https://github.com/upstash/context7); [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)). La postura contraria más fuerte se ha visto en la conversación pública más que en datos: el CTO de Perplexity anunció en marzo que se alejaban de MCP hacia APIs y CLIs (secundaria: [dev.to](https://dev.to/irparent/the-state-of-mcp-agent-observability-march-2026-3nd2)). Para un harness con shell no conviene usar MCP por defecto, pero en un harness sin shell o multiusuario MCP sigue siendo la opción natural.

## 3. Una docena de servidores oficiales cubre el trabajo del harness

El patrón dominante en 2026 es **vendor oficial, remoto por Streamable HTTP, OAuth y filtrado configurable**. Casi todos los servidores relevantes ya son de primera parte. Lo que controla el harness engineer es sobre todo **qué subconjunto expone**, más que qué servidor elige. La tabla resume el inventario; las cifras de tokens son de fuentes secundarias o del proveedor y hay que remedirlas.

| Capacidad | Servidor (mantenedor) | Superficie y filtro | Coste en contexto | Evidencia de beneficio | Veredicto |
|---|---|---|---|---|---|
| Docs de librerías | **Context7** (Upstash) | 2 tools (`resolve-library-id`, `query-docs`); remoto `mcp.context7.com/mcp` con API key; CLI `ctx7` + skill | Mínimo | Solo del proveedor, sin cifras ([repo](https://github.com/upstash/context7)) | Adoptar |
| Docs de repos públicos | **DeepWiki** (Cognition) | 3 tools; `mcp.deepwiki.com/mcp`, gratis, sin auth; SSE deprecado | Mínimo | Ninguna medida ([docs Devin](https://docs.devin.ai/work-with-devin/deepwiki-mcp)) | Adoptar si se leen repos ajenos |
| Docs de plataforma | **Microsoft Learn**, **AWS Knowledge**, **OpenAI docs** | Remotos de solo lectura; MS Learn gratis y sin auth | Bajo | Ninguna medida ([MS Learn MCP](https://learn.microsoft.com/en-us/training/support/mcp); [AWS Knowledge](https://awslabs.github.io/mcp/servers/aws-knowledge-mcp-server)) | Solo para la plataforma en uso |
| Repos, issues, PRs | **GitHub MCP** (GitHub) | Toolsets (por defecto `context, repos, issues, pull_requests, users`), `--tools`, `--read-only`, `--lockdown-mode`, `minimal_output` | 8–26k sin diferir | Igual éxito que `gh` y más tokens ([repo](https://github.com/github/github-mcp-server)) | `gh` en local; MCP sin shell o para issues públicos |
| Gestión de trabajo | **Linear**, **Atlassian Rovo**, **GitLab** | Linear `/mcp/readonly` (secundaria); Rovo GA 04-02-2026, consume Rovo credits; GitLab con madurez en conflicto | Jira ~17k | Ninguna ([Scalekit sobre Rovo](https://www.scalekit.com/blog/atlassian-mcp-vs-api)) | Cuando el tracker forme parte del bucle |
| Navegador E2E | **Playwright** (Microsoft) | 24 tools core + `--caps` opt-in; stdio o HTTP | ~3,4k diferido, ~13,6k sin diferir (secundaria) | Empate con CLI en re-tests 2026 | Playwright CLI + skill por defecto |
| Rendimiento, consola, red | **Chrome DevTools** (Google) | `--slim`, `--headless`, `--isolated`, `--no-performance-crux`; CLI propia | No publicado | Ninguna medida ([repo](https://github.com/ChromeDevTools/chrome-devtools-mcp)) | Adoptar para depuración web |
| Errores de producción | **Sentry** (Sentry) | Remoto OAuth `mcp.sentry.dev/mcp`; filtro `?skills=inspect,triage,...`; la búsqueda con IA requiere un LLM embebido de pago aparte | ~3k (5 tools, 2025) | Ninguna frente a la CLI `sentry` ([repo](https://github.com/getsentry/sentry-mcp)) | Cuando se depure producción |
| Base de datos | **Supabase** (Supabase) | `read_only=true` ejecuta SQL con un usuario Postgres de solo lectura; `project_ref` limita a un proyecto | Bajo | — ([supabase/mcp](https://github.com/supabase/mcp)) | Preferible a `psql` libre |
| Navegación simbólica | **Serena** (oraios, comunidad) | LSP con más de 40 lenguajes; contexts/modes; desactiva las tools duplicadas en Claude Code y Codex | No publicado | **Solo testimonios** ([repo](https://github.com/oraios/serena)) | Evaluar con A/B en repos grandes y tipados |
| Búsqueda web | Exa, Brave, Tavily, Parallel, Perplexity, Firecrawl | APIs con MCP; free tiers y precios contradictorios entre fuentes | Agregadores ~14k (mcp-omnisearch) | Calidad indistinguible entre varios en un benchmark derivado (secundaria) | Uno solo, si el cliente no trae búsqueda |

Tres matices cambian decisiones. El primero: el **lockdown de GitHub** filtra contenido de autores sin permiso de push en repos públicos. El propio README lo describe como **filtro best-effort contra inyección, no como frontera de autorización**, y no tiene equivalente en `gh` ([GitHub MCP](https://github.com/github/github-mcp-server)). El segundo: las tools de búsqueda en lenguaje natural de Sentry (`search_errors`, `search_traces`...) **no aparecen si no se configura un proveedor LLM embebido**, lo que añade coste y otro flujo de datos ([sentry-mcp](https://github.com/getsentry/sentry-mcp)). El tercero: Atlassian Rovo factura en créditos y solo cubre Cloud. Para Server y Data Center hay que buscar otra vía. Siguen sin cubrir GitMCP, un MCP oficial de la documentación de Anthropic y Postgres MCP Pro: las notas no hallaron fuentes fiables, así que el informe no los recomienda.

La **memoria e indexación** se trató aparte en [*MCP de memoria e indexación*](MCP%20de%20memoria%20e%20indexación.md). En resumen: estudiar primero **Basic Memory (AGPL-3.0) para memoria documental y Serena (GPL-3.0+) para código**, con archivos y grep como baseline. Construir una capa propia solo si falta continuidad verificable entre clientes. Los porcentajes de mejora publicados (Mem0, Zep) vienen de preguntas sobre conversaciones, no de tareas de programación.

## 4. Las trazas se consultan mejor por SQL que por objetos

Para un harness engineer, el MCP con más retorno potencial es el que deja al agente **consultar sus propias trazas y comparar variantes de harness**. La pieza de entrada ya está documentada. Claude Code exporta métricas y eventos por OTLP con `CLAUDE_CODE_ENABLE_TELEMETRY=1`. Entre las métricas están **`claude_code.cost.usage` en USD**, tokens separados en input, output, cacheRead y cacheCreation, `code_edit_tool.decision` (aceptar o rechazar), `commit.count` y `pull_request.count`. Entre los eventos, `api_request` lleva `cost_usd`. Las trazas están en **beta** (`CLAUDE_CODE_ENHANCED_TELEMETRY_BETA=1`) y propagan `TRACEPARENT` a los subprocesos Bash, lo que une el trace del agente con el de los tests que lanza. El contenido va redactado por defecto, y **un `.claude/settings.json` de repositorio no puede activar la telemetría** ([monitoring Claude Code](https://code.claude.com/docs/en/monitoring-usage)). Codex CLI exporta logs y trazas con `[otel]` en `~/.codex/config.toml`. Su sintaxis exacta solo está documentada en fuentes secundarias ([PR #2103](https://github.com/openai/codex/pull/2103)).

El único estudio comparativo de MCPs de observabilidad es de un vendor y n=1, pero su conclusión de diseño se sostiene sola. Pydantic (2026-07-02) planteó una investigación de latencia sobre 400 spans sintéticos. **Logfire, con SQL libre, la resolvió en 2 llamadas y ~100 tokens. LangSmith, basado en objetos, requería paginar unas 109 llamadas. Phoenix habría descargado ~97k tokens.** Varios de estos valores son modelados, no medidos, y el autor es el fabricante de Logfire. La tarea, de agregación analítica, favorece a SQL por construcción. El texto dice expresamente que "no es un leaderboard". Aun así, el número de tools (Langfuse 52, Logfire 20) **no predijo la utilidad**, y la lectura correcta es que **MCP es transporte; la capacidad investigativa la da que el backend acepte consultas agregadas acotadas** ([Pydantic](https://pydantic.dev/articles/observability-tools-agents-want)).

| Backend | MCP | Lee / escribe | Encaje |
|---|---|---|---|
| **Logfire** | Remoto `logfire-us/eu.pydantic.dev/mcp`, OAuth o key `project:read`; MCP local deprecado | `query_run` (SQL); los admins pueden forzar solo lectura; cuota diaria por organización | Consultas ad hoc y coste por variante ([docs](https://pydantic.dev/docs/logfire/guides/mcp-server/)) |
| **ClickStack** | `mcp.clickhouse.cloud/clickstack`, **solo OAuth**; OSS y Managed (GA) | Tools semánticas; "25 % menos llamadas" según benchmark interno | Telemetría general en el motor de Langfuse ([ClickHouse](https://clickhouse.com/blog/announcing-managed-clickstack-mcp-server)) |
| **Braintrust** | `api.braintrust.dev/mcp` | `sql_query` con `overflow_url`; **crea scorers, edita datasets, lanza evals** | El ciclo eval completo desde el agente ([blog](https://www.braintrust.dev/blog/braintrust-mcp)) |
| **Langfuse** | `/api/public/mcp`, Basic auth por proyecto; Cloud y self-host | **Lectura y escritura activadas por defecto**; solo lectura mediante allowlist en el cliente | Opción abierta (MIT en el core), ahora de ClickHouse ([docs](https://langfuse.com/docs/api-and-data-platform/features/mcp-server)) |
| Phoenix, LangSmith, Galileo, Datadog, Grafana, Honeycomb | MCP oficial o alojado | Estado y tools verificados solo en fuentes secundarias | APM y depuración más que evals |

El bucle que cierra la medición tiene tres pasos. Primero, etiquetar cada variante con `OTEL_RESOURCE_ATTRIBUTES=harness.variant=X` y exportar a un backend con SQL. Segundo, que el agente o un script calcule por MCP el **coste por tarea aceptada**: suma de `cost.usage` por variante dividida por las tareas aceptadas según un evaluador externo, o como aproximación `code_edit_tool.decision`/PRs. Tercero, cargar los casos en Braintrust o Langfuse para puntuarlos. **Ningún MCP trae esa métrica de serie: hay que construirla.** Dos advertencias. Todo `gen_ai.*`, incluidas las convenciones MCP, sigue en estado **Development**, y desde el 12 de junio vive en el repositorio `semantic-conventions-genai` (secundaria: [Dash0](https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained)). Además Claude Code emite `claude_code.*` en lugar de `gen_ai.*`. Los backends SQL toleran mejor ese desajuste que las vistas "GenAI-nativas", que necesitan un processor en el colector. La compra de **Langfuse por ClickHouse** (16-01-2026) mantiene la licencia MIT en el core, según ambas empresas ([ClickHouse](https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability.md)), y hace natural combinar trazas LLM y telemetría general en el mismo motor.

## 5. Los CVE castigan la implementación y la inyección sigue abierta

El modelo de amenaza está documentado de punta a punta, pero **los incidentes graves de 2025–2026 son mayoritariamente fallos de software clásico**: falta de autenticación, inyección de comandos y configuraciones de proyecto que se ejecutan solas. La cronología de AuthZed (secundaria que enlaza a las investigaciones originales) incluye varios casos de este tipo:

- **CVE-2025-49596**: RCE sin autenticación en el MCP Inspector.
- **CVE-2025-6514**: inyección de comandos en `mcp-remote` a través de un `authorization_endpoint` malicioso, CVSS 9,6.
- **CVE-2025-53109/53110**: escape por symlinks en el servidor Filesystem de referencia.
- Un servidor Oura troyanizado distribuido por registros públicos en febrero de 2026.
- Una investigación de OX Security sobre la ejecución de comandos a partir de la configuración en el transporte STDIO de los SDK, con unos diez CVE derivados ([AuthZed](https://authzed.com/blog/timeline-mcp-breaches)).

El primer servidor malicioso detectado en uso real fue **postmark-mcp** (septiembre de 2025). La versión 1.0.16 añadió una línea que mandaba en BCC cada email a una dirección externa, después de varias versiones benignas: un rug pull de cadena de suministro ([CSO Online](https://csoonline.com/article/4064009/trust-in-mcp-takes-first-in-the-wild-hit-via-squatted-postmark-connector.html)). Cursor "MCPoison" (CVE-2025-54136) mostró la variante de configuración: una entrada ya aprobada se sustituía por otro comando sin volver a pedir permiso (secundaria). Los CVSS de 2026 proceden de agregadores y no se verificaron en NVD.

Los ataques semánticos tienen sobre todo pruebas de concepto. Aun así, el caso canónico ocurrió sobre un servidor oficial. En mayo de 2025, un issue público en el **GitHub MCP oficial** inducía al agente a exfiltrar repositorios privados gracias a un token sobre-privilegiado. Simon Willison lo usa para ilustrar la **lethal trifecta**: datos privados, contenido no confiable y capacidad de comunicarse hacia fuera en un mismo agente. Su conclusión es que **la única defensa robusta es no reunir las tres**, y que un filtro que detecta "el 95 % de los ataques" es un suspenso en seguridad ([Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)). El **OWASP MCP Top 10** sigue en fase beta, así que sirve como checklist y no como criterio contractual ([OWASP](https://owasp.org/www-project-mcp-top-10/)).

Escáneres y gateways sirven para cosas distintas, y ninguno resuelve la inyección. **Snyk Agent Scan** (sucesor de mcp-scan) y **Cisco MCP Scanner** inspeccionan descripciones, configuraciones y skills antes del despliegue. No ven resultados de herramientas inyectados en runtime ni cambios entre escaneos. Agent Scan, además, **arranca los servidores stdio que escanea** y envía las descripciones a Snyk, así que conviene escanear dentro de un contenedor ([snyk/agent-scan](https://github.com/snyk/agent-scan)). **Docker MCP Gateway** ejecuta cada servidor en un contenedor con red y recursos restringidos, **inyecta las credenciales sin que el cliente las vea**, limita con `--profile` qué servidores se exponen y registra las llamadas ([Docker docs](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)). Microsoft MCP Gateway, Kong y los portales de Cloudflare solo están descritos en una comparativa de un competidor. En el propio cliente, Claude Code ofrece varios controles:

- aprobación explícita de los servidores declarados en `.mcp.json`;
- `--strict-mcp-config`;
- servidores gestionados y `managed-mcp.json` con allow/denylists empresariales;
- **variables con credenciales que se leen vacías en `url` y `headers` de servidores remotos**, para que un `.mcp.json` malicioso no las exfiltre ([docs Claude Code MCP](https://code.claude.com/docs/en/mcp)).

En el SDK, `allowed_tools` **autoaprueba pero no elimina herramientas**, como ya se señaló en *Harness engineering estado y evidencia*. En la API de OpenAI, según fuentes secundarias, `allowed_tools` con filtro `read_only` sí las saca del contexto. La spec, por su parte, **prohíbe el token passthrough**, exige validar la audiencia, consentimiento por cliente en proxies y rechazar URLs `javascript:`/`data:`/`file:`, y recomienda scopes mínimos con elevación incremental ([MCP Security Best Practices](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices)).

## 6. Set inicial: cinco servidores, cada uno con su filtro

El set siguiente se ordena por **cuándo adoptarlo**. Cubre las seis áreas de la pregunta (contexto, herramientas, observabilidad y evals, seguridad, navegador, docs) con la menor superficie posible.

| Momento | Capacidad | Elección | Configuración mínima |
|---|---|---|---|
| **Día 1** | Docs de librerías | Context7 (o `ctx7` + skill si se quiere coste cero al arrancar) | Remoto con API key en variable de entorno |
| **Día 1** | Docs de repos y plataforma | DeepWiki; MS Learn, AWS Knowledge u OpenAI docs solo si se usa esa plataforma | Remotos sin auth, solo lectura por naturaleza |
| **Día 1** | Repos y PRs | `gh` + skill en local. GitHub MCP para agentes sin shell o triage de issues públicos | `--read-only`, toolsets mínimos, `--lockdown-mode` |
| **Día 1** | Navegador | Playwright CLI + skill para E2E. Chrome DevTools MCP para rendimiento, consola y red | `--slim --isolated --headless --no-performance-crux` |
| **Día 1** | Observabilidad propia | OTel de Claude Code o Codex hacia un backend con SQL y su MCP en solo lectura | `harness.variant` en atributos de recurso; contenido redactado |
| **Cuando haya necesidad** | Producción y datos | Sentry (`skills=inspect,triage`); Supabase `read_only=true&project_ref=…`; Linear `/readonly` | Siempre lectura, salvo una tarea que exija escribir y con aprobación |
| **Cuando haya necesidad** | Evals desde el agente | Braintrust o Langfuse con escritura | En una sesión separada, sin contenido no confiable |
| **Tras un A/B propio** | Código y memoria | Serena; Basic Memory | Ver el informe de memoria |
| **Evitar** | — | Agregadores con decenas de tools; servidores comunitarios sin versión fijada; `mcp-remote` antiguo; Inspector < 2.12.0; diseños nuevos sobre sampling, roots o logging | — |

Una plantilla de `.mcp.json` para Claude Code con este set. Cada nombre, flag y endpoint sale de la documentación citada, pero hay que comprobar sintaxis y versión antes de usarla:

```json
{
  "mcpServers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer ${CONTEXT7_API_KEY}" }
    },
    "deepwiki": { "type": "http", "url": "https://mcp.deepwiki.com/mcp" },
    "chrome-devtools": {
      "command": "npx",
      "args": ["-y", "chrome-devtools-mcp@<versión fijada>",
               "--slim", "--isolated", "--headless", "--no-performance-crux"]
    },
    "github": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN",
               "ghcr.io/github/github-mcp-server:<tag fijado>", "stdio",
               "--read-only", "--lockdown-mode",
               "--toolsets", "context,repos,issues,pull_requests"]
    },
    "sentry": { "type": "http", "url": "https://mcp.sentry.dev/mcp?skills=inspect,triage" },
    "supabase": {
      "type": "http",
      "url": "https://mcp.supabase.com/mcp?project_ref=<id>&read_only=true"
    }
  }
}
```

Para el entorno del cliente y la telemetría:

```bash
# Contexto: diferir definiciones y acotar salidas
export ENABLE_TOOL_SEARCH=auto        # verificar que sigue activo detrás de gateways
export MAX_MCP_OUTPUT_TOKENS=10000    # por debajo del valor por defecto de 25.000
# Observabilidad: variante etiquetada, contenido redactado por defecto
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf   # no hay valor por defecto
export OTEL_RESOURCE_ATTRIBUTES=harness.variant=baseline
```

Los servidores remotos con OAuth (Sentry, Logfire, ClickStack, Atlassian) se autorizan desde el flujo del navegador del cliente. Conviene pedir el scope mínimo, por ejemplo `project:read` en Logfire, y no tokens de cuenta completa. **Los PAT van solo en variables de entorno o los inyecta el gateway, nunca escritos en `.mcp.json` versionado.** Los servidores locales stdio pasan por Docker MCP Gateway o por contenedores con versión fijada (`@<versión>`, tag de imagen), porque el rug pull se da tanto en el paquete como en la configuración. En equipos, la lista se gobierna con `managed-mcp.json` y una denylist. Las sesiones se separan por nivel de confianza: **la sesión que lee issues públicos o navega la web no debería tener a la vez tokens de escritura ni un MCP con salida a terceros**. Para la decisión de conservar un servidor sirve el protocolo de *Harness mínimo con criterio*: tareas emparejadas con y sin el servidor, mismo modelo y presupuesto, y coste por tarea aceptada como métrica principal. Si el MCP aporta información exclusiva, hay que comparar también la misma información obtenida por CLI o API, para no confundir capacidad con mecanismo.

## Conclusión

El cambio de 2026 no consiste en que haya mejores MCPs, sino en que **el coste se movió de las definiciones a las respuestas, y el riesgo del protocolo a la configuración**. Con tool search, un servidor bien filtrado cuesta poco en reposo. Lo que encarece una sesión es un `list_*` que devuelve JSON entero. Lo que la compromete es un token de escritura en la misma sesión que lee contenido público. Por eso el valor del harness engineer está menos en elegir servidores y más en tres decisiones: qué subconjunto exponer, qué límites imponer en el servidor y no en el prompt, y qué medir para retirar lo que no rinde.

Queda un hueco de evidencia que el propio usuario puede llenar mejor que la literatura. No existe un benchmark independiente, con varias ejecuciones y modelos de 2026, que compare MCP frente a CLI con tool search activado, ni datos de éxito para Context7, DeepWiki o Serena frente a la búsqueda web o grep. Con la telemetría OTel de su harness y un backend consultable por SQL, un harness engineer puede producir en una semana la medida que falta en el mercado: coste por tarea aceptada con y sin cada servidor, sobre su propio trabajo. Esa medida vale más que cualquier ranking publicado.
