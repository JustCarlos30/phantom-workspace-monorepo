# MCP para un harness engineer: estado del protocolo y tooling para construir, probar y distribuir servidores (corte: 4 nov 2026)

Convención: **[V]** = verificado en fuente primaria (spec oficial, blog oficial, paper arXiv, blog de ingeniería del vendor sobre su propio producto). **[VC]** = afirmación de vendor / benchmark patrocinado / blog secundario, sin verificar de forma independiente. **[NR]** = conocimiento previo que no he podido re-verificar en esta sesión. Todas las fechas son de publicación de la fuente o del evento.

## 1. ¿Qué cambió en la spec MCP en los últimos 12 meses que importe para el diseño de un harness?

### Takeaway
Hubo dos revisiones: **2025-11-25** (tasks experimentales, elicitation en modo URL, sampling con herramientas, CIMD para OAuth, iconos, guía de nombres de tools) y **2026-07-28** (versión final publicada el 28 jul 2026), que es la ruptura grande. El núcleo pasa a ser **stateless**: sin handshake `initialize`, sin `Mcp-Session-Id`, con `server/discover`, el patrón Multi Round-Trip Requests (MRTR) en lugar de las peticiones iniciadas por el servidor, y Tasks y MCP Apps convertidos en **extensiones**. Además se **deprecan Roots, Sampling, Logging y Dynamic Client Registration**, con una ventana mínima de 12 meses. Para un harness, el impacto principal es que el cliente ya no mantiene sesión, que el estado viaja en handles explícitos y que la entrada del usuario a mitad de una llamada se resuelve reintentando la petición.

