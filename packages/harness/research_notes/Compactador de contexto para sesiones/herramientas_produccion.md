# Compactación de contexto en agentes de código y plataformas LLM de producción (estado a nov. 2026)

Notas de investigación. Fuentes primarias preferidas: código fuente en GitHub (ramas `main`/`dev` consultadas el 2026-11-14) y documentación oficial. Donde solo hay análisis de terceros se indica explícitamente. No se repiten los resultados de "The Complexity Trap" (arXiv 2508.21433).

## 1. Claude Code y la API de Anthropic (context editing, compactación en servidor, memory tool)

### Takeaway
Anthropic ofrece tres capas separadas: (a) *context editing* basado en reglas (borrar resultados de herramientas y bloques de thinking antiguos, sin LLM), (b) compactación por resumen en servidor, ya en dos modos (por umbral `compact_20260112` y bajo demanda `compact-2026-09-04`), y (c) memory tool para persistir fuera de la ventana. Claude Code combina resumen estructurado + reinyección desde disco de CLAUDE.md, plan, skills y hasta 5 archivos recientes, y además un "microcompact" que borra resultados antiguos de herramientas (documentado sobre todo por terceros).

### Cited Findings

**API: context editing (beta `context-management-2025-06-27`)**
- La propia doc recomienda la compactación en servidor como estrategia principal y reserva context editing para control fino; se aplica en servidor antes de que el prompt llegue al modelo, y el cliente conserva el historial completo sin modificar — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Estrategia `clear_tool_uses_20250919`: borra primero los resultados de herramienta más antiguos y los sustituye por texto *placeholder*. Parámetros: `trigger` (por defecto 100.000 input tokens; tipos `input_tokens` o `tool_uses`), `keep` (por defecto 3 pares tool_use/result recientes), `clear_at_least` (mínimo de tokens a liberar; si no se alcanza, no se aplica; sirve para justificar la invalidación de caché), `exclude_tools` (nunca se borran), `clear_tool_inputs` (por defecto `false`; si `true` borra también los parámetros de la llamada) — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Estrategia `clear_thinking_20251015`: `keep` = `{"type":"thinking_turns","value":N}` o `"all"`; si se incluye sin `keep` vale 1. Si se omite, por defecto se conserva todo el thinking en Opus 4.5+, Sonnet 4.6+, Haiku 5.5+, Fable/Mythos. Si se combinan, `clear_thinking` debe ir primero en `edits` — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Interacción con caché: borrar tool results invalida el prefijo cacheado desde el punto de borrado; de ahí `clear_at_least`. La respuesta informa `context_management.applied_edits` con `cleared_tool_uses`, `cleared_thinking_turns` y `cleared_input_tokens`; `count_tokens` devuelve el recuento tras el borrado y `original_input_tokens` — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Memory tool (`memory_20250818`): al acercarse al umbral de borrado, Claude recibe un aviso automático para guardar información en archivos de memoria antes de que se borren los resultados — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Compactación en cliente del SDK (`compaction_control`, solo TS/Ruby `tool_runner`): obsoleta (eliminada del SDK de Python en v1.0). Sumaba `input + cache_creation + cache_read + output` tokens; umbral por defecto 100.000; extraía un bloque `<summary>`. Advertencia: herramientas de servidor como web search inflan `cache_read_input_tokens` y provocaban compactaciones prematuras — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)

