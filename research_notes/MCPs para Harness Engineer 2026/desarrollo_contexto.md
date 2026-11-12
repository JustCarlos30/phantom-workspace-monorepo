# MCPs de desarrollo, contexto y web para un Harness Engineer (corte: 4-nov-2026)

Leyenda de evidencia: **[V]** = verificado en fuente primaria (repo/doc oficial leído); **[VC]** = afirmación del vendor (marketing/README, no medida independiente); **[S]** = fuente secundaria (blog/SEO roundup), no confirmada; **[STALE]** = dato con fecha anterior a 2026 o versión antigua, puede haber cambiado.

Nota de método: la mayoría de READMEs leídos (nov-2026) no muestran versión/fecha de release (solo "© 2026" y nº de commits), así que "activo en 2026" se infiere de commits/estrellas, no de un changelog fechado.

## 1. ¿Cuáles son vendor-maintained y siguen mantenidos a finales de 2026? (inventario por categoría)

### Takeaway
Casi todas las piezas importantes del stack son ya oficiales del vendor y remotas (HTTP + OAuth): GitHub, Sentry, Linear, Atlassian, Supabase, Microsoft Learn, AWS Knowledge, OpenAI docs, DeepWiki (Cognition), Context7 (Upstash), Playwright (Microsoft) y Chrome DevTools (Google). La excepción relevante es Serena, que es de la comunidad (oraios), aunque está muy activa. Todos los grandes ofrecen alguna forma de filtrado (toolsets, skills, `--caps`, `--slim`, `read_only`).

### Cited Findings

