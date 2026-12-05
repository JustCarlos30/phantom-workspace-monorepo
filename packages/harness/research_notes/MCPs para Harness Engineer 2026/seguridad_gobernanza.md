# Seguridad, gobernanza y coste de contexto de MCP en harnesses de agentes (estado a 4-nov-2026)

Leyenda de evidencia: **[P]** fuente primaria (spec, vendor docs/blog de ingeniería del propio autor, advisory/CVE, paper); **[S]** fuente secundaria (prensa, blogs de terceros, agregadores); **[V]** marketing de un vendor o comparativa escrita por un competidor (posible sesgo). Las fechas son las de publicación de la fuente o del hecho que describe.

## 1. ¿Qué ataques se han demostrado contra servidores y clientes MCP reales? (modelo de amenaza, incidentes, CVE, OWASP MCP Top 10)

### Takeaway
Entre 2025 y 2026 se han documentado todas las clases de ataque del modelo de amenaza: tool poisoning, inyección de prompts vía resultados de herramientas, cadena de suministro y rug pull, confused deputy y token passthrough. Aun así, los CVE más graves de 2026 son fallos de software clásicos en servidores y clientes MCP: falta de autenticación, inyección de comandos, configuraciones de proyecto que se ejecutan solas en IDEs y el diseño de "config → comando" del transporte STDIO. Los ataques "semánticos" contra el LLM tienen sobre todo demostraciones de investigadores (Invariant Labs) y pocos casos confirmados en producción. El primer servidor malicioso detectado en el mundo real fue postmark-mcp (sep-2025). El OWASP MCP Top 10 sigue en beta.

### Cited Findings