### Cited Findings
**Gobernanza**
- [V] 9 dic 2025: Anthropic dona MCP a la **Agentic AI Foundation (AAIF)**, un fondo dirigido bajo la Linux Foundation. Los cofundadores son Anthropic, Block y OpenAI, y los proyectos fundacionales son MCP, goose (Block) y AGENTS.md (OpenAI). — [Blog MCP](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/); [Anthropic](https://anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation); [SD Times](https://sdtimes.com/ai/linux-foundation-forms-agentic-ai-foundation-to-be-new-home-for-mcp-goose-and-agents-md/)
- [VC] Google, Microsoft, AWS, Cloudflare y Bloomberg figuran como miembros o apoyos. — [erp.today](https://erp.today/anthropic-set-to-donate-mcp-to-new-linux-foundation-agentic-ai-foundation/)
- [V] La spec 2025-11-25 formaliza la gobernanza (SEP-932), los Working Groups e Interest Groups (SEP-1302) y un **sistema de tiers de SDK** (SEP-1730). El 28 nov 2025 los SEPs pasan de issues a PRs, y la 2026-07-28 lo formaliza (SEP-1850). — [Changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog); [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] La 2026-07-28 adopta una **política de ciclo de vida y deprecación**: estados Active, Deprecated y Removed, ventana mínima de 12 meses y un registro público de features deprecadas (SEP-2596). — [Changelog 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)

**Revisión 2025-06-18** (fuera de la ventana de 12 meses, pero es la base)
- [NR] Introdujo *structured tool output* (`outputSchema` / `structuredContent`), **elicitation** (en modo formulario), **resource links** en resultados de tools, la clasificación del servidor MCP como OAuth Resource Server con Resource Indicators (RFC 8707), la cabecera `MCP-Protocol-Version` obligatoria en HTTP y la eliminación del batching JSON-RPC. No re-verificado aquí; ver [changelog 2025-06-18](https://modelcontextprotocol.io/specification/2025-06-18/changelog).

**Revisión 2025-11-25** (publicada el 25 nov 2025, primer aniversario)
- [V] Cambios mayores: descubrimiento del servidor de autorización vía OpenID Connect Discovery (PR #797); **iconos** en tools, resources y prompts (SEP-973); consentimiento incremental de scopes vía `WWW-Authenticate` (SEP-835); **guía de nombres de tools** (SEP-986); enums de elicitation estandarizados (SEP-1330); **elicitation en modo URL** (SEP-1036); **tool calling dentro de sampling** con `tools` y `toolChoice` (SEP-1577); **Client ID Metadata Documents** como mecanismo de registro OAuth recomendado (SEP-991); y **tasks experimentales** para peticiones duraderas con polling y obtención diferida del resultado (SEP-1686). — [Changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog)
- [V] Cambios menores con impacto en el harness: los errores de validación de entrada deben devolverse como **Tool Execution Errors**, no como Protocol Errors, "para permitir la autocorrección del modelo" (SEP-1303). En stdio se puede usar stderr para cualquier log. JSON Schema 2020-12 pasa a ser el dialecto por defecto (SEP-1613). Un Origin inválido devuelve 403. Hay polling de streams SSE (SEP-1699). — [Changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog)

**Extensiones publicadas entre revisiones**
- [V] 21 nov 2025: propuesta de **MCP Apps** (SEP-1865). 26 ene 2026: MCP Apps queda "live" como **primera extensión oficial**. — [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] Mecánica de MCP Apps: una tool apunta a un recurso `ui://` vía `_meta.ui.resourceUri`. El host renderiza HTML/JS en un iframe sandbox y se comunica por JSON-RPC sobre postMessage. Los clientes sin soporte hacen fallback a texto o datos estructurados. — [AAIF blog](https://aaif.io/blog/mcp-2026-07-28-whats-changing-and-how-to-migrate); [SEP-1865](https://modelcontextprotocol.io/community/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp)
- [V] 21 nov 2025: se adopta el formato **MCP Bundle (.mcpb)** para instalar servidores locales en un clic. — [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] 18 jun 2026: la extensión **Enterprise-Managed Authorization** (acceso a servidores gestionado por el IdP) pasa a estable. — [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] 16 mar 2026: post "Tool Annotations as Risk Vocabulary" sobre lo que las anotaciones (readOnly, destructive, openWorld…) pueden y no pueden garantizar. — [Blog MCP](https://blog.modelcontextprotocol.io/)

**Revisión 2026-07-28** (RC el 21 may 2026, final el 28 jul 2026)
- [V] **Se eliminan las sesiones** de protocolo y el header `Mcp-Session-Id`. `tools/list` ya no varía por conexión, y el estado entre llamadas se pasa como handles creados por el servidor en argumentos normales (SEP-2567). — [Changelog 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] **Se elimina el handshake** `initialize`. Cada petición lleva versión de protocolo y capacidades del cliente en `_meta`. Aparecen `server/discover` (obligatorio en servidores) y `UnsupportedProtocolVersionError` (SEP-2575). — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] `subscriptions/listen` sustituye al GET de HTTP y a `resources/subscribe`. Se eliminan `ping`, `logging/setLevel` y `roots/list_changed`, y desaparece la **reanudación de streams SSE** (`Last-Event-ID`): si un stream cae, se pierde la petición en curso y el cliente debe reemitirla. — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] **MRTR (SEP-2322)**: en lugar de que el servidor inicie peticiones como `sampling/createMessage`, `elicitation/create` o `roots/list`, devuelve `resultType: "input_required"` con `inputRequests`. El cliente reintenta la petición original con `inputResponses`. Todos los resultados llevan `resultType` obligatorio. Se elimina `notifications/elicitation/complete` (introducido en 2025-11-25). — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] **Tasks pasa a extensión** (`io.modelcontextprotocol/tasks`, SEP-2663): polling con `tasks/get`, entrada del cliente con `tasks/update`, sin `tasks/list`, y el servidor puede devolver handles de task sin opt-in previo. Estados: working, input_required, completed, failed y cancelled. — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog); [AAIF](https://aaif.io/blog/mcp-2026-07-28-whats-changing-and-how-to-migrate)
- [V] Se añade el campo `extensions` en capabilities. Hay convenciones de OpenTelemetry (`traceparent`) en `_meta` (SEP-414). Los servidores **SHOULD devolver tools en orden determinista** para mejorar el *prompt cache hit rate*. Los headers `Mcp-Method` y `Mcp-Name` son obligatorios (enrutado en gateways, SEP-2243). Aparecen `ttlMs` y `cacheScope` en los resultados de list (SEP-2549). `inputSchema`/`outputSchema` admiten cualquier keyword de JSON Schema 2020-12 (SEP-2106). En OAuth se valida `iss` (RFC 9207, SEP-2468). — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] **Deprecaciones**: Roots (pasar rutas como parámetros o configuración), **Sampling** (llamar directamente a la API del proveedor del LLM), Logging (stderr u OpenTelemetry) (SEP-2577), el transporte HTTP+SSE, `includeContext` con valores thisServer/allServers y **Dynamic Client Registration**, que se sustituye por CIMD (PR #2858). La retirada más temprana posible es a partir del 28 jul 2027. — [ídem](https://modelcontextprotocol.io/specification/2026-07-28/changelog); [AAIF](https://aaif.io/blog/mcp-2026-07-28-whats-changing-and-how-to-migrate)
- [VC] Google presenta los cambios stateless como clave para escalar infraestructura de agentes (balanceo round-robin sin sesiones sticky). — [Google Developers Blog](https://developers.googleblog.com/scaling-ai-agent-infrastructure-with-the-mcp-stateless-updates/)
- [V] 22 ago 2026: "The New MCP Roadmap" (post-2026-07-28). El roadmap anterior, del 9 mar 2026, priorizaba escalabilidad de transporte, comunicación entre agentes, gobernanza y preparación enterprise. — [Blog MCP](https://blog.modelcontextprotocol.io/)

### Inferences
- Un harness escrito contra 2025-06-18 o 2025-11-25 que dependa de sesiones, de sampling iniciado por el servidor o de reanudación SSE tiene que migrar. Sampling, Roots y Logging funcionan hasta al menos jul 2027, pero no conviene construir nada nuevo sobre ellos.
- Para servidores propios del harness, el diseño recomendado ya es: estado explícito en handles, Tasks para trabajos largos, MRTR o elicitation para pedir datos al usuario, y orden determinista de tools para aprovechar el prompt caching.
- Errores de validación como Tool Execution Errors con `isError` y un mensaje accionable: lo pide la spec y coincide con la guía de Anthropic (ver sección 3).

### Gaps
- No re-verifiqué en esta sesión el changelog de 2025-06-18; lo listado proviene de conocimiento previo.
- No encontré un post oficial con la fecha de una revisión de spec posterior a 2026-07-28, ni un borrador público con contenido concreto, antes del 4 nov 2026.
- El blog del 19 dic 2025 sobre "futuro de los transportes" no se leyó en detalle.

## 2. Registry oficial y matriz de soporte en clientes

### Takeaway
El MCP Registry (registry.modelcontextprotocol.io) se lanzó en **preview el 8 sep 2025** y congeló su API en v0.1 el 24 oct 2025. No encontré anuncio de GA a 4 nov 2026. Todos los clientes principales soportan tools y casi todos elicitation. El soporte de Tasks y MCP Apps es desigual, y no existe una matriz oficial verificada por cliente.

### Cited Findings
- [V] 8 sep 2025: "Introducing the MCP Registry", lanzamiento en preview de un catálogo y API pública para descubrir servidores. No hay post de GA en el blog oficial hasta el 30 oct 2026. — [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] El README del registry anuncia una "API freeze (v0.1)" el 24 oct 2025. Dice que sigue siendo "preview… breaking changes or data resets may occur" y que la GA llegará más adelante. — [pkg.go.dev registry v1.3.5](https://pkg.go.dev/github.com/modelcontextprotocol/registry@v1.3.5)
- [V] La spec 2025-11-25 añade un `description` opcional en `Implementation` "para alinearlo con el formato server.json del registry". — [Changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog)
- [V] La página oficial cita como clientes a Claude, ChatGPT, VS Code, Cursor y MCPJam, entre otros. — [modelcontextprotocol.io](https://modelcontextprotocol.io/clients)
- [VC] MCP Apps con soporte en Claude (web y desktop), ChatGPT, VS Code GitHub Copilot, M365 Copilot, Cursor, Goose, Postman y MCPJam. Es un resumen redactado con ayuda de IA. — [RITS NYU Shanghai](https://rits.shanghai.nyu.edu/ai/mcp-apps-interactive-uis-become-an-official-part-of-mcp). Otra fuente cita ChatGPT, Claude, Goose y VS Code en el lanzamiento. — [policylayer](https://policylayer.com/glossary/mcp-apps)
- [VC] 13 clientes documentan elicitation, entre ellos Claude Code, Codex CLI, Cursor y VS Code (Copilot agent mode); Gemini CLI no aparece. Datos leídos de la documentación de cada cliente el 18 oct 2026. — [developersdigest](https://www.developersdigest.tech/blog/mcp-client-features-explained-2026)
- [VC] Claude Code soporta Tasks en beta pública desde la v2.1.304 (CLI, Agent SDK y GitHub Actions). — [ecorpit](https://ecorpit.com/mcp-tasks-long-running-async-agent-tools-build-guide-2026/)
- [VC] Anthropic habría lanzado en ene 2026 un "progressive discovery" (tool search) en Claude Code que carga los schemas bajo demanda. Para un servidor de más de 50 tools, el overhead bajaría de 77.000 a 8.700 tokens (-85%). — [themenonlab](https://themenonlab.blog/blog/skills-vs-mcp-token-efficiency-ai-agents)

### Inferences
- Si un harness quiere distribuir servidores, hoy lo práctico es publicar en el registry, sabiendo que sigue en preview, y empaquetar en .mcpb para servidores locales. Hay que contar con que el registry puede cambiar.
- Si el harness tiene muchas tools MCP, conviene apoyarse en carga diferida o tool search del cliente, o implementarla en el propio harness.

### Gaps
- No obtuve una matriz verificada en las docs oficiales de cada cliente (Claude Code, Codex, Cursor, VS Code, Gemini CLI) sobre resources, prompts, sampling, roots, elicitation, tasks, apps y versión de spec soportada. La página de clientes de modelcontextprotocol.io ya no muestra la tabla de features. Hay que consultar la documentación de cada cliente.
- No sé qué clientes implementan ya el core stateless 2026-07-28 ni MRTR en producción.
- Tampoco encontré cifras oficiales de número de servidores en el registry.

## 3. Tooling para desarrolladores, benchmarks y buenas prácticas de diseño de tools

### Takeaway
SDKs: TypeScript, Python, Go y C# son Tier 1 desde la spec 2026-07-28; Rust (ago 2026) y Ruby (30 oct 2026) se suman después. El Inspector v2 es el oficial desde el 28 jul 2026. En benchmarks, los mejores modelos resuelven aproximadamente **entre el 40 y el 55%** de las tareas MCP realistas, y la fiabilidad cae mucho al exigir consistencia (pass^k) y con cadenas largas de tools. Los fallos dominantes son el contexto que crece sin control, el uso incorrecto de tools desconocidas y la **recuperación de la tool correcta**. La guía de Anthropic insiste en pocas tools de alto nivel, namespacing, respuestas de alta señal, limitación de tokens y errores accionables.

### Cited Findings
**SDKs e Inspector**
- [V] 29 jun 2026: SDKs beta para la RC 2026-07-28 en Python, TypeScript, Go y C#. 28 jul 2026: spec final "con SDKs Tier 1 actualizados". 27 jul 2026: el SDK de Ruby llega a 1.0 (Tier 2), y el 30 oct 2026 a Tier 1. 5 sep 2025: SDK oficial de PHP. — [Blog MCP](https://blog.modelcontextprotocol.io/)
- [V] Microsoft anuncia la v2.0 del SDK oficial de C#, que implementa la 2026-07-28. — [.NET Blog](https://devblogs.microsoft.com/dotnet/announcing-v20-of-the-official-mcp-csharp-sdk/)
- [VC] Rust pasó de Tier 2 a Tier 1 en ago 2026. A oct 2026, Tier 1 = TS, Python, C#, Go, Rust y Ruby; Tier 2 = Java; Tier 3 = Swift, PHP y Kotlin. — [digitalapplied](https://www.digitalapplied.com/blog/mcp-sdk-conformance-tiers-what-tier-1-means); [eSEOspace](https://eseospace.com/blog/mcp-official-sdks/). Lista oficial en [SDKs](https://modelcontextprotocol.io/docs/2026-07-28/sdk).
- [VC] El SDK TypeScript v2 sustituye el paquete monolítico `@modelcontextprotocol/sdk` por `@modelcontextprotocol/server` y `@modelcontextprotocol/client`. MCP Apps en TS se distribuye como `@modelcontextprotocol/ext-apps`. En el SDK Python `mcp` 2.0, FastMCP (la versión integrada) se habría renombrado a `MCPServer`. El FastMCP independiente (jlowin/Prefect) va por la versión 4 en beta. — [Ruby SDK PR #441](https://github.com/modelcontextprotocol/ruby-sdk/pull/441); [gofastmcp.com](https://gofastmcp.com/python-sdk/fastmcp-utilities-inspect). Versiones exactas por confirmar.
- [VC] El Inspector v2 es el release oficial por defecto desde el 28 jul 2026. La versión 2.12.0 corrigió 3 vulnerabilidades de versiones v2 anteriores, así que conviene fijar >=2.12.0. — [repo Inspector](https://github.com/modelcontextprotocol/inspector); [agenticwire](https://www.agenticwire.news/article/mcp-inspector)

**Benchmarks de agentes con MCP** (métricas no comparables entre sí)
- [V] **MCP-Universe** (arXiv 2508.14704, 20 ago 2025, Salesforce): 11 servidores MCP reales en 6 dominios. GPT-5 obtiene 43,72%, Grok-4 33,33% y Claude-4.0-Sonnet 29,44%. Retos señalados: contexto largo (los tokens crecen con los pasos) y **"unknown tools"** (no saber usar con precisión las tools). **Cursor no superó a un ReAct estándar**. — [arXiv](https://arxiv.org/abs/2508.14704)
- [V] **MCPMark** (arXiv 2509.24002, 28 sep 2025): 127 tareas con mucho CRUD. El mejor modelo, gpt-5-medium, logra **52,56% pass@1 pero solo 33,86% pass^4**, con una media de 16,2 turnos y 17,4 llamadas a tools por tarea. — [arXiv](https://arxiv.org/abs/2509.24002)
- [V] **LiveMCPBench** (arXiv 2508.01780, v2 del 26 feb 2026): 95 tareas, 70 servidores y 527 tools. El mejor es Claude-Sonnet-4 con 78,95%; la mayoría de los 12 LLMs se queda entre el 30 y el 50%. **Los errores de recuperación de la tool explican casi la mitad de los fallos**, y la composición activa de tools se correlaciona con el éxito. — [arXiv](https://arxiv.org/abs/2508.01780)
- [VC] **MCP-Bench** (arXiv 2508.20453, Accenture, ago 2025): usa una puntuación agregada; GPT-5 ≈0,749, o3 ≈0,715 y gpt-oss-120b ≈0,692 (cifras de snippets de búsqueda, no leídas en el paper). — [arXiv](https://arxiv.org/pdf/2508.20453)
- [V] **DynamicMCPBench** (arXiv 2607.20531, 10 jul 2026, aceptado en EMNLP 2026): 24 modelos, 121 servidores vivos y 750 tareas, con puntuación pass^3 basada en efectos. Los mejores resuelven **aproximadamente la mitad**, un **31% de las tareas no lo resuelve ningún modelo** y la precisión cae del **39% en cadenas cortas al 13% en las más largas**. El acuerdo con humanos es 0,76. — [arXiv](https://arxiv.org/abs/2607.20531)
- [VC] También existe MCPAgentBench (arXiv 2512.24565, dic 2025), no revisado. — [arXiv](https://arxiv.org/pdf/2512.24565)

**Guía de diseño de tools**
- [V] Anthropic, "Writing effective tools for AI agents" (11 sep 2025). — [Anthropic Engineering](https://www.anthropic.com/engineering/writing-tools-for-agents). Recomendaciones:
  - No envolver endpoints de API uno a uno; mejor tools consolidadas de alto impacto (`search_contacts` antes que `list_contacts`, `schedule_event`, `get_customer_context`) con propósitos que no se solapen.
  - Namespacing por servicio y recurso (`asana_projects_search`); el prefijo frente al sufijo varía por modelo, así que hay que evaluarlo.
  - Devolver campos de alta señal (nombres en lugar de UUID o mime_type). Resolver los UUID a nombres o IDs 0-indexados mejoró la precisión y redujo alucinaciones.
  - Enum `response_format` (concise/detailed): en un ejemplo de Slack, el modo conciso usó aproximadamente 1/3 de los tokens.
  - Paginación, filtrado y truncado con defaults sensatos. **Claude Code limita las respuestas de tools a 25.000 tokens por defecto.**
  - Errores específicos y accionables, con ejemplos de entrada correcta, en lugar de códigos o tracebacks.
  - Describir la tool "como a un nuevo empleado" y usar parámetros inequívocos (`user_id`, no `user`). Pequeños cambios de descripción dieron grandes mejoras, incluido el SOTA en SWE-bench Verified con Sonnet 3.5. Ejemplo: Claude añadía "2025" a las búsquedas hasta que se corrigió la descripción.
  - Usar las anotaciones MCP para señalar acciones destructivas o de mundo abierto.
  - Evaluación: tareas realistas que requieran muchas llamadas, verificadores no frágiles, test set reservado, métricas (precisión, runtime, número de llamadas, tokens, errores) y lectura de transcripts. También usar al propio agente para refactorizar las tools.
- [V] La spec 2025-11-25 incluye una guía oficial de **nombres de tools** (SEP-986). La 2026-07-28 pide orden determinista de tools. — [Changelog 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/changelog); [Changelog 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] 3 nov 2025: post oficial sobre **Server Instructions** para guiar al LLM en el uso de las tools de un servidor. — [Blog MCP](https://blog.modelcontextprotocol.io/)

### Inferences
- La fiabilidad (pass^k) es el problema real de un harness: MCPMark cae de 53% a 34% al exigir 4 aciertos de 4, y DynamicMCPBench muestra una caída fuerte con la longitud de la cadena. Para un harness esto se traduce en reducir pasos con tools más gordas, en verificación y en reintentos.
- Que la recuperación de tools sea el cuello de botella (LiveMCPBench) apoya pocas tools bien nombradas, namespacing y tool search o carga diferida frente a exponer cientos de tools.
- Muchos de los "modelos punteros" de los papers de 2025 (GPT-5, Sonnet 4) ya están superados a nov 2026. Las cifras absolutas sirven de referencia, no como estado del arte actual.

### Gaps
- No encontré un framework de evals para servidores MCP que sea estándar y oficial. Exploré mcp-evals pero no lo verifiqué; queda como gap. Inspector y MCPJam son herramientas de testing determinista, no de evals con LLM.
- No verifiqué en fuente primaria las cifras de MCP-Bench, la versión exacta de FastMCP ni el renombrado a `MCPServer`.
- Tampoco tengo resultados de benchmarks MCP con modelos de 2026 (Claude 4.6/4.7, GPT-5.x), salvo DynamicMCPBench, que no da nombres en el abstract.

## 4. Alternativas a MCP dentro de un harness: Skills, CLIs, ejecución de código, A2A

### Takeaway
La evidencia apunta a una complementariedad: **MCP para auth, acceso remoto y gobernado, y distribución; CLIs o código más Skills para eficiencia de contexto**. Anthropic misma propone ejecutar código contra MCP para reducir tokens. Los benchmarks "CLI frente a MCP" son mayoritariamente de vendors o blogs y se contradicen: un benchmark de Scalekit da ventaja clara al CLI (100% frente a 72% de fiabilidad, unas 10-30x menos tokens), mientras que Arize no encuentra diferencia de precisión, aunque sí de coste. Sobre A2A no encontré datos comparativos.

### Cited Findings
- [V] Anthropic, "Code execution with MCP" (4 nov 2025): exponer las tools MCP como archivos de código (`servers/google-drive/getDocument.ts`), descubrirlas por el sistema de ficheros o con `search_tools`, y filtrar los datos en el sandbox. En su ejemplo el uso baja de **unos 150.000 a unos 2.000 tokens (-98,7%)**. También describe tokenizar la PII y guardar el código como "skills" con SKILL.md. Aviso: la cifra es de un ejemplo ilustrativo y el enfoque requiere sandboxing, límites y monitorización. — [Anthropic Engineering](https://www.anthropic.com/engineering/code-execution-with-mcp)
- [V] El mismo post identifica dos costes de MCP a escala: las definiciones de todas las tools cargadas por adelantado y los resultados intermedios que pasan por el modelo (una transcripción de 2 h puede añadir unos 50.000 tokens). — [Anthropic Engineering](https://www.anthropic.com/engineering/code-execution-with-mcp)
- [VC] **Scalekit** (75 ejecuciones, tareas de GitHub, Claude Sonnet 4): el CLI usó entre 1.365 y 8.750 tokens por tarea con 100% de fiabilidad; MCP, entre 32.000 y 82.000 tokens con 72%. Un archivo de skills de unos 800 tokens redujo la latencia del CLI un 33%. Es un benchmark de vendor repetido por muchos blogs. — [firecrawl](https://www.firecrawl.dev/blog/mcp-vs-cli); [host0](https://host0.ai/blog/skills-vs-mcp)
- [VC] **Arize** (may 2026, Opus 4.6, 500 pruebas, repo sintético): la corrección es prácticamente igual (MCP 0,834 frente a 0,833 y 0,826 con dos variantes CLI más skill), pero MCP costó más de 6 veces más en el tier más difícil. Mario Zechner: ambos al 100%, con coste de 19,45 $ (MCP) frente a 19,95 $ (CLI). — citado en [host0](https://host0.ai/blog/skills-vs-mcp) (fuente secundaria)
- [VC] Coste en reposo: 10 tools MCP con schemas completos suman 1.627 tokens, frente a 567 tokens para 10 skills (solo el frontmatter). En otra medición sobre 6.434 skills, la mediana fue de 78 tokens por skill frente a 177,5 por tool. — [dev.to](https://dev.to/topuzas/agent-skills-vs-mcp-i-stopped-reading-hot-takes-and-measured-the-actual-context-cost-1cp1); [Towards AI](https://pub.towardsai.net/4f4bd109e294)
- [VC] Hay una tesis de "MCP como auth gateway": las Skills aportan el conocimiento procedimental y MCP la autenticación y el acceso gobernado. — [AgentConn](https://agentconn.com/blog/skills-vs-mcp-auth-gateway-architecture-2026/)
- [V] La propia spec 2026-07-28 empuja lógica fuera del protocolo: depreca Sampling ("integrar directamente con la API del proveedor") y Roots (pasar rutas como parámetros). — [Changelog 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [V] El roadmap de MCP del 9 mar 2026 incluye "agent communication" entre sus prioridades, lo que lo solapa con el terreno de A2A. — [Blog MCP](https://blog.modelcontextprotocol.io/)

### Inferences
- Regla práctica respaldada por la evidencia disponible:
  - Si la herramienta ya tiene un CLI maduro que el modelo conoce (git, gh, kubectl) y el harness tiene shell con sandbox, CLI más una Skill suele ser más barato y al menos igual de fiable.
  - MCP aporta valor cuando hace falta OAuth o acceso remoto multiusuario, gobernanza enterprise (EMA, anotaciones de riesgo), distribución a varios clientes (registry, .mcpb) o UI (MCP Apps).
  - Con muchas tools MCP conviene la ejecución de código o tool search para no pagar los schemas por adelantado.
- La ventaja de tokens del CLI se reduce con la carga diferida de schemas, pero no desaparece según las mediciones de los blogs.
- A2A resuelve la comunicación agente-agente, no el acceso a herramientas, así que no compite directamente con MCP para tools dentro de un harness.

### Gaps
- No verifiqué las fuentes primarias de Scalekit ni de Arize, y no hay estudios académicos revisados que comparen MCP con CLI o Skills.
- No re-verifiqué en esta sesión la cronología de Agent Skills (lanzamiento de Anthropic en oct 2025 y estándar abierto agentskills.io en dic 2025, ambos [NR]), ni la documentación de OpenAI Codex sobre MCP frente a skills.
- Sobre A2A (Google, donado a la Linux Foundation en 2025 [NR]) no encontré datos de rendimiento ni comparativas con MCP dentro de harnesses.