**(a) Documentación / contexto actualizado**
- **Context7 (Upstash, oficial del vendor)** [V]: expone **2 herramientas MCP**, `resolve-library-id` y `query-docs`. El endpoint remoto es `https://mcp.context7.com/mcp` (Bearer API key), con un paquete npm `@upstash/context7-mcp` para uso local. Hay una **CLI alternativa `ctx7`** (`ctx7 library`, `ctx7 docs`), y `npx ctx7 setup` instala OAuth, la key y un *skill*. La API key gratuita da "higher rate limits", pero el README no publica cuotas ni precios. El backend (parsing y crawling) es privado. El repo tiene 64.2k estrellas y 1,145 commits. Que reduzca las APIs alucinadas es [VC], sin cifras. — [upstash/context7](https://github.com/upstash/context7)
- **Microsoft Learn MCP (Microsoft, oficial)**: remoto en `https://learn.microsoft.com/api/mcp`, **gratis y sin autenticación**. Herramientas: buscar docs, hacer fetch del artículo completo y buscar ejemplos de código. [S, consistente con la doc oficial listada] — [Microsoft Learn MCP overview](https://learn.microsoft.com/en-us/training/support/mcp); [microsoftdocs/mcp](https://github.com/microsoftdocs/mcp)
- **AWS Knowledge MCP (awslabs, oficial)**: remoto en `https://knowledge-mcp.global.api.aws`, en GA. Es distinto del "AWS MCP Server", que usa credenciales IAM y ejecuta llamadas a la API. No he confirmado el precio. [S] — [AWS Knowledge MCP Server](https://awslabs.github.io/mcp/servers/aws-knowledge-mcp-server)
- **OpenAI docs MCP (oficial)**: remoto en `https://developers.openai.com/mcp`, de solo lectura para la doc de developers. Coste no confirmado. [S] — [Context7 guide (listado comparativo)](https://context7.com/guides/documentation-mcp-server)
- **DeepWiki MCP (Cognition/Devin, oficial)**: **gratis, remoto y sin auth**, solo para repos públicos. Usa Streamable HTTP en `https://mcp.deepwiki.com/mcp`; SSE (`/sse`) está deprecado. Tiene **3 tools**: `read_wiki_structure`, `read_wiki_contents` y `ask_question` (respuesta generada por IA). Patrón recomendado: llamar primero a structure y después hacer la pregunta. [V vía doc Devin] — [Devin docs: DeepWiki MCP](https://docs.devin.ai/work-with-devin/deepwiki-mcp)
- **GitMCP**: no encontré información verificada (ver Gaps).
- **Anthropic docs MCP**: no lo verifiqué en esta ronda (ver Gaps).

**(b) Repos y plataformas de trabajo**
- **GitHub MCP Server (GitHub, oficial)** [V]:
  - **Remoto** en `https://api.githubcopilot.com/mcp/`, con una variante insiders en `/mcp/insiders` y un endpoint para GHE con residencia de datos. Autentica con OAuth o con PAT Bearer.
  - **Local por stdio** con Docker `ghcr.io/github/github-mcp-server` o binario. Hace OAuth en el navegador en el primer uso; también acepta PAT.
  - **Toolsets** disponibles: context, actions, code_quality, code_security, copilot, dependabot, discussions, gists, git, governance, issues, labels, notifications, orgs, projects, pull_requests, repos, secret_protection, security_advisories, stargazers, users, y más. Por defecto se cargan solo `context, repos, issues, pull_requests, users`. `all` activa todos. `--tools` permite elegir herramientas sueltas.
  - **`--read-only`** (o `GITHUB_READ_ONLY=1`) omite las herramientas de escritura aunque se pidan explícitamente.
  - **`--lockdown-mode`** filtra contenido de repos públicos cuyos autores no tienen push. Es un filtro *best-effort* contra prompt injection y **no una frontera de autorización**. En HTTP se activa con la cabecera `X-MCP-Lockdown`, que no puede desactivarlo si el operador ya lo activó.
  - Muchas herramientas tienen parámetros para recortar la salida (`fields`, `minimal_output` true por defecto en `search_repositories`, `detail` en `get_commit`).
  - El README dice que filtrar toolsets "can help the LLM with tool choice and reduce the context size".
  - Hay referencia a una tag v2.0.0. El README no da un total de herramientas.
  - Fuente: [github/github-mcp-server](https://github.com/github/github-mcp-server)
- **GitLab MCP (GitLab, oficial, integrado en la instancia)**: endpoint `<instancia>/api/v4/mcp`. **Las fuentes se contradicen sobre su madurez**: una dice GA en GitLab 19.5 para Free, Premium y Ultimate; otras siguen hablando de beta que hay que habilitar por grupo o instancia. [S, conflicto sin resolver] — [composio best MCP servers](https://composio.dev/content/best-mcp-servers); [mcp.so best MCP servers](https://mcp.so/blog/best-mcp-servers)
- **Linear MCP (Linear, oficial)**: remoto en `https://mcp.linear.app/mcp`. Según una fuente existe además `https://mcp.linear.app/mcp/readonly`, que solo expone lecturas. Cubre issues, proyectos y comentarios. [S] — [openhelm best remote MCP servers](https://www.openhelm.ai/blog/best-remote-mcp-servers-2026)
- **Atlassian Rovo MCP (Atlassian, oficial)** [S]:
  - Remoto en `https://mcp.atlassian.com/v2/mcp`, **en GA desde el 4-feb-2026**.
  - Cubre Jira, Confluence, Bitbucket Cloud y otros productos.
  - Autentica con OAuth 2.1 o API token, y **consume Rovo credits**.
  - El endpoint legacy `/v1/sse` dejó de estar soportado tras el 30-jun-2026.
  - Solo sirve para Cloud; Server y Data Center necesitan otra vía.
  - Fuentes: [Scalekit: Atlassian Rovo MCP vs API](https://www.scalekit.com/blog/atlassian-mcp-vs-api); [eSEOspace Atlassian MCP](https://eseospace.com/blog/atlassian-mcp-server/)

**(c) Runtime y depuración**
- **Sentry MCP (Sentry, oficial)** [V]:
  - **Remoto** en `https://mcp.sentry.dev/mcp` con OAuth.
  - **stdio** con `npx @sentry/mcp-server@latest`, que el README describe como "work in progress". Es la vía para Sentry self-hosted (`SENTRY_HOST` o `SENTRY_URL`).
  - **Filtrado por "skills"** (`inspect`, `triage`, `seer`, `project-management`) mediante `--skills`/`--disable-skills`, `MCP_SKILLS`, o `?skills=` en la URL remota.
  - Las herramientas de búsqueda con IA (`search_errors`, `search_traces`, `search_logs`, `search_issues`) **requieren un proveedor de LLM embebido** (OpenAI, Azure, Anthropic u OpenRouter vía `EMBEDDED_AGENT_PROVIDER`). Sin él no están disponibles.
  - Comparte el login con la CLI `sentry`. El repo tiene 2,419 commits.
  - Fuente: [getsentry/sentry-mcp](https://github.com/getsentry/sentry-mcp)
- **Chrome DevTools MCP (Google, org ChromeDevTools, oficial)** [V]:
  - Se lanza con `npx`, local.
  - **`--slim`** expone un conjunto reducido de herramientas para tareas básicas de navegación. También tiene `--headless` e `--isolated`.
  - Incluye **una CLI propia `chrome-devtools`** (`npm i -g chrome-devtools-mcp`) y un *skill* `chrome-devtools-cli`.
  - Graba trazas de rendimiento con insights (skill `debug-optimize-lcp`). Puede enviar URLs a la API CrUX de Google; se desactiva con `--no-performance-crux`.
  - El README no da el número de herramientas. Licencia Apache-2.0, 1,556 commits.
  - Fuente: [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- **Playwright MCP (Microsoft, oficial)** [V]:
  - Documenta unas 72 herramientas según mi conteo de la sección Tools; 24 son "core". El resto son grupos opt-in vía `--caps` (vision, pdf, devtools y, según los encabezados, config, network, storage, testing). La documentación de caps es inconsistente.
  - Transporte: stdio por defecto, HTTP con `--port` (`/mcp`) o Docker.
  - **El propio README recomienda a los coding agents usar Playwright CLI + SKILLS** por eficiencia de tokens, y reservar el MCP para "specialized agentic loops" que necesiten estado persistente e introspección.
  - 39.2k estrellas, 611 commits.
  - Fuente: [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp)
- **BD en solo lectura, Supabase MCP (Supabase, oficial)**: remoto en `https://mcp.supabase.com/mcp?project_ref=<id>&read_only=true`.
  - `read_only=true` es el valor por defecto recomendado: ejecuta `execute_sql` con un usuario Postgres de solo lectura y deshabilita las herramientas mutantes (apply_migration, create_project, create_branch...).
  - `project_ref` limita a un solo proyecto; sin él, el servidor accede a todos los proyectos de la cuenta.
  - [S, apunta al README oficial] — [supabase/mcp](https://github.com/supabase/mcp); [DEV: Supabase MCP read-only](https://dev.to/juholee/supabase-mcp-for-claude-code-a-read-only-one-project-setup-in-2-minutes-3ha)
- **Postgres MCP Pro u otros MCP genéricos de Postgres**: no obtuve resultados verificables (ver Gaps).

**(d) Web research (breve; datos de precios de terceros, oct-2026, a menudo de competidores)**
- Cuotas gratuitas reportadas, con cifras que se contradicen entre fuentes:
  - Exa: $10/mes de crédito, o 1,000 créditos/mes según otra fuente de Parallel.
  - Brave: $5/mes de crédito; otra fuente dice que retiró el free tier perpetuo.
  - Firecrawl: 1,000 créditos/mes.
  - Tavily: 1,000 créditos/mes ("Researcher", sin tarjeta).
  - Parallel: hasta $80 al registrarse + $5/mes.
  - Perplexity: sin free tier en su página de precios.
  - [S; autor competidor] — [Parallel: Tavily alternatives](https://parallel.ai/articles/tavily-alternatives); [Parallel: Exa alternatives](https://parallel.ai/articles/exa-alternatives); [beri.net cost comparison](https://www.beri.net/article/tavily-vs-exa-vs-brave-vs-perplexity-search-api-agent-cost-2026)
- Precio de lista por 1,000 consultas: Brave y Perplexity ~$5, Exa ~$7 (sin contenido), Tavily ~$8 PAYG, Parallel Turbo ~$1 (jul-2026). [S] — [beri.net](https://www.beri.net/article/tavily-vs-exa-vs-brave-vs-perplexity-search-api-agent-cost-2026); [Parallel: best free web search API](https://parallel.ai/articles/best-free-web-search-api)
- Brave, Exa y Perplexity usan índice propio; Tavily depende en parte de otros. En un benchmark derivado de AIMultiple, Brave, Firecrawl, Exa y Parallel salen estadísticamente indistinguibles. El MCP hospedado de Perplexity requiere OAuth o API key. [S] — [beri.net](https://www.beri.net/article/tavily-vs-exa-vs-brave-vs-perplexity-search-api-agent-cost-2026); [Eden AI](https://www.edenai.co/post/best-web-search-apis-for-ai-agents)
- mcp-omnisearch (agregador comunitario): 20 tools, ~14.1k tokens de definiciones, reportado por Scott Spence. [S] — [jdhodges](https://www.jdhodges.com/blog/claude-code-mcp-server-token-costs/)

**(e) Code intelligence**
- **Serena (oraios, comunidad, open source)** [V]:
  - Herramientas a nivel de símbolo (recuperación, edición simbólica, refactor) sobre **LSP, con más de 40 lenguajes**. Hay un backend alternativo de pago, el plugin de JetBrains (prueba gratis; añade renombres y movimientos entre archivos, jerarquía de tipos y debugger; no soporta Rider ni CLion).
  - Transporte: stdio por comando o servidor HTTP.
  - Se configura por contextos y "modes" componibles. Las herramientas básicas (lectura de archivos, etc.) suelen venir **deshabilitadas por defecto dentro de Claude Code o Codex**, para no duplicar las nativas.
  - **Serena v2** introduce una interfaz de agente basada en REPL.
  - Licencias: GPL-3.0+ para la aplicación y MIT para SolidLSP. 3,620 commits.
  - **Evidencia de mejora: solo cualitativa** (testimonios de agentes en ~20 tareas). El README no da cifras.
  - Fuente: [oraios/serena](https://github.com/oraios/serena)

### Inferences
- El patrón dominante en 2026 es "vendor oficial + remoto + OAuth + filtrado". Lo que el harness engineer controla es sobre todo **qué subconjunto exponer** (toolsets, read-only, `project_ref`, skills de Sentry, `--slim`), más que la elección del servidor.
- Los MCP de docs gratuitos y sin auth (Microsoft Learn, DeepWiki, y probablemente AWS Knowledge y OpenAI docs) son una forma barata de cubrir el hueco de "conocimiento posterior al corte de entrenamiento", donde WebFetch genérico rinde peor (HTML ruidoso, sin búsqueda). Context7 cubre librerías de terceros; los MCP de vendor cubren su propia plataforma.
- Varios vendors (Context7 `ctx7`, Chrome DevTools `chrome-devtools`, Playwright CLI) publican **CLI + skill junto al MCP**. Es una señal de que ellos mismos reconocen el debate CLI vs MCP para coding agents.

### Gaps
- **GitMCP**: no encontré fuente fiable sobre su estado en 2026 (mantenimiento, herramientas, endpoint).
- **Anthropic docs MCP**: no verifiqué si existe un MCP oficial de la doc de Anthropic/Claude, ni su endpoint.
- **Postgres MCP Pro** y el servidor Postgres de referencia en modelcontextprotocol/servers (archivado según el conocimiento previo, pero no verificado aquí): sin datos.
- **Jira/Linear**: número de herramientas y tokens no verificados en fuente primaria.
- **Precios** de AWS Knowledge y OpenAI docs MCP: no confirmados.
- **Fechas de última release**: ningún README leído mostraba versión ni fecha.
- **Registro oficial MCP** (registry.modelcontextprotocol.io): no consultado.

## 2. ¿Hay mediciones (no marketing) de que mejoren éxito, coste o turnos frente a la CLI?

### Takeaway
Las mediciones independientes son escasas, de n pequeño y contradictorias. Sí hay acuerdo en que **sin carga diferida de herramientas** el MCP de GitHub cuesta muchos más tokens que `gh`, pero **el éxito de tarea es igual** en la fuente primaria. En Playwright, la ventaja de 4x de la CLI se ha desvanecido en re-tests de 2026, gracias al tool search y a los resource links. **No encontré ninguna medición independiente de que un MCP mejore la tasa de éxito frente a la CLI.**

### Cited Findings
- **Scalekit mcp-vs-cli-benchmark (fuente primaria)** [V]:
  - Diseño: Claude Sonnet 4, 5 tareas de GitHub, **una sola ejecución** aunque la metodología pide 30 por tarea, con Wilcoxon y Bonferroni pre-registrados.
  - Resultados por tarea, tokens CLI frente a MCP:

    | Tarea | Tokens CLI | Tokens MCP | Llamadas CLI | Llamadas MCP | Tiempo CLI | Tiempo MCP |
    |---|---|---|---|---|---|---|
    | repo info | 1,365 | 27,313 | | | | |
    | PR details | 1,648 | 19,085 | | | | |
    | repo metadata | 13,524 | 17,347 | 8 | 2 | 50.8 s | 7.7 s |
    | resumen de PRs por contribuidor | 4,998 | 400,013 | | | | |
    | release + dependencias | 8,750 | 134,736 | | | | |

  - **Éxito: 100% en ambas modalidades en las 5 tareas.**
  - El repo atribuye el sobrecoste principalmente a "tool schema overhead included in every request".
  - **La CLI necesitó más llamadas en tareas complejas por ensayo y error con `gh`.** El MCP fue más rápido en datos estructurados.
  - No reporta coste en dólares.
  - Fuente: [scalekit-inc/mcp-vs-cli-benchmark](https://github.com/scalekit-inc/mcp-vs-cli-benchmark)
- **Versión divulgada del mismo estudio** [S, contradice al repo]: "75 runs, CLI 100% fiable frente a MCP 72%". Los 7 de 25 fallos del MCP serían timeouts TCP contra el servidor Copilot MCP de GitHub, lo que apunta a la fiabilidad del endpoint remoto y no del protocolo. El repo primario reporta 100% de éxito en ambos, así que **la cifra del 72% no está verificada**. — [MindStudio](https://www.mindstudio.ai/blog/mcp-servers-35x-more-tokens-cli-tools-reliability-benchmark); [DEV: AWS benchmark critique](https://dev.to/webramos/mcp-vs-cli-for-ai-agents-a-real-aws-benchmark-and-why-the-popular-narrative-asks-the-wrong-4h8)
- **Reinhard (feb-2026)** [S]: ~55,000 tokens para el MCP de GitHub con 93 definiciones cargadas, frente a ~200 de una llamada `gh`. — [jannikreinhard.com](https://jannikreinhard.com/why-cli-tools-are-beating-mcp-for-ai-agents/)
- **Crítica con benchmark propio sobre AWS** [S]:
  - El relato de que "el MCP pierde" se apoya casi solo en Scalekit.
  - En sus pruebas, un wrapper CLI bien hecho ganó al MCP de AWS en tokens de entrada (−43% a −60%) **con igual éxito**, pero costó trabajo real escribirlo.
  - Fuente: [DEV Community](https://dev.to/webramos/mcp-vs-cli-for-ai-agents-a-real-aws-benchmark-and-why-the-popular-narrative-asks-the-wrong-4h8)
- **Playwright** [S]:
  - La cifra de Microsoft es ~114k tokens por tarea con MCP frente a ~27k con CLI (4x), repetida por varios blogs.
  - **Checkly (Stefan Judis, 30-jul-2026)** repitió una tarea de tienda demo 3 veces en Claude Code. Las sesiones MCP terminaron en ~48–50k tokens y las de CLI+skill en ~45–48k: **diferencia pequeña**.
  - Explicación de Checkly: (1) carga diferida de herramientas en el harness; (2) un cambio de la spec MCP (resource links) permite que Playwright MCP escriba los snapshots a disco y devuelva una URL en lugar de incrustarlos; (3) `playwright-cli` llama por debajo a las mismas herramientas del MCP (`click` llama a `browser_click`).
  - Otra comparación en DEV con Claude Code: diferencia de ~1%.
  - Los autores señalan sus propias limitaciones: n=1 tarea, 3 ejecuciones.
  - Fuentes: [Checkly](https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/); [DEV: Playwright CLI vs MCP](https://dev.to/aswani25/playwright-cli-vs-playwright-mcp-which-should-you-use-with-claude-code-1olh); [bug0](https://bug0.com/blog/playwright-cli-vs-playwright-mcp-ai-browser-testing-2026)
- **Precisión en la selección de herramientas (Anthropic, primera parte, 24-nov-2025) [VC] [STALE]**:
  - Con Tool Search, la precisión en evals MCP pasó de 49% a 74% (Opus 4) y de 79.5% a 88.1% (Opus 4.5).
  - Programmatic Tool Calling bajó los tokens medios en tareas de research complejas de 43,588 a 27,297 (−37%).
  - Fuente: [Anthropic: advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- **"Code execution with MCP" (Anthropic, nov-2025) [VC] [STALE]**: un ejemplo baja de 150,000 a 2,000 tokens (−98.7%) cargando solo las definiciones necesarias desde código. Cloudflare "Code Mode" (feb-2026) afirma −99.9% de tokens de entrada [S, no verificado en primaria]. — [Anthropic engineering](https://www.anthropic.com/engineering/code-execution-with-mcp); [mcp.directory](https://mcp.directory/blog/mcp-context-bloat-fix-2026-tool-search-code-mode-progressive-disclosure)

### Inferences
- La evidencia apoya **"la CLI es más barata en tokens cuando el harness carga todas las definiciones por adelantado"**. **No** apoya que la CLI sea más fiable ni que el MCP mejore el éxito: el único dato primario da 100% frente a 100%.
- En harnesses con tool search o carga diferida (Claude Code en 2026), el argumento de los tokens pierde gran parte de su fuerza, porque las definiciones dejan de ser un coste fijo. El coste dominante pasa a ser **el tamaño de las respuestas** (p. ej. los 400k tokens del resumen de PRs en Scalekit, por volcar JSON grande). Ahí importan `fields`, `minimal_output` y los resource links.
- La evidencia más fiable sobre selección de herramientas es la de Anthropic, que es parte interesada y de finales de 2025.

### Gaps
- No hay un benchmark independiente y multi-run (n≥30) de GitHub MCP frente a `gh` con tool search activado, ni con modelos de 2026.
- No hay medición independiente para Context7, DeepWiki ni las docs de vendor frente a WebFetch/WebSearch en éxito de tarea; solo afirmaciones del vendor.
- No hay datos cuantitativos sobre Serena frente a grep/LSP nativos (el propio README solo trae testimonios).
- No hay datos sobre Sentry MCP frente a la CLI `sentry`/API.

## 3. ¿Cuánto cuestan en contexto sus definiciones y ofrecen filtrado?

### Takeaway
Las cifras van de ~600 tokens a ~26k por servidor según la configuración. GitHub y Jira son los más caros; Context7 y DeepWiki son mínimos (2–3 herramientas). Claude Code difiere las definiciones automáticamente cuando superan ~10% del contexto, lo que reduce el coste de arranque a nombres y descripciones. Casi todos los servidores importantes ofrecen filtrado.

### Cited Findings
- Estimaciones de Anthropic (nov-2025) [VC] [STALE]: **GitHub 35 tools ≈ 26K tokens**; Slack 11 ≈ 21K; **Sentry 5 ≈ 3K**; Grafana 5 ≈ 3K; Splunk 2 ≈ 2K; los cinco juntos 58 tools ≈ 55K. — [Anthropic: advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- Mediciones de practicantes con `/context` en Claude Code (22-mar-2026) [S]:
  - Playwright: 22 tools ≈ 3,442 tokens con carga diferida, frente a ~13,600 sin ella (otra fuente y otro setup, así que no es una comparación controlada).
  - **GitHub MCP ≈ 8–12k.**
  - **Jira ≈ 17k.**
  - SQLite completo 19 tools ≈ 13.4k, frente a 385 con 6 tools.
  - mcp-omnisearch ≈ 14.1k.
  - Fuente: [jdhodges](https://www.jdhodges.com/blog/claude-code-mcp-server-token-costs/)
- Línea base de 2025 según Checkly [S] [STALE]: Playwright MCP 48 schemas ≈ 5.9k tokens; GitHub MCP ≈ 17.8k; una descripción de skill ≈ 30–50 tokens. — [Checkly](https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/)
- Comportamiento de Claude Code (doc oficial vía búsqueda) [S/V parcial]:
  - El tool search difiere las definiciones MCP y carga solo nombres e instrucciones del servidor.
  - Se activa por defecto cuando las definiciones superan ~10% del contexto. Ajustes: `ENABLE_TOOL_SEARCH=auto:N` cambia el umbral y `false` carga todo de entrada.
  - Las descripciones diferidas se truncan a 16,384 caracteres.
  - **Con gateways o `ANTHROPIC_BASE_URL` de terceros puede quedar desactivado**; las fuentes no coinciden en el detalle.
  - Fuentes: [Claude Code docs: MCP](https://code.claude.com/docs/en/mcp); [jdhodges](https://www.jdhodges.com/blog/claude-code-mcp-server-token-costs/)
- Bug histórico [STALE]: en Claude Code 2.1.7 un usuario vio las herramientas MCP precargadas (28.1k tokens, 14.1%) pese al umbral. — [anthropics/claude-code#18298](https://github.com/anthropics/claude-code/issues/18298)
- Una medición agregada [S]: 12 servidores populares ≈ 5.8k tokens con tool search frente a ≈ 63k sin él. — [resumen de búsqueda; fuentes: atcyrus](https://www.atcyrus.com/stories/mcp-tool-search-claude-code-context-pollution-guide), [itechify (28-oct-2026)](https://itechify.com/2026/10/28/claude-code-tokens-at-startup-fix/)
- Filtrado disponible por servidor [V salvo que se indique]:

  | Servidor | Mecanismo de filtrado |
  |---|---|
  | GitHub | toolsets (default de 5), `--tools`, `--read-only`, `--lockdown-mode`, parámetros de recorte de salida |
  | Sentry | skills vía flags, variables de entorno o query string en la URL remota |
  | Playwright | `--caps` opt-in |
  | Chrome DevTools | `--slim` |
  | Supabase | `read_only` y `project_ref` [S] |
  | Linear | endpoint `/readonly` [S] |
  | Serena | contexts y modes |
  | Context7 | 2 tools, no lo necesita |
  | DeepWiki | 3 tools, no lo necesita |

  Fuentes: [GitHub MCP](https://github.com/github/github-mcp-server); [Sentry MCP](https://github.com/getsentry/sentry-mcp); [Playwright MCP](https://github.com/microsoft/playwright-mcp); [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)

### Inferences
- Para un harness con tool search, el presupuesto relevante ya no es la suma de definiciones, sino (1) los nombres y descripciones de servidor siempre presentes y (2) las respuestas. Para harnesses sin tool search (gateways, SDK propio, otros clientes) siguen valiendo los ~8–26k de GitHub, y ahí filtrar toolsets es obligatorio.
- Las cifras varían mucho entre fuentes (GitHub: 8k, 17.8k, 26k, 55k) porque dependen de los toolsets activos y de la versión. **Hay que medir siempre en el propio setup con `/context`.**

### Gaps
- No hay cifra verificada del número total de herramientas del GitHub MCP actual con los toolsets por defecto en nov-2026.
- No hay coste en tokens de Chrome DevTools (completo frente a `--slim`), Serena, Linear, Atlassian Rovo, GitLab ni los MCP de docs.

## 4. ¿Cuándo es mejor una CLI o un skill que un MCP para la misma capacidad?

### Takeaway
La CLI/skill gana cuando el agente tiene shell y sistema de archivos, la CLI es conocida por el modelo (`gh`, `git`, `psql`, `aws`) y la tarea es una consulta simple o componible con pipes. El MCP gana cuando no hay shell (Desktop, web, agentes remotos), cuando se necesita auth OAuth gestionada o de multi-tenant, cuando hace falta estado persistente o introspección rica (navegador, DevTools), cuando el servicio no tiene CLI (DeepWiki, docs de vendor, Linear), o cuando se quiere imponer read-only/lockdown en el servidor y no por convención.

### Cited Findings
- El README de Playwright MCP recomienda Playwright CLI + SKILLS para coding agents por eficiencia de tokens, y el MCP para bucles agénticos especializados con estado persistente e introspección. [VC/V] — [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp)
- Checkly: elegir por funcionalidad y preferencia, no por tokens. El autor usa MCP en Claude Desktop (sin shell) y CLI en Claude Code. Varias fuentes recomiendan decidir según si el agente tiene acceso al sistema de archivos. Con CLI el estado vive en disco; con MCP vive en el contexto (antes de los resource links). — [Checkly](https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/); [bug0](https://bug0.com/blog/playwright-cli-vs-playwright-mcp-ai-browser-testing-2026)
- Scalekit: la CLI gana en consultas simples (1 llamada, 3–5 s). El MCP gana en datos estructurados complejos: en metadata, 2 llamadas y 7.7 s frente a 8 llamadas y 50.8 s de la CLI por ensayo y error. — [Scalekit repo](https://github.com/scalekit-inc/mcp-vs-cli-benchmark)
- Un wrapper CLI bien diseñado puede ahorrar −43% a −60% de tokens frente al MCP de AWS con igual éxito, pero exige trabajo de ingeniería y mantenimiento. — [DEV](https://dev.to/webramos/mcp-vs-cli-for-ai-agents-a-real-aws-benchmark-and-why-the-popular-narrative-asks-the-wrong-4h8)
- El lockdown mode de GitHub (filtro best-effort anti-inyección en repos públicos) solo existe en el MCP. `gh` no lo tiene. — [GitHub MCP](https://github.com/github/github-mcp-server)
- Los vendors publican tanto CLI como skill: `ctx7` con `npx ctx7 setup`, y `chrome-devtools` con el skill `chrome-devtools-cli`. — [Context7](https://github.com/upstash/context7); [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)

### Inferences (matriz práctica para el harness engineer)
- **GitHub**: en Claude Code o Codex local con `gh` autenticado, usar `gh` + skill para lecturas y PRs simples. Usar GitHub MCP remoto (`--read-only`, toolsets mínimos, lockdown en repos públicos) para agentes sin shell, en cloud, o para triage de issues públicos donde la inyección de prompts es un riesgo.
- **Navegador**: Playwright CLI + skill para verificación E2E en coding agents. Chrome DevTools MCP o CLI cuando hacen falta trazas de rendimiento, consola o red. Las dos opciones ya tienen CLI.
- **Docs**: los MCP de Context7, DeepWiki y las docs de vendor llenan un hueco real frente a WebFetch, porque WebFetch no busca y trae HTML ruidoso. Su coste en contexto es mínimo (2–3 tools). Si se quiere coste cero en el arranque, la CLI `ctx7` con skill es una alternativa.
- **Sentry**: el MCP remoto aporta OAuth y búsqueda en lenguaje natural, pero esta requiere un LLM embebido con coste aparte. Para triage determinista, la CLI `sentry` o la API pueden bastar.
- **BD**: preferir un MCP con read-only aplicado en el servidor (usuario Postgres de solo lectura, como en Supabase) frente a darle `psql` libre al agente. Es una frontera más dura que una instrucción en el prompt.
- **Code intelligence**: Serena aporta navegación simbólica y refactor que grep no da, sobre todo en repos grandes o tipados. No hay evidencia cuantitativa, así que conviene una prueba A/B local.

### Gaps
- No encontré guías primarias de Anthropic, OpenAI, Vercel ni Cloudflare de 2026 con criterios explícitos de CLI frente a MCP, más allá de los posts de nov-2025 sobre tool search y code execution. No leí directamente el post de Cloudflare Code Mode.
- No hay estudio sobre la superficie de seguridad comparada (CLI con bash frente a MCP con permisos acotados) con datos.