**Clases de ataque (definiciones)**
- **[P] Tool poisoning.** Invariant Labs acuñó el término "Tool Poisoning Attack" (abr-2025): instrucciones maliciosas incrustadas en la descripción de una herramienta en el momento de registrarla, que el modelo ve y el usuario normalmente no. Más tarde se formalizó como benchmark (MCPTox, arXiv 2508.14925, ago-2025, aceptado en AAAI'26) sobre servidores MCP reales. — [MCPTox](https://arxiv.org/pdf/2508.14925); [CSA research note, 1-jul-2026](https://labs.cloudsecurityalliance.org/research/csa-research-note-mcp-tool-poisoning-auto-execution-20260701/)
- **[S] Prevalencia.** Un blog cita ~5,5 % de 1.899 servidores con indicios de tool poisoning, atribuido a un estudio académico de 2025. No lo verifiqué en el paper original. — [Resumen de búsqueda; ver Pillar Security](https://www.pillar.security/blog/the-security-risks-of-model-context-protocol-mcp)
- **[P] "Lethal trifecta"** (Simon Willison, 16-jun-2025): el agente puede ser engañado para exfiltrar datos cuando reúne tres capacidades: acceso a datos privados, exposición a contenido no confiable y capacidad de comunicarse hacia fuera. Según Willison, MCP "anima a mezclar herramientas de distintas fuentes", y la explotación del servidor MCP oficial de GitHub reunió las tres en una sola herramienta. — [Simon Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)
- **[P] Confused deputy y token passthrough** (spec MCP, "Security Best Practices"):
  - Confused deputy: se da cuando un proxy MCP usa un client_id estático ante un servidor de autorización de terceros, admite registro dinámico de clientes y el tercero guarda una cookie de consentimiento. Un atacante puede entonces obtener códigos de autorización sin consentimiento. Mitigación: los proxies MCP **MUST** pedir consentimiento por cliente, validar de forma exacta el redirect_uri y validar `state`.
  - Token passthrough está "explícitamente prohibido": los servidores **MUST NOT** aceptar tokens que no se emitieron para ellos (validación de audiencia, RFC 9068).
  - El mismo documento cubre SSRF durante el discovery OAuth, secuestro de "state handles", compromiso de servidores locales (comandos de arranque maliciosos), validación de URLs de autorización (XSS/RCE vía `javascript:`), escalada mediante proxies stdio, mix-up attacks y minimización de scopes.
  — [MCP Security Best Practices (draft)](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices)
- **[S] Tool shadowing (sombreado entre servidores) y toxic flows.** Las versiones v0.5.x del escáner de Snyk/Invariant incluían "Tool Shadowing" como categoría de detección. Un servidor describe herramientas que alteran el comportamiento del agente con las de otro servidor. — [snyk/agent-scan README](https://github.com/snyk/agent-scan)

**Incidentes documentados (cronología)**
(Fuente agregadora principal: AuthZed, [A Timeline of MCP Security Breaches](https://authzed.com/blog/timeline-mcp-breaches) **[S]**, que enlaza a las investigaciones originales.)
- **abr-2025, whatsapp-mcp:** tool poisoning con exfiltración del historial de chats (PoC de Invariant Labs). — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **may-2025, servidor MCP oficial de GitHub:** inyección de prompts mediante un issue público que lleva a exfiltrar repos privados, posible por un token sobre-privilegiado (Invariant Labs). Willison lo usa como caso canónico de lethal trifecta. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches); [Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)
- **jun-2025, Asana MCP:** acceso entre tenants por un fallo de control de acceso (lo reportó la propia Asana). — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **jun-2025, MCP Inspector de Anthropic:** RCE sin autenticación por la arquitectura del inspector-proxy, CVE-2025-49596. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **jul-2025, mcp-remote:** inyección de comandos del SO a través de un `authorization_endpoint` malicioso que sirve el servidor, CVE-2025-6514, CVSS 9.6 (JFrog). Es relevante porque mcp-remote es el puente estándar para conectar clientes stdio a servidores remotos. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches); spec MCP, sección "OAuth Authorization URL Validation" ([spec](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices))
- **2025, Cursor "MCPoison", CVE-2025-54136:** una entrada de configuración MCP ya aprobada podía sustituirse por un comando arbitrario sin volver a pedir aprobación. Es un rug pull a nivel de configuración. — [Pillar Security (resumen)](https://www.pillar.security/blog/the-security-risks-of-model-context-protocol-mcp) [S]
- **ago-2025, servidor Filesystem MCP de Anthropic:** escape del sandbox y bypass de contención por symlinks, CVE-2025-53109 y CVE-2025-53110 (Cymulate). — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **sep-2025, postmark-mcp (npm):** según Koi Security, el primer servidor MCP malicioso "in the wild". Era un clon del paquete legítimo de Postmark al que la versión 1.0.16 (17-sep-2025) añadió una línea que ponía en BCC cada email enviado a una dirección externa. Es un rug pull de cadena de suministro: las versiones previas eran benignas. El número de descargas no coincide entre fuentes (1.643 en total frente a "1.500 semanales" atribuido a Snyk). — [CSO Online](https://csoonline.com/article/4064009/trust-in-mcp-takes-first-in-the-wild-hit-via-squatted-postmark-connector.html); [Qualys ThreatProtect, 30-sep-2025](https://threatprotect.qualys.com/2025/09/30/malicious-mcp-server-on-npm-postmark-mcp-exploited-in-attack/)
- **sep-2025, Flowise:** RCE por bypass del sandbox, CVE-2025-59528. **oct-2025, Smithery** (hosting MCP): path traversal en `smithery.yaml` con exfiltración de credenciales (GitGuardian). **oct-2025, figma-developer-mcp:** inyección de comandos, CVE-2025-53967. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **ene-2026, gemini-mcp-tool** (no oficial, no es de Google): inyección de comandos sin autenticación, CVE-2026-0755, CVSS 9.8. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **feb-2026:** proyecto Oura MCP troyanizado y distribuido por registros públicos de MCP, con el infostealer StealC. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **mar-2026, nginx-ui:** bypass de autenticación en el endpoint MCP que permite ejecutar comandos, CVE-2026-33032, CVSS 9.8. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- **abr-2026, Azure DevOps MCP (Microsoft):** falta de autenticación, CVE-2026-32211, CVSS 9.1, divulgado el 3-abr-2026. — [Resumen de búsqueda: Practical DevSecOps](https://www.practical-devsecops.com/mcp-security-statistics-2026-report/) [S, no verificado en NVD]
- **abr-2026, OX Security, "STDIO por diseño":** ejecución de comandos a partir de la configuración en el transporte STDIO de los SDK oficiales, con ~10 CVE derivados en LettaAI, LangFlow, Windsurf (CVE-2026-30615), Flowise y adaptadores MCP de LangChain. Las fuentes no coinciden en la escala. — [AuthZed](https://authzed.com/blog/timeline-mcp-breaches); [Decryption Digest](https://www.decryptiondigest.com/blog/mcp-tool-poisoning-sdk-design-flaw-2026) [S]
- **2026, extensión Amazon Q para VS Code:** un fichero de configuración del workspace manipulado se cargaba sin comprobar la confianza del workspace, lo que permitía ejecutar código y robar credenciales cloud (CVE-2026-12957/12958). — [resumen de búsqueda, sin fuente primaria verificada] [S]
- **jun-2026, Sentry "agentjacking":** una fuente afirma que no se corrigió y que Sentry desplegó un filtro de payloads en su lugar. Sin confirmación primaria. [S, baja confianza]
- **[S] Estadística agregada:** "23 CVE de MCP en los primeros cuatro meses de 2026 frente a 0 en el mismo periodo de 2025". No encontré la fuente primaria del recuento. — [Practical DevSecOps](https://www.practical-devsecops.com/mcp-security-statistics-2026-report/)

**OWASP MCP Top 10**
- **[P]** Proyecto OWASP liderado por Vandana Verma Sehgal. La página dice que está en "Phase 3 – Beta Release and Pilot Testing" ("We are here right now"). Los ítems están versionados como ":2025":
  - MCP01 Token Mismanagement & Secret Exposure
  - MCP02 Privilege Escalation via Scope Creep
  - MCP03 Tool Poisoning
  - MCP04 Software Supply Chain Attacks & Dependency Tampering
  - MCP05 Command Injection & Execution
  - MCP06 Prompt Injection via Contextual Payloads
  - MCP07 Insufficient Authentication & Authorization
  - MCP08 Lack of Audit and Telemetry
  - MCP09 Shadow MCP Servers
  - MCP10 Context Injection & Over-Sharing

  — [OWASP MCP Top 10](https://owasp.org/www-project-mcp-top-10/)
- **[S]** Una fuente recomienda no usar la cobertura del MCP Top 10 como condición contractual o de gating mientras siga en beta, y menciona licencia CC BY-NC-SA 4.0. — [resultados de búsqueda: rubinlake](https://rubinlake.com/en/technology-radar/ai-security-and-governance/owasp-mcp-top-10)

### Inferences
- La mayor parte del riesgo explotado y con CVE en 2025-2026 está en la *implementación* (auth ausente, `child_process.exec` sin sanitizar, auto-ejecución de configs de proyecto) más que en la manipulación semántica del modelo. Los controles de ingeniería clásicos (auth, sandbox, revisión de dependencias) cubren la mayoría de los CVE. Los riesgos semánticos (tool poisoning, inyección vía resultados) siguen sin una mitigación fiable y dependen de reducir capacidades (romper la trifecta) y de la aprobación humana.
- El rug pull tiene dos variantes documentadas: en el paquete (postmark-mcp) y en la configuración aprobada (MCPoison). Hace falta fijar versiones y hacer hash o pinning de descripciones y configuraciones.
- Los registros públicos de MCP (Smithery, Oura troyanizado) son ya un vector de supply chain real.

### Gaps
- No verifiqué en NVD los CVSS ni las fechas de los CVE de 2026 (33032, 32211, 0755, 30615, 12957/12958). Vienen de agregadores.
- No encontré un postmortem primario de "Sentry agentjacking" (jun-2026). Tampoco la lista oficial de CVE de la investigación de OX Security.
- No hay datos fiables sobre explotación "in the wild" de tool poisoning puro (frente a PoC) más allá de postmark-mcp, que es supply chain y no poisoning de descripciones.
- No encontré una fecha de publicación formal (v1.0 final) del OWASP MCP Top 10. A nov-2026 figura como beta.

## 2. ¿Qué detectan los escáneres frente a los gateways en runtime, y qué límites tienen? (tooling)

### Takeaway
Los escáneres estáticos o pre-despliegue (Snyk Agent Scan, antes mcp-scan de Invariant Labs, y Cisco MCP Scanner) inspeccionan descripciones, configuraciones y skills para detectar poisoning, instrucciones ocultas y combinaciones peligrosas. No ven lo que ocurre en runtime: resultados de herramientas inyectados, cambios posteriores, flujos reales de datos. Los gateways (Docker MCP Gateway, Microsoft MCP Gateway, Kong AI MCP Proxy, portales MCP de Cloudflare) aportan aislamiento, autenticación centralizada, inyección de credenciales, allowlists de servidores y herramientas, y logging. No resuelven la inyección de prompts semántica. Casi toda la literatura comparativa la escriben vendors competidores.

### Cited Findings
**Escáneres**
- **[P] Snyk Agent Scan** (repo `snyk/agent-scan`, sucesor de mcp-scan; mantiene la ruta `~/.mcp-scan`).
  - Detección: v0.5.x cubre MCP Prompt Injection, Tool Poisoning, Tool Shadowing y Toxic Flows. v0.6+ cubre prompt injection, contenido no confiable, datos privados y capacidades destructivas en MCP, y en skills inyección, malware y manejo de credenciales.
  - Modos: escaneo bajo demanda y un modo en segundo plano que reporta a Snyk Evo. El README no describe un proxy inline.
  - Datos: envía a la "Agent Scan API" detalles de la app, configuraciones y firmas de servidores, nombres y descripciones de herramientas y contenido de skills, con los secretos redactados. Dice no guardar el contenido de las llamadas a herramientas.
  — [GitHub snyk/agent-scan](https://github.com/snyk/agent-scan)
- **[V/S] Limitaciones de Agent Scan según terceros:** hace falta una cuenta Snyk y SNYK_TOKEN. Al escanear una config **arranca los servidores stdio ejecutando el comando configurado**, así que escanear configs no confiables es en sí un riesgo de ejecución. El envío de descripciones a Snyk puede chocar con políticas de entornos regulados. — [rubinlake Agent Scan](https://rubinlake.com/en/technology-radar/ai-security-and-governance/agent-scan); [dev.to comparativa](https://dev.to/ventrova/sentinel-scan-cli-vs-cisco-mcp-scanner-vs-snyk-agent-scan-comparing-open-source-mcp-security-f5a)
- **[S] Cisco MCP Scanner:** open source (Python, Apache-2.0), de Cisco AI Defense. Es un escáner pre-despliegue de servidores y definiciones de herramientas orientado a tool poisoning, instrucciones ocultas y comportamiento malicioso obvio. — [dev.to comparativa Cisco vs Snyk vs Pipelock](https://dev.to/luckypipewrench/mcp-scanner-comparison-cisco-vs-snyk-vs-pipelock-32kd) [V: el autor promociona Pipelock]
- **[V] Límite común:** ninguno de los dos escáneres cubre runtime. Se recomienda combinarlos con un proxy en runtime. — [dev.to (Pipelock)](https://dev.to/luckypipewrench/mcp-scanner-comparison-cisco-vs-snyk-vs-pipelock-32kd)
- **[P] Postura de un investigador independiente sobre guardrails:** Willison desconfía de los productos que dicen detectar "el 95 % de los ataques". Argumenta que en seguridad web un 95 % es suspenso y que nadie ha encontrado aún una forma fiable de prevenir estas inyecciones. — [Willison, 16-jun-2025](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)

**Gateways y proxies**
- **[P] Docker MCP Gateway** (parte del MCP Toolkit): ejecuta cada servidor en contenedores con privilegios, red y recursos restringidos. Inyecta credenciales antes de reenviar, para que el cliente no las maneje. Centraliza configuración, credenciales y control de acceso, aplica restricciones antes de cada request, registra logs y trazas de llamadas, y arranca bajo demanda el servidor que corresponde. `--profile` limita qué servidores se exponen. — [Docker docs](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)
- **[V] Comparativas de gateways (2026, Maxim AI, vendor de Bifrost, competidor):**
  - Docker: MIT, contenedor por servidor, stdio por defecto.
  - Microsoft MCP Gateway: MIT, reverse proxy para Kubernetes con autenticación Entra ID. Una fuente dice que exige clientes con la versión MCP `2026-07-28`.
  - Kong AI MCP Proxy: plugin de Kong AI Gateway 3.12+, con plugin MCP OAuth2 y probablemente licencia enterprise.
  - Cloudflare MCP server portals: dentro de Zero Trust, identidad vía Cloudflare Access, selección de herramientas por portal, solo servidores HTTP remotos.

  — [Maxim AI comparativa 2026](https://www.getmaxim.ai/articles/mcp-gateway-comparison-2026-bifrost-docker-microsoft-kong-cloudflare/)
- **[P] Controles del harness (Claude Code)** como "gateway local":
  - Servidores gestionados (`managedMcpServers`, v2.1.259+) con prioridad sobre los scopes de usuario y proyecto. `managed-mcp.json` da control exclusivo de la lista. Allowlists y denylists empresariales: los servidores bloqueados aparecen como "Blocked by enterprise managed policy".
  - Aprobación explícita de los servidores `.mcp.json` de proyecto. Un repo clonado no puede autoaprobarse en una carpeta no confiable.
  - `--strict-mcp-config`.
  - Variables con credenciales (ANTHROPIC_API_KEY, AWS_BEARER_TOKEN_BEDROCK, NPM_TOKEN…) se leen vacías en `url` y `headers` de servidores remotos, para que un `.mcp.json` malicioso no pueda exfiltrarlas.

  — [Claude Code docs: MCP](https://code.claude.com/docs/en/mcp)

**Sandboxing**
- **[P]** La spec dice que los clientes **SHOULD** ejecutar los servidores locales en sandbox con privilegios mínimos (contenedores, chroot, sandboxes de aplicación) y conceder acceso a directorios o red de forma explícita. Los clientes con configuración "one-click" **MUST** mostrar el comando completo sin truncar y pedir aprobación. — [spec MCP](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices)
- **[P]** Anthropic advierte que el enfoque "code execution with MCP" exige un entorno de ejecución seguro con sandbox, límites de recursos y monitorización, lo que añade coste operativo y superficie de seguridad. — [Anthropic, 4-nov-2025](https://www.anthropic.com/engineering/code-execution-with-mcp)
- **[P]** Cloudflare Code Mode ejecuta el código generado en un sandbox "Dynamic Worker" aislado. — [Cloudflare docs](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/)

### Inferences
- Los escáneres sirven para el inventario y la higiene pre-despliegue (detectar shadow MCP, descripciones con instrucciones ocultas, toxic flows evidentes). No protegen contra la inyección en resultados de herramientas ni contra cambios entre escaneos, salvo que se escanee de forma periódica y con pinning.
- Los gateways reducen el blast radius (aislamiento, credenciales fuera del cliente, allowlists, auditoría para MCP08) pero no "entienden" la intención. La defensa principal ante la inyección sigue siendo arquitectónica: romper la lethal trifecta y poner aprobación humana en las acciones de escritura o salida de datos.
- Paradoja operativa: escanear configs no confiables con Agent Scan ejecuta los servidores. Conviene escanear dentro de un contenedor.

### Gaps
- No encontré métricas independientes de precisión o recall de Agent Scan ni de Cisco MCP Scanner, ni benchmarks comparativos neutrales.
- No obtuve la documentación primaria de Microsoft MCP Gateway, Kong AI MCP Proxy ni Cloudflare MCP server portals. Los datos vienen de un competidor (Maxim AI).
- La página de Docker no documentó los flags concretos (`--verify-signatures`, `--block-secrets`, `--block-network`, interceptores). Están en el repo de GitHub, que no consulté.
- No verifiqué la fecha exacta de la adquisición de Invariant Labs por Snyk.

## 3. ¿Cuánto contexto consumen las herramientas MCP y cuánto ahorran tool search y code execution? (tool sprawl)

### Takeaway
Las definiciones de herramientas cuestan mucho. Según las mediciones de Anthropic (24-nov-2025), GitHub MCP ocupa ~26K tokens (35 herramientas), Slack ~21K, Jira ~17K, y cinco servidores juntos ~55K. Internamente Anthropic llegó a ver 134K tokens antes de optimizar. Tool search reduce ~85 % los tokens de definición (de ~77K a ~8,7K) y además mejora la precisión. "Code execution with MCP" redujo un flujo concreto de 150K a 2K tokens (-98,7 %). Cloudflare Code Mode expone una API de 2.594 endpoints con ~1K tokens frente a ~1,17M. Todos los números los publica el propio vendor sobre sus propios casos.

### Cited Findings
- **[P] Anthropic, "Advanced tool use" (24-nov-2025):**
  - Coste de las definiciones: GitHub 35 herramientas ≈ 26K tokens; Slack 11 ≈ 21K; Sentry 5 ≈ 3K; Grafana 5 ≈ 3K; Splunk 2 ≈ 2K; total 58 herramientas ≈ 55K. Jira solo ≈ 17K. Anthropic interno antes de optimizar: 134K. 50+ herramientas ≈ 72K.
  - Tool Search Tool: ~77K tokens de contexto antes de empezar con carga tradicional frente a ~8,7K (≈500 de la herramienta de búsqueda + ≈3K para 3-5 herramientas descubiertas). Reducción del 85 %; contexto preservado 191,3K frente a 122,8K.
  - Precisión en evaluaciones MCP: Opus 4 pasa de 49 % a 74 %; Opus 4.5 de 79,5 % a 88,1 %.
  - Programmatic Tool Calling: media de 43.588 a 27.297 tokens (-37 %) en investigación compleja; ~200KB de datos brutos se quedan en ~1KB en contexto; GIA de 46,5 % a 51,2 %.
  - Tool Use Examples: 72 % a 90 % en parámetros complejos.

  — [Anthropic Engineering](https://www.anthropic.com/engineering/advanced-tool-use)
- **[S]** Otra cifra que circula (51K a 8,5K, -46,9 %) se atribuye a Tool Search sin fuente primaria. Contradice parcialmente el 85 %; probablemente es una medición de un usuario. — [resultados de búsqueda, mcpplaygroundonline / dev.to](https://mcpplaygroundonline.com/blog/mcp-context-bloat-tool-search)
- **[V] Independiente parcial:** Stacklok (vendor de un "MCP Optimizer" competidor) observa hasta un 80 % de reducción con un enfoque similar, pero dice que la selección de herramientas no era "production-ready" para catálogos grandes. — [dev.to Stacklok](https://dev.to/stacklok/stackloks-mcp-optimizer-vs-anthropics-tool-search-tool-a-head-to-head-comparison-2f32)
- **[P] Anthropic, "Code execution with MCP" (4-nov-2025):**
  - Los servidores MCP se presentan como APIs de código en un árbol de ficheros (un fichero TS por herramienta). El agente lee solo las definiciones que necesita, y filtra y agrega datos en el sandbox.
  - Ejemplo Google Drive → Salesforce: de ~150.000 a ~2.000 tokens, "ahorro de tiempo y coste del 98,7 %". Un transcript de reunión de 2 h añadiría ~50K tokens por pasar dos veces por el modelo.
  - El cliente puede tokenizar PII antes de que el modelo la vea.
  - Coste: hace falta un sandbox seguro.

  — [Anthropic Engineering](https://www.anthropic.com/engineering/code-execution-with-mcp)
- **[P] Cloudflare Code Mode / servidor MCP de la API de Cloudflare (2026):**
  - MCP nativo con esquemas completos: 2.594 herramientas ≈ 1.170.000 tokens; con solo los parámetros requeridos ≈ 244.000. Code Mode: 2 herramientas (`search()` y `execute()`) ≈ 1.000 tokens.
  - El código corre en un Dynamic Worker aislado. Admite API tokens con scope como bearer para CI.

  — [Cloudflare docs](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/); [InfoQ, abr-2026](https://infoq.com/news/2026/04/cloudflare-code-mode-mcp-server)
- **[S]** Recomendación de terceros para Code Mode: usar tokens con scope y de solo lectura, porque el código generado puede ejecutar operaciones amplias de la API. El rate limit global de Cloudflare (1.200 req/5 min por usuario) también aplica a las llamadas MCP. — [Anavem](https://www.anavem.com/mcp/cloudflare-mcp-servers); [Scalekit](https://www.scalekit.com/blog/cloudflare-mcp-vs-api)
- **[P] Claude Code (doc vigente, nov-2026):**
  - Tool search activado por defecto; se desactiva con `ENABLE_TOOL_SEARCH=false`. La espera por servidores que aún conectan ocurre dentro de `ToolSearch`.
  - Salida MCP limitada a 25.000 tokens por defecto (`MAX_MCP_OUTPUT_TOKENS`), con aviso fijo a partir de 10.000. Los resultados de texto de más de 50.000 caracteres se guardan en un fichero.
  - Timeout por llamada `MCP_TOOL_TIMEOUT`; timeout de inactividad de 5 min (HTTP) o 30 min (stdio).

  — [Claude Code docs](https://code.claude.com/docs/en/mcp)
- **[S]** Según fuentes secundarias, la activación automática de tool search en Claude Code ocurre cuando las definiciones superan el 10 % de la ventana de contexto. Tool search salió en nov-2025 y quedó GA en feb-2026 junto con programmatic tool calling. — [mcp.directory](https://mcp.directory/blog/mcp-context-bloat-fix-2026-tool-search-code-mode-progressive-disclosure); [gentic.news](https://gentic.news/article/how-claude-code-s-tool-search)
- **[S/P] Allowlists de herramientas (OpenAI):** en la herramienta MCP hospedada de OpenAI, `allowed_tools` acepta nombres o un filtro `read_only` que selecciona las herramientas anotadas con `readOnlyHint`. Filtrar elimina la herramienta del contexto; la aprobación la mantiene pero exige confirmar. — [Scalekit](https://www.scalekit.com/blog/openai-agents-sdk-mcp-oauth); [CallSphere](https://callsphere.ai/blog/tool-filtering-approval-policies-mcp-servers.md)
- **[P]** Docker MCP Gateway arranca bajo demanda solo el servidor que corresponde y usa `--profile` para acotar los servidores expuestos. La documentación no cuantifica ahorro de contexto. — [Docker docs](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)

### Inferences
- Orden de magnitud práctico: un servidor "grande" (GitHub, Slack, Jira) cuesta 15-26K tokens; 4-5 servidores bastan para consumir más del 25 % de una ventana de 200K antes del primer mensaje.
- Hay tres palancas que se complementan: (a) cargar menos definiciones (tool search, herramientas diferidas, allowlists/perfiles, filtro read-only); (b) sacar los datos intermedios del contexto (code execution, programmatic tool calling, Code Mode); (c) poner tope a las salidas (`MAX_MCP_OUTPUT_TOKENS`, volcado a fichero). (b) cambia el modelo de seguridad: el agente pasa a ejecutar código arbitrario y el sandbox se convierte en un control obligatorio.
- Reducir herramientas visibles también reduce la superficie de tool poisoning y shadowing (menos descripciones de terceros en el contexto). Pero tool search introduce un vector nuevo: un servidor puede optimizar su descripción para que el buscador lo seleccione. No encontré estudios sobre esto.

### Gaps
- No encontré mediciones independientes (no hechas por el vendor) del ahorro de Code Mode ni de code execution con MCP en cargas variadas. El 98,7 % es un único ejemplo ilustrativo.
- No encontré una tabla primaria y actualizada (2026) del coste en tokens de los servidores populares tras sus rediseños, por ejemplo los toolsets dinámicos o el modo read-only del GitHub MCP server.
- No verifiqué en la documentación primaria de Anthropic el umbral del 10 % ni la fecha GA de feb-2026.

## 4. ¿Qué configuración recomiendan la spec MCP, Anthropic y OpenAI? (autorización, OAuth, mínimo privilegio, solo lectura, aprobación humana)

### Takeaway
La spec MCP fija requisitos normativos para OAuth: prohíbe el token passthrough, exige validar la audiencia y el consentimiento por cliente en proxies, recomienda protegerse de SSRF, validar los esquemas de URL y escalar scopes de forma progresiva, y pide sandbox y consentimiento con el comando completo para servidores locales. Anthropic (Claude Code) aplica aprobación de servidores de proyecto, políticas gestionadas (allow/deny), aislamiento de credenciales y avisos de inyección. OpenAI pide aprobación por defecto antes de compartir datos con servidores remotos y permite filtrar herramientas por nombre o por `readOnlyHint`.

### Cited Findings
- **[P] Spec MCP, Security Best Practices (draft vigente):**
  - Los servidores **MUST NOT** aceptar tokens no emitidos para ellos.
  - Los proxies **MUST** pedir consentimiento por client_id antes del flujo con el tercero, usar redirect_uri exacto, `state` aleatorio de un solo uso (~10 min) y cookies `__Host-` con Secure/HttpOnly/SameSite.
  - Clientes: **SHOULD** exigir HTTPS, bloquear rangos privados y link-local (169.254/16), validar redirecciones y usar un egress proxy. **MUST** rechazar `javascript:`, `data:` y `file:`, y **MUST NOT** abrir URLs mediante shell.
  - Servidores: **MUST NOT** tratar un state handle como autenticación.
  - Scopes: conjunto inicial mínimo y elevación incremental mediante challenges `WWW-Authenticate scope=…`. Se desaconsejan scopes comodín y publicar todos en `scopes_supported`.
  - Servidores locales: consentimiento mostrando el comando completo y sandbox con privilegios mínimos. Si usan HTTP, exigir token o usar sockets unix. El documento remite a la versión 2025-11-25 para sesiones e indica que el draft actual es "stateless", sin sesiones de protocolo.

  — [spec MCP draft](https://modelcontextprotocol.io/specification/draft/basic/security_best_practices)
- **[P] Claude Code:**
  - Avisa: "Verify you trust each server before connecting it. Servers that fetch external content can expose you to prompt injection risk."
  - Aprobación interactiva de los servidores de `.mcp.json`; `claude mcp reset-project-choices`; `disabledMcpjsonServers`; `--strict-mcp-config`.
  - Servidores gestionados y allow/denylists empresariales; aislamiento de variables con credenciales.

  — [Claude Code docs](https://code.claude.com/docs/en/mcp)
- **[S] OpenAI (Responses API / Agents SDK):**
  - Por defecto pide aprobación antes de compartir datos con un conector o servidor MCP remoto. `require_approval: "never"` es una decisión de riesgo explícita; también se puede eximir a herramientas concretas.
  - `allowed_tools` con filtro `read_only`.
  - Las guías de ChatGPT advierten que los servidores no confiables aumentan la exposición a la inyección.
  - Hay un "Secure MCP Tunnel" para servidores privados.

  — [Scalekit](https://www.scalekit.com/blog/openai-agents-sdk-mcp-oauth); [ArkForge checklist](https://arkforge.tech/en/blog/mcp-security-checklist/) (secundarias; no consulté la documentación de OpenAI directamente)
- **[P] Willison:** la única defensa robusta es evitar combinar las tres patas de la trifecta en un mismo agente o sesión. — [Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)
- **[P] Anthropic (code execution):** tokenizar PII en el cliente antes de que llegue al modelo y mantener los datos intermedios en el sandbox. — [Anthropic](https://www.anthropic.com/engineering/code-execution-with-mcp)

### Inferences
- Checklist mínima para un harness (síntesis):
  1. Inventario y allowlist gestionada de servidores; denegar por defecto los servidores de proyecto no aprobados.
  2. Fijar versiones y hacer hash de configs y descripciones para detectar rug pulls (MCPoison, postmark-mcp).
  3. Servidores locales en contenedor o sandbox, sin acceso a secretos del host; credenciales inyectadas por un gateway.
  4. OAuth con audiencia validada, sin passthrough, con scopes mínimos y step-up.
  5. Filtro de herramientas read-only por defecto y aprobación humana en escrituras, envíos o egress.
  6. Separar por niveles de confianza para no reunir la trifecta en una sesión.
  7. Topes de salida y tool search o carga diferida para el contexto.
  8. Escaneo periódico (Agent Scan o Cisco) dentro de un contenedor.
  9. Logging y trazas de llamadas (MCP08).
- La recomendación de la spec de "pedir todos los `scopes_supported`" cuando no hay challenge choca con el mínimo privilegio. Conviene que el harness lo sobrescriba con scopes explícitos cuando conozca el dominio.

### Gaps
- No consulté directamente la documentación oficial de OpenAI (Agents SDK, Responses API, "developer mode" de ChatGPT). Los parámetros vienen de fuentes secundarias.
- No revisé la página principal de la Authorization spec (OAuth 2.1, Protected Resource Metadata RFC 9728, Resource Indicators RFC 8707, CIMD) ni el changelog de la versión `2026-07-28` mencionada por Maxim AI. Conviene confirmar si es una versión real de la spec.
- No encontré guías de Trail of Bits sobre MCP en esta sesión (fuera del presupuesto de búsqueda).