**API: compactación en servidor**
- Dos modos: "on demand" (beta `compact-2026-09-04`, parámetro top-level `compaction`; tú decides cuándo, puede conservar turnos recientes literales y correr en segundo plano; es el recomendado) y "at a token threshold" (la API compacta dentro de la petición que alcanza el umbral) — [Compaction overview](https://platform.claude.com/docs/en/build-with-claude/compaction)
- Modo umbral: beta `compact-2026-01-12`, edit `compact_20260112` en `context_management.edits`. `trigger` por defecto `{"type":"input_tokens","value":150000}`, mínimo 50.000; `pause_after_compaction` (por defecto `false`, detiene con `stop_reason: "compaction"` para reinsertar turnos recientes); `instructions` sustituye por completo el prompt por defecto — [Compaction at a token threshold](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold)
- Prompt de resumen por defecto (literal): "You have written a partial transcript for the initial task above. Please write a summary of the transcript. The purpose of this summary is to provide continuity so you can continue to make progress towards solving the task in a future context, where the raw history above may not be accessible and will be replaced with this summary. Write down anything that would be helpful, including the state, next steps, learnings etc. You must wrap your summary in a <summary></summary> block." (la doc avisa de que varía por modelo) — [Compaction at a token threshold](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold)
- Se genera un bloque `{"type":"compaction","content":"..."}`; en peticiones posteriores la API descarta todo lo anterior al último bloque `compaction`. El thinking previo al bloque no se arrastra. Se pueden poner breakpoints de caché en el bloque. El uso se reporta en `usage.iterations` (entrada `compaction` aparte); los `input_tokens/output_tokens` de nivel superior excluyen la compactación; reaplicar un bloque existente no cuesta. El trigger se evalúa al inicio de cada iteración de muestreo, así que una petición con server tools puede compactar varias veces — [Compaction at a token threshold](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold)

**Números publicados (Anthropic)**
- 29 de septiembre de 2025: context editing + memory tool mejoró un 39 % sobre la línea base en una evaluación interna de búsqueda agéntica; context editing solo, un 29 %; en una evaluación de búsqueda web de 100 turnos, context editing redujo el consumo de tokens un 84 % y permitió completar flujos que antes fallaban por agotar el contexto — [Claude blog: Managing context](https://claude.com/blog/context-management)

**Claude Code**
- Auto-compacta al acercarse al límite; el resumen conserva las peticiones del usuario y los fragmentos de código clave, pero las instrucciones detalladas del inicio pueden perderse. Se puede guiar con una sección "Compact Instructions" en CLAUDE.md o con `/compact <foco>`. Si un solo archivo o salida rellena el contexto justo después de cada resumen, deja de auto-compactar tras unos intentos y muestra un error de *thrashing* — [How Claude Code works](https://code.claude.com/docs/en/how-claude-code-works)
- Qué sobrevive (tabla oficial): el system prompt y el output style siguen aplicándose; CLAUDE.md raíz, reglas sin scope, auto memory y el plan del plan mode se reinyectan desde disco; las descripciones de skills se reconstruyen (v2.1.304+); el git status se relee; las reglas con `paths:` y los CLAUDE.md anidados se recargan bajo demanda; re-lee hasta 5 archivos leídos o editados (los modificados más recientemente; los de más de 5.000 tokens vuelven solo como "Referenced file"); los cuerpos de skills invocadas se reinyectan con un tope de 5.000 tokens por skill y 25.000 en total, descartando primero las más antiguas; los comandos y subagentes en background siguen corriendo con un recordatorio; los hooks `SessionStart` con source `compact` se ejecutan — [Explore the context window](https://code.claude.com/docs/en/context-window)
- Controles: `/autocompact <tokens>` (p. ej. `500k`) fija la ventana de auto-compactación; `/rewind` → "Summarize from here / up to here" para compactación parcial; existe compactación por inactividad (`idleCompaction`); los umbrales por defecto dependen del modelo (tabla en model-config) — [Explore the context window](https://code.claude.com/docs/en/context-window)
- Microcompact (fuentes de terceros, no oficiales): corre antes de cada llamada, sin LLM, conserva los 5 resultados de herramienta más recientes y sustituye el resto por "[Old tool result content cleared]"; resumen de 9 secciones con *scratchpad* previo que luego se elimina (intent, conceptos técnicos, archivos, errores y fixes, todos los mensajes del usuario, tareas pendientes, trabajo actual…); restaura los 5 archivos recientes con un tope de 50K tokens. El análisis es del 2026-03-31 y se basa en código filtrado — [barazany.dev](https://barazany.dev/blog/claude-codes-compaction-engine)
- Otras fuentes de terceros describen un disparador temporal de microcompact (hueco de más de 60 min, cuando la caché ya ha expirado) y una variante con `cache_edits` que borra en servidor sin invalidar el prefijo cacheado; esto no está confirmado — [resumen de resultados; finisky](https://finisky.github.io/en/claude-code-context-compaction), [claudelog](https://www.claudelog.com/faqs/what-is-micro-compact)
- Issues de usuarios: el microcompact borra en silencio resultados de herramientas MCP que contenían "memoria" cargada por el usuario, y degrada en silencio el contexto en sesiones de 1M — [issue 57788 (espejo)](https://claudeissues.com/issue/57788-bug-microcompact-silently-clears-mcp-tool-returned-memory-breaking-user-memory-w), [issue 42542 (espejo)](https://claudeissues.com/issue/42542-bug-silent-context-degradation-tool-results-cleared-without-notification-on-1m-c)

### Inferences
- El diseño de Anthropic separa "poda barata y determinista" (context editing/microcompact) de "resumen caro" (compaction), y deja la memoria persistente como válvula para lo que se poda. Claude Code reconstruye el estado *desde disco* (CLAUDE.md, plan, archivos) en lugar de confiar en el resumen, con lo que el resumen solo tiene que cubrir la conversación.
- `clear_at_least` y el diseño de `cache_edits` muestran que el coste dominante de la poda es invalidar la caché de prompt, no la pérdida de información.

### Gaps
- No pude leer la tabla exacta de umbrales por modelo de Claude Code (la página model-config se truncó). Tampoco verifiqué en fuente primaria variables como `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`.
- El prompt literal del resumen de 9 secciones de Claude Code y las reglas del microcompact solo están en análisis de terceros basados en código filtrado; no hay doc oficial.
- No leí las subpáginas de compactación bajo demanda (keep-recent-turns, background), así que faltan sus parámetros exactos.

## 2. OpenAI Codex CLI y la compactación de la Responses API

### Takeaway
Codex dispara la auto-compactación al 90 % de la ventana (o antes, si se configura `model_auto_compact_token_limit`). Tiene compactación local (prompt de "handoff" corto más los mensajes de usuario recientes, hasta 20k tokens) y remota (Responses API, que devuelve un ítem `compaction` cifrado y opaco más los ítems retenidos, con un presupuesto de 64k para mensajes retenidos). La Responses API la expone tanto inline (`context_management: [{type:"compaction", compact_threshold}]`) como en el endpoint sin estado `/responses/compact`.

### Cited Findings
- Umbral por defecto: `auto_compact_token_limit() = min(config, context_window * 9 / 10)` — [openai_models.rs](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/openai_models.rs)
- Configuración: `model_auto_compact_token_limit`, `model_auto_compact_token_limit_scope`, `compact_prompt` (sustituye al prompt), y en el modo token-budget `auto_compact_fallback_prompt` / `auto_compact_fallback_buffer_tokens` — [config/mod.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/config/mod.rs)
- Prompt de compactación local (literal): "You are performing a CONTEXT CHECKPOINT COMPACTION. Create a handoff summary for another LLM that will resume the task. Include: Current progress and key decisions made; Important context, constraints, or user preferences; What remains to be done (clear next steps); Any critical data, examples, or references needed to continue. Be concise, structured, and focused on helping the next LLM seamlessly continue the work." — [templates/compact/prompt.md](https://github.com/openai/codex/blob/main/codex-rs/prompts/templates/compact/prompt.md)
- Prefijo con el que se reinyecta el resumen: "Another language model started to solve this problem and produced a summary of its thinking process. You also have access to the state of the tools that were used by that language model. Use this to build on the work that has already been done and avoid duplicating work…" — [summary_prefix.md](https://github.com/openai/codex/blob/main/codex-rs/prompts/templates/compact/summary_prefix.md)
- Lo literal: la nueva historia conserva los mensajes de usuario más recientes, recorridos hacia atrás y truncados hasta `COMPACT_USER_MESSAGE_MAX_TOKENS = 20_000`; todo lo demás (respuestas del asistente, llamadas y salidas de herramientas) se sustituye por el resumen — [compact.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact.rs)
- Compactación remota v2: presupuesto `RETAINED_MESSAGE_TOKEN_BUDGET = 64_000` para ítems retenidos; los ítems marcados con `retain_across_windows` y, con el feature `RetainClientToolOutputs`, las salidas de herramienta *client-authored* se retienen junto al resumen; existe compactación en background con fallback a foreground; máximo 2 reintentos de stream — [compact_remote_v2.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact_remote_v2.rs), [compact_retained_tool_outputs.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact_retained_tool_outputs.rs)
- Modo "token-budget": la compactación manual o inline *no resume*; instala una ventana de contexto nueva (`start_new_context_window`) y ejecuta los hooks PreCompact/PostCompact como si fuera una compactación — [compact_token_budget.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact_token_budget.rs)
- Responses API: con `context_management` + `compact_threshold` (ejemplo: 200000), al cruzarse el umbral el servidor compacta y emite el ítem de compactación en el mismo stream, sin necesidad de llamar a `/responses/compact`; con encadenado por array se pueden descartar los ítems previos al último ítem de compactación. `/responses/compact` es sin estado y compatible con ZDR: recibe la ventana completa y devuelve una ventana compactada (el ítem de compactación más ítems retenidos) que debe pasarse tal cual, sin podarla. El ítem es opaco/cifrado (`encrypted_content`). La página no documenta valores por defecto, modelos soportados ni números — [OpenAI compaction guide](https://developers.openai.com/api/docs/guides/compaction)

### Inferences
- Codex conserva literalmente la *voz del usuario* (hasta 20k o 64k tokens) y descarta casi todo lo demás, lo contrario de OpenCode y Claude Code, que conservan una *cola reciente* de la conversación completa.
- La compactación remota cifrada impide inspeccionar o auditar qué se perdió; es una caja negra.

### Gaps
- No encontré números publicados por OpenAI sobre ahorro o calidad de la compactación.
- No verifiqué el formato wire exacto del ítem `compaction` en la referencia de la API.

## 3. OpenCode (sst/opencode → anomalyco/opencode)

### Takeaway
El repositorio (ahora `anomalyco/opencode`, rama `dev`) reescribió la compactación en `packages/core/src/session/compaction.ts`. Por defecto reserva el 15 % de la ventana (mínimo 16k) y conserva 15k tokens recientes literales. Usa una plantilla Markdown estructurada con actualización incremental del checkpoint, degrada el transcript por niveles al resumir (recorta las salidas de herramientas a 2.000 caracteres, luego las elimina…) y opcionalmente precalcula el resumen en background. El "prune" clásico (proteger los últimos 40k tokens de salidas de herramientas y borrar el resto si así se liberan más de 20k) es de la versión 1.0 y no aparece en el núcleo nuevo.

### Cited Findings
- Valores por defecto: `{ auto: true, keep: 15_000, precompute: false }`. Config: `compaction.auto`, `compaction.keep.tokens`, `compaction.buffer` ("20%" = compactar al 80 %, o un número de tokens) — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts), [schema config/compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/schema/src/config/compaction.ts)
- Umbral: `ceiling = window − max(floor(window·0,15), 16_000)` si no hay buffer (`RESERVE_SHARE = 0.15`, `RESERVE_MIN = 16_000`). El código justifica el 15 % diciendo que un solo paso creció hasta ~22k tokens en el p99 de sesiones reales. Con ventana desconocida no se auto-compacta (se asume 200k solo para dimensionar la petición). `SUMMARY_OUTPUT_FLOOR = 32_000` — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Disparadores: `auto`, `overflow` (el proveedor rechazó el contexto por demasiado largo; los reintentos apuntan al 85/70/50/35 % del tamaño rechazado, `SHRINK_STEPS`) y `manual` (`/compact`) — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Poda del transcript que se envía al resumidor, por niveles aplicados por intercambio: 0 = entero; 1 = salidas de herramienta recortadas; 2 = salidas eliminadas y entradas recortadas; 3 = solo texto del usuario, recortado; 4 = omitido. Recorte `TRANSCRIPT_CLIP = 2_000` caracteres del principio y del final. Estimaciones: imagen 1.500 tokens, PDF 2.000 — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Precompute en background: arranca a `PRECOMPUTE_LEAD = 60_000` tokens del techo (escribir un resumen tarda 30–60 s y, una vez de cada 20, la conversación crece 25k o más en ese tiempo); solo mientras queden 30 s de vida de caché (TTL de 5 min); la cola literal junto al resumen precalculado puede ocupar como máximo el 40 % del presupuesto (`PRECOMPUTED_TAIL_SHARE`); tras 2 fallos se desactiva hasta la siguiente compactación — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Plantilla del resumen: `## Objective`, `## Requirements`, `## Decisions`, `## Work State` (Completed / Active / Blocked), `## Next Move`, `## Relevant Files` (máximo 15), `## Important Context`. Reglas: viñetas de una línea; preferir referencias a reexplicar; preservar exactos rutas, símbolos, comandos, cadenas de error, URLs e IDs; arrastrar solo las preguntas del usuario sin resolver, con su redacción exacta; preservar el estado del flujo (uncommitted/committed/pushed/merged); no mencionar la compactación. Excluye AGENTS.md y los detalles de entorno porque se reinyectan aparte — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Actualización incremental: "Update the existing checkpoint… Newer history always takes precedence…". Un comentario en el código dice que antes del PR #48058 (sep. 2026) los resúmenes guardaban casi todo (cada archivo tocado, changelogs por edición, AGENTS.md reexplicado y una sección "Additional Context" que crecía en cada actualización), y por eso hay una reescritura única de los checkpoints *legacy*. Si la respuesta no rellena la plantilla, se reenvía un *nudge* — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Compactación "native": si el modelo declara `compaction.type === "native"`, delega en el proveedor (p. ej., la ventana cifrada de OpenAI o Anthropic), que "estima como nada" localmente; existe un `packages/ai/src/protocols/utils/responses-compaction.ts` — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)
- Prune legacy (tag v1.0.0): recorre hacia atrás saltándose los 2 últimos turnos de usuario; acumula salidas de herramientas completadas; las que quedan más allá de `PRUNE_PROTECT = 40_000` tokens se marcan como `compacted` (salida borrada) solo si el total podado supera `PRUNE_MINIMUM = 20_000`; se detiene en un resumen previo; se desactiva con `OPENCODE_DISABLE_PRUNE`. Overflow = `tokens > context − min(limit.output, OUTPUT_TOKEN_MAX)` — [compaction.ts v1.0.0](https://github.com/sst/opencode/blob/v1.0.0/packages/opencode/src/session/compaction.ts)

### Inferences
- OpenCode es el ejemplo de código abierto más detallado de un diseño consciente de la caché: el margen del 15 % existe para que el paso que cruza el umbral aún se envíe completo y reutilice la caché, y el precompute se condiciona al TTL de la caché.
- La experiencia de OpenCode (resúmenes que crecen sin límite con actualizaciones "preserve-first") es un modo de fallo a tener en cuenta en cualquier diseño de resumen incremental.

### Gaps
- No confirmé si el núcleo nuevo mantiene algún "prune" de salidas de herramientas fuera del transcript del resumidor (no encontré `prune` en `history.ts` ni en `to-llm-message.ts`).
- No hay métricas publicadas de OpenCode, salvo las cifras internas citadas en los comentarios (p99 de 22k por paso; 25k en 1/20).

## 4. Otros: OpenHands, Aider, Gemini CLI, Cline/Roo, Goose, Amp, Cursor

### Takeaway
Todos repiten el patrón "conservar el inicio (system prompt + primera petición) + resumen estructurado del medio + cola reciente literal", con un disparo entre el 50 % (Gemini CLI) y el 80–100 % de la ventana. La poda de salidas de herramientas antiguas suele hacerse antes o durante el resumen (Gemini: presupuesto de 50k y truncado a las últimas 30 líneas, volcando el resto a un archivo).

### Cited Findings
**OpenHands (software-agent-sdk)**
- `LLMSummarizingCondenser` (por defecto en el SDK, subclase de `RollingCondenser`): `max_size=240` eventos, `keep_first=2` (nunca se resumen), `max_tokens` opcional (acotado al límite de entrada del LLM), `minimum_progress=0.1`, *hard context reset* con 5 reintentos y escala 0,8. Valida que `keep_first < max_size//2`; la cola conserva aproximadamente `max_size//2 − keep_first − 1` eventos. En el SDK actual solo quedan `LLMSummarizingCondenser`, `NoOp` y `Pipeline` (los ObservationMasking, AmortizedForgetting, LLMAttention, etc. eran del repo OpenHands legacy, ya no presentes en esa ruta) — [llm_summarizing_condenser.py](https://github.com/OpenHands/software-agent-sdk/blob/main/openhands-sdk/openhands/sdk/context/condenser/llm_summarizing_condenser.py)
- Prompt: secciones `USER_CONTEXT`, `TASK_TRACKING` (preservar IDs de tareas), `COMPLETED`, `PENDING`, `CURRENT_STATE` y, para código, `CODE_STATE`, `TESTS`, `CHANGES`, `DEPS`, `VERSION_CONTROL_STATUS`; recibe también los resúmenes previos — [summarizing_system.j2](https://github.com/OpenHands/software-agent-sdk/blob/main/openhands-sdk/openhands/sdk/context/condenser/prompts/summarizing_system.j2)
- Números: coste por turno hasta 2 veces menor (se estabiliza por debajo de la mitad); en un subconjunto de SWE-bench Verified resuelve el 54 % frente al 53 % de la línea base; menos dinero, tokens y tiempo, pero más turnos; escalado lineal frente a cuadrático (teórico) — [OpenHands blog](https://openhands.dev/blog/openhands-context-condensensation-for-more-efficient-ai-agents), [SDK docs](https://docs.openhands.dev/sdk/guides/context-condenser)

**Aider**
- `ChatSummary(max_tokens=1024)`: si el historial supera el límite, divide en cabeza y cola (la cola ocupa hasta la mitad de `max_tokens` y la cabeza termina en un mensaje del asistente), resume la cabeza y recursa hasta una profundidad de 3 (`min_split=4`) — [history.py](https://github.com/Aider-AI/aider/blob/main/aider/history.py)
- Prompt: "*Briefly* summarize this partial conversation about programming. Include less detail about older parts and more detail about the most recent messages… MUST include the function names, libraries, packages… MUST include the filenames… MUST NOT include fenced code blocks… Write *as* the user… Start the summary with 'I asked you…'" — [prompts.py](https://github.com/Aider-AI/aider/blob/main/aider/prompts.py)
- Nota: Aider no guarda las salidas de herramientas en el historial; el contexto de código lo aporta el *repo map*, regenerado en cada turno.

**Gemini CLI**
- `DEFAULT_COMPRESSION_TOKEN_THRESHOLD = 0.5` (comprime al 50 % del límite), conserva el 30 % más reciente (`COMPRESSION_PRESERVE_THRESHOLD = 0.3`) y protege los 3 turnos recientes — [chatCompressionService.ts](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts)
- Poda de herramientas con "presupuesto inverso": de lo más nuevo a lo más viejo, las salidas de función se conservan íntegras hasta `COMPRESSION_FUNCTION_RESPONSE_TOKEN_BUDGET = 50_000`; las más antiguas y grandes se truncan a sus últimas 30 líneas y se guardan en un archivo temporal. También colapsa respuestas a 2 KB cuando el historial supera los 256 KB — [chatCompressionService.ts](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts)
- Resumen como XML `<state_snapshot>` con `overall_goal`, `active_constraints`, `key_knowledge`, `artifact_trail`, `file_system_state`, `recent_actions` y `task_state`; razona primero en un `<scratchpad>`; integra el snapshot previo si existe; y hace una *segunda pasada de autocrítica* ("Did you omit any specific technical details, file paths, tool results, or user constraints…? generate a FINAL, improved <state_snapshot>") — [snippets.ts](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/prompts/snippets.ts), [chatCompressionService.ts](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts)

**Roo Code / Cline**
- Roo "Intelligent Context Condensing": activado por defecto; umbral configurable con un slider (por defecto 100 %); prompt personalizable; botón manual; preserva los slash commands del primer mensaje; muestra tokens antes/después y coste — [Roo docs](https://github.com/RooCodeInc/Roo-Code/blob/main/apps/docs/docs/features/intelligent-context-condensing.mdx)
- Cline tiene `/condense` y un coordinador de compactación vía SDK (`FALLBACK_MANUAL_COMPACTION_MAX_INPUT_TOKENS = 64_000`) — [sdk-compaction.ts](https://github.com/cline/cline/blob/main/apps/vscode/src/sdk/sdk-compaction.ts)

**Goose**
- Crate `goose-context-management`: resume el historial a *un único mensaje*; `DEFAULT_COMPACTION_THRESHOLD = 0.8` — [README](https://github.com/block/goose/blob/main/crates/goose-context-management/README.md), [lib.rs](https://github.com/block/goose/blob/main/crates/goose-context-management/src/lib.rs)

**Amp**
- Amp eliminó la compactación y la sustituyó por "Handoff" (nuevo hilo con un prompt generado a partir del objetivo + lista de archivos), argumentando que la compactación fomenta hilos largos con "resúmenes sobre resúmenes" — [Amp: Handoff (No More Compaction)](https://ampcode.com/news/handoff)
- Según una página agregadora de release notes, Amp 2026.05.06 reintrodujo la compactación automática al 90 % y retiró Handoff. Es una fuente secundaria con fechas inconsistentes; no está verificado — [havoptic](https://www.havoptic.com/r/amp-neo)

**Cursor**
- No encontré documentación primaria fiable sobre su mecanismo de resumen.

### Inferences
- Patrones recurrentes: (1) proteger la cabeza (system/primer mensaje) y la cola (N turnos o tokens recientes); (2) un resumen con plantilla fija (objetivo, restricciones, decisiones, estado completado/pendiente, archivos, siguiente paso); (3) resumen incremental que integra el checkpoint previo; (4) poda de salidas de herramientas antiguas antes de resumir, sin LLM; (5) reinyectar desde fuente (disco/config) en vez de resumir instrucciones; (6) protecciones contra bucles (Claude Code *thrashing*, OpenCode `SHRINK_STEPS` y límite de fallos).
- Los umbrales van del 50 % (Gemini) al 80 % (Goose), el 85 % (OpenCode), el 90 % (Codex, Amp) y el ~100 % (Roo por defecto). Compactar antes da contexto más limpio a costa de más resúmenes.

### Gaps
- Cursor: sin fuentes primarias.
- No leí el prompt de Goose ni el de Cline.

## 5. Mediciones publicadas (tokens, coste, éxito)

### Takeaway
Hay muy pocas mediciones públicas. Las de mayor peso son las de Anthropic (context editing: −84 % de tokens, +29 % de rendimiento; con memoria, +39 %) y OpenHands (−50 % de coste por turno, 54 % frente a 53 % en SWE-bench Verified). OpenAI, OpenCode, Gemini CLI, Codex, Cline/Roo y Goose no publican benchmarks de su compactación.

### Cited Findings
- Anthropic: +39 % (memory + context editing), +29 % (solo context editing) y −84 % de tokens en búsqueda web de 100 turnos — [Claude blog](https://claude.com/blog/context-management)
- OpenHands: hasta 2 veces menos coste por turno; 54 % frente a 53 % en un subconjunto de SWE-bench Verified; más turnos — [OpenHands blog](https://openhands.dev/blog/openhands-context-condensensation-for-more-efficient-ai-agents)
- OpenCode (telemetría interna citada en el código, no un benchmark): pasos de hasta ~22k tokens en el p99; crecimiento de 25k o más en 1 de cada 20 ventanas de 30–60 s — [compaction.ts](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/session/compaction.ts)

### Inferences
- Las cifras de Anthropic son de evaluaciones internas de *búsqueda agéntica*, no de código. Las de OpenHands sugieren que el resumen ahorra coste sin perder éxito en código, pero con una muestra pequeña (un subconjunto).

### Gaps
- No hay cifras de OpenAI sobre `/responses/compact` ni sobre los ítems cifrados.
- No hay estudios públicos de la calidad tras múltiples compactaciones encadenadas (el "resumen de resúmenes"), salvo argumentos cualitativos (Amp, el comentario de OpenCode sobre el PR #48058).
