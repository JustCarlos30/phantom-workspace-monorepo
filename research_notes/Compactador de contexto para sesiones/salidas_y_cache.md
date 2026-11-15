# Reducción de tokens en salidas de herramientas y su interacción con el prompt caching (estado a noviembre de 2026)

Notas consultadas el 2026-11-14. Precios verificados ese día en las páginas oficiales enlazadas. Notación de costes: `p` = precio base de input por MTok; `r` = multiplicador de lectura de caché; `w` = multiplicador de escritura de caché; `o` = multiplicador de output respecto al input (5× en Anthropic).

## 1. Dónde se acumulan los tokens en sesiones largas de agentes de código

### Takeaway
En agentes de código, las observaciones (salidas de herramientas: lecturas de ficheros, salidas de tests y comandos) son la mayor parte del contexto, típicamente entre el 70 y el 85 %. Como el historial completo se reenvía en cada turno, el coste lo dominan los tokens de input, y sobre todo las lecturas de caché, no el razonamiento ni el texto. El objetivo natural del compactador son las salidas de herramientas antiguas.

### Cited Findings
- En SWE-agent, las observaciones son aprox. el **84 %** de los tokens de un turno medio (experimentos preliminares en SWE-bench Lite-50) — [Lindenbauer et al., "The Complexity Trap", arXiv 2508.21433v3](https://arxiv.org/html/2508.21433v3)
- En un bucle ReAct de terminal, las observaciones (contenido de ficheros, salida de comandos) suelen consumir el **70–80 %** del presupuesto de tokens. Una sola suite de tests larga puede ocupar unos **30 000 tokens** en una llamada — [Building AI Coding Agents for the Terminal, arXiv 2603.05344](https://arxiv.org/html/2603.05344v1) (dato tomado del snippet de búsqueda; no leí el texto completo)
- Las operaciones de lectura de ficheros supondrían ~**76 %** del consumo de tokens (Mini-SWE-Agent + Claude Sonnet 4.5, SWE-bench Verified). El dato aparece en el snippet de búsqueda; el abstract de [SWE-Pruner, arXiv 2601.16746](https://arxiv.org/abs/2601.16746) no lo menciona y no pude verificarlo en el PDF.
- En un ejemplo de perfilado con la herramienta ctxlens, los tool results ocupaban ~**49,7 %** del contexto. La herramienta también señala lecturas duplicadas, resultados sobredimensionados y salidas obsoletas — [DEV Community, "Profiling an AI agent's context window"](https://dev.to/royalpinto007/profiling-an-ai-agents-context-window-where-the-tokens-actually-go-422o) (práctico, un solo caso)
- Estudio con OpenHands sobre SWE-bench Verified (8 modelos, 500 problemas × 4 runs):
  - El coste lo dominan los tokens de input, no los de output.
  - En Sonnet 4.5, las **lecturas de caché son la categoría más grande en volumen y en dólares en todas las fases**, aunque el output cuesta unas 80× más por token.
  - Los picos de coste vienen de acciones que meten contenido nuevo (ver ficheros, ejecutar tests). Los turnos dominados por output son los de razonamiento y edición.
  - El mismo problema con el mismo modelo puede variar hasta 30× en tokens totales. Los modelos subestiman sistemáticamente su consumo de input.
  - Fuente: [Bai et al., "How Do AI Agents Spend Your Money?", arXiv 2604.22750v2, abr 2026](https://arxiv.org/html/2604.22750v2)
- Manus: ratio input:output medio de **~100:1** y ~50 llamadas a herramientas por tarea — [Manus, "Context Engineering for AI Agents", 18 jul 2025](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Un tool result, una vez en la trayectoria, se repite en todos los turnos siguientes salvo que el sistema lo edite o lo resuma — [Augment Code, AI coding cost analysis](https://www.augmentcode.com/guides/ai-coding-cost-analysis-agent-token-spend)

### Inferences
- Sin compactación, el coste acumulado es cuadrático en el número de turnos. Con contexto inicial `C0` y crecimiento `Δ` por turno, el coste total de T turnos es ≈ `r·p·(C0·T + Δ·T²/2)` + escrituras `w·p·Δ·T`. Compactar acota `C` y convierte ese término en lineal.
- Como las lecturas de caché dominan el gasto, cada token que se elimina pronto se ahorra `r·p` en **cada** turno restante. Eliminar tokens grandes y antiguos (lecturas de ficheros, logs de tests) es lo que más rinde.

### Gaps
- No encontré un desglose publicado y fiable para Claude Code o Codex con trazas reales (tool results vs. thinking vs. texto). El dato de ctxlens es de un solo caso.
- No hay cifras publicadas sobre qué fracción del contexto son relecturas del mismo fichero.

## 2. Patrones de reducción de salidas de herramientas

### Takeaway
Lo más barato y más probado es la eliminación determinista de observaciones antiguas (observation masking o tool-result clearing con placeholder). Rinde igual o mejor que resumir con un LLM y cuesta la mitad. Encima de eso se apilan tres capas: filtrado en origen de la salida de comandos, compresión restaurable (dejar ruta o handle, quitar contenido) y resúmenes LLM solo en lotes grandes.

### Cited Findings
- **Observation masking vs. resumen LLM** (SWE-agent/OpenHands, SWE-bench Verified):
  - Masking sustituye las observaciones antiguas por un placeholder y conserva razonamiento y acciones, con una ventana M = 10 turnos.
  - Coste por instancia con Qwen3-Coder 480B: $1,29 sin gestión, **$0,61 con masking** y $0,64 con resumen. Masking además mejora el solve rate en 2,6 pp.
  - El resumen LLM no supera de forma consistente al masking y alarga las trayectorias: con Qwen3-Coder, ~15 % más largas que sin gestión y ~13 % más que con masking. Con Gemini 2.5 Flash: 52 turnos con resumen, 44 con masking, 50 sin gestión.
  - Las llamadas de resumen fueron hasta el **7,2 %** del coste. Como cada una procesa una secuencia única, **casi nunca aciertan en caché**.
  - El híbrido (masking siempre más resumen con N = 43, M = 10) ahorra un 7 % más que masking y un 11 % más que resumen. Con N = 21 perdía eficiencia por invalidaciones de KV-cache y sobrecoste de invocación.
  - Fuentes: [arXiv 2508.21433v3](https://arxiv.org/html/2508.21433v3); [JetBrains Research blog, dic 2025](https://blog.jetbrains.com/research/2025/12/efficient-context-management/)
- **Anthropic tool-result clearing** (`clear_tool_uses_20250919`):
  - Sustituye los tool results antiguos por un placeholder, empezando por los más viejos.
  - Valores por defecto: `trigger` = 100 000 input tokens, `keep` = 3 pares tool use/result.
  - Parámetros: `clear_at_least` (mínimo de tokens a liberar; si no se alcanza, no se aplica), `exclude_tools` y `clear_tool_inputs`.
  - La doc avisa explícitamente de que cada limpieza invalida el prefijo cacheado y genera costes de escritura, así que conviene liberar lo bastante para que compense.
  - Fuente: [Context editing docs](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- **Resultados de Anthropic con context editing** (evaluaciones internas): en una evaluación de búsqueda web de 100 turnos, context editing permitió completar flujos que fallaban por agotar el contexto y redujo el consumo de tokens un **84 %**. En búsqueda agéntica mejoró el rendimiento un 29 % (39 % combinado con la memory tool) — [Anthropic, "Managing context on the Claude Developer Platform"](https://www.anthropic.com/news/context-management). Algunas fuentes secundarias atribuyen el 84 % a la combinación con la memory tool; el texto oficial apunta a context editing solo.
- Anthropic describe el tool-result clearing como "una de las formas de compactación más seguras y ligeras". Claude Code, al compactar, resume el historial y conserva los **5 ficheros accedidos más recientemente** — [Anthropic, "Effective context engineering for AI agents", 29 sep 2025](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- **Compresión restaurable** (Manus):
  - Se puede quitar el contenido de una web si se conserva la URL, o el de un documento si se conserva su ruta. El sistema de ficheros funciona como memoria ilimitada.
  - Mantener los errores y stack traces en contexto ayuda a no repetir fallos.
  - Recitar un todo.md contrarresta la deriva de objetivos.
  - Fuente: [Manus blog](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- **Just-in-time retrieval**: guardar identificadores ligeros (rutas, queries, enlaces) y cargar los datos bajo demanda con head/tail. Los subagentes devuelven resúmenes de 1 000–2 000 tokens — [Anthropic engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- **Filtrado de salida de comandos (rtk, "Rust Token Killer")**:
  - Es un proxy CLI que, mediante un hook PreToolUse, filtra boilerplate y barras de progreso antes de que la salida llegue al modelo.
  - Afirma una reducción del 60–90 %; ejemplo: una sesión de 30 min de Claude Code pasa de ~118k a ~23,9k tokens. Cuenta tokens como bytes/4, así que las cifras absolutas son aproximadas.
  - Función "tee": si el comando falla (exit ≠ 0), guarda la salida completa en un fichero para que el agente la lea.
  - Fuente: [github.com/rtk-ai/rtk](https://github.com/rtk-ai/rtk) (cifras del propio proyecto, no auditadas)
- **Poda aprendida (SWE-Pruner)**: un "skimmer" de 0,6B parámetros selecciona líneas relevantes según un objetivo que formula el agente. Logra un 23–54 % menos de tokens en SWE-bench Verified con éxito igual o mejor, y hasta 14,84× de compresión en tareas single-turn — [arXiv 2601.16746](https://arxiv.org/abs/2601.16746)

### Inferences
Orden de implementación recomendado, de más barato a más caro:
1. **Filtro en origen**: head/tail de salidas largas con un umbral (por ejemplo, unos 2–4k tokens) y volcado completo a fichero con handle, como hace el "tee" de rtk. Para tests, resumen estructurado: conteos y solo los fallos con su traceback. Esto no rompe la caché porque se aplica antes de entrar en el contexto.
2. **Deduplicación y "superseded"**: cuando se relee o se edita un fichero, la versión antigua pasa a ser un marcador del tipo "[contenido de X sustituido; ver lectura en turno N]". Rompe la caché desde ese punto, así que conviene aplicarlo en lote (ver sección 3).
3. **Masking por ventana**: conservar intactas las últimas K observaciones (Anthropic: 3; JetBrains: 10 turnos) y dejar placeholder con la ruta o el comando en las anteriores. Conservar siempre los errores o fallos recientes, siguiendo a Manus.
4. **Resumen LLM** solo cuando el contexto sin observaciones siga siendo grande, y en lotes grandes (N ≈ 40 turnos en el híbrido de JetBrains).

### Gaps
- No hay mediciones públicas independientes del ahorro por deduplicación de relecturas ni de los marcadores "superseded".
- Las cifras de rtk son autodeclaradas. No encontré evaluaciones del impacto en la tasa de éxito de filtrar la salida de comandos.

## 3. Interacción con el prompt caching: precios, TTL, colocación de fronteras y break-even

### Takeaway
Compactar reescribe el contexto desde el punto de corte. Pagas una escritura (`w ≈ 1,25×`) de todo lo que queda detrás del corte y, si hay resumen, su output (`5×`). A cambio ahorras `r·p·R` por turno, siendo R los tokens eliminados. Con lecturas de caché muy baratas (0,05× o 0,025× en los modelos de 2026), el break-even se aleja mucho. Las reglas que salen de la matemática:
- Cortar lo más tarde posible en el prefijo.
- Eliminar mucho de golpe.
- Mantener corto el resumen.
- Aprovechar los momentos en que la caché ya ha expirado.

### Cited Findings: precios y TTL (verificados el 2026-11-14)
- **Anthropic** ([Prompt caching docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)):
  - Multiplicadores: escritura 5 min = **1,25×**, escritura 1 h = **2×**, lectura = **0,1×** por defecto. Excepciones: **0,05×** en Opus 5.5 y Sonnet 5.5; **0,025×** en Fable/Mythos 5.1 y 5.2.
  - El TTL se renueva gratis con cada hit y se mide desde el **inicio** de la request, así que el tiempo de generación cuenta.
  - Hasta **4 breakpoints** explícitos. Las escrituras solo ocurren en breakpoints.
  - Ventana de búsqueda hacia atrás: **20 posiciones**. Varios tool_use o tool_result consecutivos cuentan como una sola posición.
  - El modo automático mueve el breakpoint al último bloque y consume 1 de los 4 slots.
  - Orden de invalidación: tools → system → messages. Cambiar definiciones de herramientas invalida todo; tool_choice o añadir/quitar imágenes invalida messages.
  - Mínimo cacheable: 512 tokens en los modelos 5.x.
  - Precios USD/MTok (input / escritura 5m / escritura 1h / lectura / output):

    | Modelo | Input | Escritura 5m | Escritura 1h | Lectura | Output |
    |---|---|---|---|---|---|
    | Opus 5.5 | 4 | 5 | 8 | 0,20 | 20 |
    | Sonnet 5.5 | 2 | 2,50 | 4 | 0,10 | 10 |
    | Sonnet 4.6 | 3 | 3,75 | 6 | 0,30 | 15 |
    | Fable 5.2 | 8 | 10 | 16 | 0,20 | 40 |
    | Haiku 5.5 (≤100K) | 0,10 | — | — | 0,01 | 0,50 |
    | Haiku 5.5 (>100K) | 0,50 | — | — | 0,05 | 2,50 |

    Haiku 5.5 tiene un **tramo 5× más caro por encima de 100K de prompt**. Los multiplicadores de caché se acumulan con los descuentos de Batch.
- **OpenAI** ([Prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching)):
  - GPT-5.6 y posteriores: lectura **0,1×** (0,05× en GPT-6.1 Sol/Terra).
  - **Nuevo recargo de escritura**: 1,25× con TTL `"30m"` (por defecto) y 2,5× con `"12h"`.
  - Mínimo de 1 024 tokens visibles.
  - Modelos anteriores: sin recargo de escritura. Retención `in_memory` (~5–10 min de inactividad, hasta 1 h) o `24h`. `prompt_cache_key` influye en el enrutado (~15 req/min por clave).
- **Google Gemini** ([Pricing](https://aistudio.google.com/docs/pricing); [Caching](https://aistudio.google.com/docs/caching)):
  - Caché implícita activada por defecto desde 2.5. En Gemini 4 solo hay caché implícita (la explícita no está soportada).
  - Precios de tokens cacheados:
    - Gemini 4 Carbon/Argon: input $2, caché $0,10 (0,05×) hasta el 30-nov-2026; desde el 1-dic-2026, $4 / $0,20.
    - Gemini 3.8/3.6 Flash: input $0,75, caché $0,075 (0,1×), almacenamiento $0,50/MTok·h, precios que se duplican el 1-ene-2027.
    - Gemini 3.1 Pro Preview: input $2 / caché $0,20 por debajo de 200K, y $4 / $0,40 por encima; almacenamiento $4,50/MTok·h.
  - Mínimo de 4 096 tokens en Gemini 3.x/4.
  - La página de caching no documenta el TTL por defecto.

### Cited Findings: compactación nativa y caché (Anthropic)
- **Compactación por umbral** (`compact_20260112`) ([docs](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold)):
  - `trigger` por defecto = **150 000** input tokens, con un mínimo de **50 000**.
  - Requiere un paso de muestreo extra que se factura aparte en `usage.iterations`. Ejemplo de la doc: compaction 180k in / 3,5k out, seguido de message 23k in / 1k out.
  - La doc recomienda poner `cache_control` en el bloque de compaction y un breakpoint al final del system prompt. Así, cuando se compacta, el system sigue cacheado y **solo se escribe el resumen nuevo**.
- **Compactación on-demand** (beta `compact-2026-09-04`) ([overview](https://platform.claude.com/docs/en/build-with-claude/compaction)): admite conservar los turnos recientes literalmente y compactar **en segundo plano** mientras el trabajo sigue.
- Thinking: conservar el thinking preserva la caché, y limpiarlo invalida desde ese punto — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Manus considera la tasa de aciertos de KV-cache "la métrica más importante" de un agente en producción. Recomienda contexto append-only, serialización determinista y enmascarar herramientas en vez de quitarlas — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)

### Fórmula de break-even (derivación propia a partir de los precios citados)
Definiciones:
- `C`: contexto actual.
- `P`: prefijo estable (tools + system) que **sigue cacheado** tras compactar.
- `R`: tokens eliminados.
- `S`: tokens del resumen (0 si es masking o clearing puro).
- `K`: tokens que se conservan literalmente después del punto de corte.
- Contexto nuevo: `C' = C − R = P + S + K`.

**Coste único** de compactar en el turno N, en "tokens equivalentes de input":
```
U = r·C_s            (la llamada de resumen lee el contexto; ≈ r·C si reutiliza la caché, ≈1·C si no)
  + o·S              (output del resumen; o = 5 en Anthropic)
  + w·(S + K)        (reescritura de todo lo posterior al corte; w = 1,25)
```
**Ahorro por turno posterior**: `A = r·R`. Ignoro la diferencia en el crecimiento futuro, que es idéntico en ambas ramas.

**Turnos para amortizar**: `T* = U / (r·R)`. Compactar compensa en coste si se esperan más de T* turnos antes de que acabe la sesión o expire la caché.

Ejemplos (C = 150k, P = 15k, S = 5k, K = 20k ⇒ R = 110k; la llamada de resumen reutiliza la caché):

| Modelo (r) | U (tok-eq) | A por turno | T* |
|---|---|---|---|
| Sonnet 4.6 / Haiku 4.5 (r = 0,1) | 15k + 25k + 31,25k = 71,25k | 11k | **≈ 6,5 turnos** |
| Opus 5.5 / Sonnet 5.5 (r = 0,05) | 7,5k + 25k + 31,25k = 63,75k | 5,5k | **≈ 11,6 turnos** (≈ $0,26 de coste único con Opus 5.5) |
| Fable 5.2 (r = 0,025) | 60k | 2,75k | **≈ 22 turnos** |

**Clearing puro de tool results antiguos** (S = 0): el corte cae pronto en el historial, así que K es casi todo lo que queda.
- C = 150k, P = 15k, se borran R = 60k ⇒ K = 75k.
- U = w·K = 93,75k.
- T* = 93,75k / (r·60k): **≈ 15,6 turnos con r = 0,1** y **≈ 31 turnos con r = 0,05**.

Consecuencia: el clearing "barato" no es gratis con caché, porque la reescritura de lo que hay detrás del corte domina. De ahí el `clear_at_least` de Anthropic.

**Cuando la caché ya está fría** (pausa mayor que el TTL: 5 min en Anthropic por defecto, 30 min en OpenAI GPT-5.6+):
- La siguiente request reescribe todo el contexto de todas formas: `w·C`.
- Hacer masking o clearing en ese momento cuesta `w·C' < w·C`, así que **ahorra desde el primer turno** (T* ≤ 0).
- Un resumen LLM en frío cuesta `C` sin caché + `o·S` + `w·(P+S+K)`, frente a `w·C` sin compactar. Con los números anteriores: 150k + 25k + 50k = 225k frente a 187,5k. Se amortiza en ~3,4 turnos con r = 0,1.

**Tramos de contexto largo**: Haiku 5.5 cobra 5× por encima de 100K y Gemini 3.1 Pro 2× por encima de 200K. Cruzar el umbral cambia `p` para todo el prompt, así que mantenerse por debajo suele dominar cualquier otra consideración.

### Inferences: diseño de fronteras de caché
- **Ordenar el contexto como [tools + system (breakpoint 1)] [bloque resumen/compaction (breakpoint 2)] [historial append-only] [cola (breakpoint automático)]**. Al compactar solo se reescriben el resumen y la cola. Es lo que recomienda la doc de Anthropic.
- **Compactar en lotes grandes y poco frecuentes, no turno a turno.** U tiene un componente fijo (la reescritura). Con las lecturas a 0,05× hace falta eliminar mucho (`R ≫ K`) para amortizar. Esto concuerda con el híbrido de JetBrains, que empeoró con N = 21 frente a N = 43.
- **Mover el punto de corte lo más tarde posible.** Si se marca "superseded" una lectura antigua, se rompe la caché desde ese turno. Es mejor acumular marcas pendientes y aplicarlas todas a la vez cuando el ahorro `r·R·(turnos restantes)` supere `w·K`.
- **Aprovechar los momentos fríos**: tras una pausa mayor que el TTL, antes de reanudar una sesión, o al cambiar de modelo, tools o tool_choice (que invalidan de todos modos). Esos son los instantes óptimos para aplicar toda la poda determinista pendiente.
- **Resumen corto y, si se puede, en segundo plano.** `o·S` suele ser el mayor término de U: con S = 5k cuesta lo mismo que leer 500k tokens cacheados a 0,05×. Usar un modelo barato para resumir evita el 5× del modelo grande, pero lee C sin caché. Con Haiku 5.5 a $0,10 (≤100K), puede compensar si C < 100K.
- **Respetar la ventana de 20 posiciones**: en turnos agénticos largos, pon un breakpoint intermedio para que el sistema encuentre la escritura previa.
- **TTL de 1 h (2×) solo si hay pausas entre 5 y 60 min.** Cada hit renueva el TTL, así que en una sesión activa basta con 5 min.

### Gaps
- No hay datos publicados sobre la tasa real de aciertos de caché tras compactar en Claude Code o Codex.
- La doc de Gemini no indica el TTL de la caché implícita.
- No verifiqué precios en Vertex/Bedrock.

## 4. Disparadores (triggers)

### Takeaway
Los valores publicados son umbrales fijos de tokens: Anthropic usa 100k para clearing y 150k (mínimo 50k) para compactación; JetBrains usa una ventana de 10 turnos. No encontré "umbrales óptimos" publicados más allá de esos valores por defecto y ablaciones puntuales. Lo racional es un trigger por coste, acotado por un techo de calidad.

### Cited Findings
- Clearing de Anthropic: `trigger` por defecto de 100 000 input tokens (también admite número de tool uses), `keep` = 3 y `clear_at_least` opcional — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Compactación de Anthropic: por defecto 150 000, mínimo 50 000. La antigua compactación del SDK (deprecada) usaba 100 000 contando input + caché + output. La doc avisa de que herramientas server-side como web search inflan las lecturas de caché y provocan compactaciones prematuras — [Compaction threshold](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold); [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- JetBrains: la ventana M = 10 fue la mejor para SWE-agent. El resumen se lanza con N = 21 turnos (el primero tras 31 turnos) y el híbrido rinde mejor con N = 43 — [arXiv 2508.21433v3](https://arxiv.org/html/2508.21433v3)
- Anthropic justifica compactar también por calidad, porque "la calidad de respuesta se degrada a medida que la conversación crece" — [Compaction overview](https://platform.claude.com/docs/en/build-with-claude/compaction)

### Inferences
Trigger propuesto, que combina tres condiciones:
- **(a) Coste**: compactar cuando `r·R·T_rest > U`, con `T_rest` estimado. Los modelos subestiman sus tokens, así que conviene usar una media histórica por tipo de tarea.
- **(b) Techo de calidad o precio**: compactar siempre antes de cruzar un tramo de contexto largo (100K en Haiku 5.5, 200K en Gemini 3.1 Pro) o un límite de longitud efectiva (sección 5).
- **(c) Oportunidad**: aplicar toda la poda determinista en cuanto la caché esté fría.

Usar como trigger un porcentaje fijo de la ventana nominal ignora los tres factores.

### Gaps
- No encontré estudios que comparen triggers por porcentaje de ventana, por presupuesto o por coste, ni umbrales óptimos validados para agentes de código más allá de los defaults.

## 5. Degradación en contexto largo como argumento de calidad

### Takeaway
La longitud de contexto efectiva queda muy por debajo de la nominal. Distractores y contexto irrelevante empeoran el rendimiento aunque la tarea sea trivial. Compactar mejora la calidad además del coste, como muestra el masking de JetBrains, que subió el solve rate.

### Cited Findings
- **Chroma "Context Rot"** (14 jul 2025, 18 modelos, entre ellos Claude Opus 4/Sonnet 4, o3, GPT-4.1, Gemini 2.5 Pro y Qwen3):
  - El rendimiento se vuelve "cada vez menos fiable" al crecer el input, y cae más cuanto menor es la similitud entre pregunta y aguja.
  - Un solo distractor ya degrada el rendimiento, y cuatro lo degradan más.
  - Paradójicamente, los haystacks barajados rinden mejor que los coherentes.
  - En LongMemEval, todos los modelos rinden significativamente mejor con el prompt enfocado (~300 tokens) que con el completo (~113k). La mayor brecha la muestra Claude, por abstenciones.
  - Incluso copiar palabras repetidas se degrada con la longitud.
  - Fuente: [Chroma research](https://www.trychroma.com/research/context-rot)
- **NoLiMa** (ICML 2025): de 13 LLMs con ventana declarada ≥128K, **11 caen por debajo del 50 % de su línea base a 32K**. GPT-4o pasa del 99,3 % al 69,7 %. La longitud efectiva se define como el ≥85 % de la base; la de Llama 3.1 8B es solo 1K — [PMLR v267](https://proceedings.mlr.press/v267/modarressi25a.html); [HF dataset](https://huggingface.co/datasets/amodaresi/NoLiMa)
- **RULER** (NVIDIA): todos los modelos declaraban ≥32K, pero **solo la mitad** supera el umbral de calidad (85,6 %) a 32K, y casi todos caen por debajo antes de su longitud declarada — [arXiv 2404.06654](https://arxiv.org/html/2404.06654v3); [leaderboard](https://github.com/nvidia/RULER)
- **Lost in the middle**: la información en mitad del contexto se usa peor que la del principio o el final (curva en U) — [Liu et al., arXiv 2307.03172](https://arxiv.org/abs/2307.03172)
- Anthropic habla de un "presupuesto de atención" que "cada token nuevo agota en cierta medida" — [Anthropic engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Manus recita su todo.md al final del contexto para combatir el lost-in-the-middle y la deriva de objetivos — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Evidencia directa en agentes: el masking mejora el solve rate en 2,6 pp con Qwen3-Coder 480B y context editing mejora un 29 % en búsqueda agéntica — [arXiv 2508.21433v3](https://arxiv.org/html/2508.21433v3); [Anthropic news](https://www.anthropic.com/news/context-management)

### Inferences
- Las salidas obsoletas (versiones antiguas de ficheros, logs de tests ya corregidos) son justo el tipo de distractor semánticamente cercano que Chroma muestra como más dañino. Marcarlas como superseded tiene valor de calidad aunque el coste no lo justifique. Esto pesa sobre todo con lecturas de caché a 0,025–0,05×, donde el argumento económico es débil.
- Conviene situar el techo de calidad del trigger muy por debajo de la ventana nominal: en el rango de decenas de miles a ~100–150k tokens según el modelo. Los defaults de Anthropic (100k/150k) encajan con ese rango.

### Gaps
- RULER, NoLiMa y Chroma evalúan modelos de 2024–2025. No encontré mediciones equivalentes publicadas para los modelos de 2026 (Opus 5.5, GPT-6.1, Gemini 4), cuya longitud efectiva puede ser mayor.
- No hay estudios que midan directamente cómo afectan al éxito de agentes de código las versiones obsoletas de ficheros en contexto.
