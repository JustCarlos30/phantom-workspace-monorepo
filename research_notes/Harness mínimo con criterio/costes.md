# Costes de un harness de programación: Nahual frente a un harness mínimo

## 1. ¿Qué mecanismos pueden hacer que Nahual cueste más para la misma tarea?

### Takeaway

La misma petición no garantiza la misma trayectoria, calidad, modelo ni factura. Sin logs, configuración, precios efectivos ni identificación del modelo, el mayor coste observado de Nahual permite formular hipótesis, pero no atribuirlo causalmente a skills, herramientas o complejidad del harness.

Fecha de consulta: **4 de noviembre de 2026**. «Gentle shell» se usa aquí únicamente como **concepto de harness mínimo**: instrucciones compactas, bucle modelo–herramienta–resultado y pocas capacidades iniciales; no identifica un producto ni un benchmark. Las ecuaciones y criterios siguientes son propuestas analíticas explícitas, no mediciones de Nahual.

### Cited Findings

- **Las definiciones de herramientas consumen entrada aunque no se invoquen.** OpenAI explica que las funciones cargadas se inyectan en el contexto, cuentan contra su límite y se facturan como entrada. Anthropic incluye nombres, descripciones y schemas, bloques `tool_use` y `tool_result`, además de instrucciones internas para habilitar herramientas. Una herramienta disponible mediante carga diferida constituye un caso distinto de una definición ya cargada. — [OpenAI: Function calling](https://developers.openai.com/api/docs/guides/function-calling); [Anthropic: Tool use, Pricing](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview#pricing).
- **El catálogo de skills y sus cuerpos son costes distintos.** En la arquitectura descrita por Anthropic, nombre y descripción de todas las skills se precargan; el cuerpo de `SKILL.md` se lee cuando resulta pertinente y las referencias adicionales se cargan después, si hacen falta. Un script puede ejecutarse sin introducir su código ni todos sus datos en contexto. No equivale «instalada» a «cuerpo completo presente». — [Anthropic: Equipping agents for the real world with Agent Skills, 16-10-2025](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills).
- **El bucle de herramientas añade historial.** La documentación de ambos proveedores muestra que llamadas, resultados e historial vuelven al modelo para la siguiente decisión. Anthropic identifica explícitamente la acumulación de resultados intermedios como contaminación del contexto y propone procesarlos mediante código antes de mostrarlos al modelo. — [OpenAI: Function calling](https://developers.openai.com/api/docs/guides/function-calling); [Anthropic: Advanced tool use, 24-11-2025](https://www.anthropic.com/engineering/advanced-tool-use).
- **La respuesta visible no representa toda la salida facturable.** OpenAI factura los tokens internos de razonamiento como salida y los desglosa en `output_tokens_details.reasoning_tokens`; se puede consumir presupuesto sin llegar a producir texto visible. Anthropic documenta razonamiento facturado dentro de salida y un desglose de thinking en las respuestas compatibles; sus controles dependen del modelo y la modalidad. — [OpenAI: Reasoning models](https://developers.openai.com/api/docs/guides/reasoning); [Anthropic: Extended thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking).
- **Delegar puede aumentar trabajo total mientras reduce tiempo de pared.** Anthropic informa, para sus datos de investigación, aproximadamente 4× tokens de agentes y 15× de sistemas multiagente frente a chats. El denominador es chat, no un agente de programación mínimo. El mismo artículo advierte que muchas tareas de código tienen menos paralelismo real que investigación y describe duplicación de búsquedas y exceso de subagentes. — [Anthropic: Multi-agent research system, 13-06-2025](https://www.anthropic.com/engineering/multi-agent-research-system).
- **Los reinicios y errores importan.** Anthropic describe reinicios costosos y usa checkpoints y reanudación para evitar rehacer todo el trabajo. Esto respalda medir recuperación y repetición, pero no demuestra que todos los errores HTTP o timeouts generen cargos. — [Anthropic: Production reliability](https://www.anthropic.com/engineering/multi-agent-research-system#production-reliability-and-engineering-challenges).

### Inferences

**Modelo causal propuesto:**

```text
Diseño del harness
  → contexto inicial (system/developer, AGENTS, catálogo y skills cargadas, schemas)
  → selección de acciones, alcance de verificaciones y condiciones de parada
  → cantidad de llamadas, resultados, razonamiento, reparaciones y delegaciones
  → contexto retenido y estabilidad del prefijo
  → tokens por categoría y reutilización efectiva de caché
  → coste del proveedor según modelo, modalidad y tarifas efectivas.

Latencia depende además de dependencias, paralelismo, herramientas, colas y red.
```

Hipótesis comprobables para Nahual, sin orden de probabilidad:

| Hipótesis | Mecanismo esperado | Señal que la distinguiría |
|---|---|---|
| Más instrucciones repetidas | System/AGENTS/skills/schemas amplían cada entrada retenida | Tokens por bloque, contexto serializado y número de exposiciones |
| Duplicación accidental | El mismo AGENTS o cuerpo de skill se incorpora varias veces al historial | Hashes y posiciones de bloques idénticos |
| Más resultados o resultados demasiado largos | Lecturas completas, logs y diffs permanecen durante turnos posteriores | Tokens de resultados por llamada y curva de crecimiento del contexto |
| Menor reutilización de caché | Prefijo variable, TTL, mínimo, configuración o breakpoints incompatibles | Lecturas/escrituras reales y primer bloque que cambia |
| Más trabajo generado | Mayor esfuerzo, planes, comentarios, JSON o argumentos largos | Salida total y razonamiento, no solo texto final |
| Más recuperación o alcance | Reparaciones, tests redundantes, vueltas tras completar la tarea | Motivo de cada paso, errores, parada y trabajo repetido |
| Más delegación | Contexto inicial por trabajador, tareas solapadas y síntesis | Árbol padre–hijo y coste agregado de todos los agentes |
| Otro modelo o facturación | Distintas tarifas/categorías pese a menos tokens | Modelo exacto, proveedor, modalidad, usage y cargo atribuible |

Un archivo `AGENTS.md` guardado en disco no genera por sí mismo tokens del modelo. El coste aparece si el harness incorpora su contenido o si el agente lo lee y retiene el resultado. «Repetido por petición» tampoco significa «duplicado dentro del historial»: son problemas distintos. Esta aplicación a AGENTS es una inferencia del modelo de entrada de las APIs, no evidencia de cómo funciona Nahual.

### Gaps

- No se conoce el contexto real enviado por Nahual o el baseline, ni qué skills estaban meramente anunciadas, cargadas o releídas.
- No hay información sobre uso de subagentes, llamadas ocultas de resumen, modelos auxiliares, retries automáticos del SDK, errores, calidad final o verificaciones realizadas.
- No se puede estimar cuánto aportó cada mecanismo ni concluir que el harness mínimo habría conseguido el mismo resultado.

## 2. ¿Cómo calcular el coste y separar tokens, caché y dinero facturado?

### Takeaway

Hay que sumar todas las llamadas del trabajo y valorar categorías de tokens con sus tarifas efectivas. Un total bruto de tokens o la longitud de la respuesta final no permite comparar facturas; tampoco basta que un prefijo sea estable para asumir un cache hit.

### Cited Findings

- **Caché OpenAI:** reutiliza prefijos renderizados coincidentes, incluidas herramientas, instrucciones e historial. Requiere longitud mínima y límites de búsqueda elegibles; retención, configuración, modelo y disponibilidad del estado afectan la reutilización. La documentación consultada distingue generaciones con y sin cobro diferenciado de escrituras: no es correcto asumir una única política para todos los modelos. — [OpenAI: Prompt caching](https://platform.openai.com/docs/guides/prompt-caching).
- **Caché Anthropic:** el prefijo sigue el orden `tools → system → messages`; cambiar herramientas puede invalidar todo lo posterior. En Messages API se habilita con `cache_control`; hay mínimos por modelo, TTL, breakpoints y una ventana de búsqueda hacia atrás. Las peticiones concurrentes no pueden reutilizar una entrada antes de que empiece la primera respuesta. — [Anthropic: Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).
- **Los contadores no tienen la misma semántica.** En Anthropic, entrada total = `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`; `input_tokens` no es toda la entrada. En OpenAI Responses, `input_tokens` contiene el total y los detalles separan `cached_tokens` y, donde aplica, `cache_write_tokens`. — [Anthropic: Tracking cache performance](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#tracking-cache-performance); [OpenAI: Monitor cache performance](https://platform.openai.com/docs/guides/prompt-caching#monitor-cache-performance).
- **El cargo no se limita necesariamente a tokens.** Anthropic distingue herramientas cliente de herramientas servidor con cargos adicionales por uso. OpenAI publica por separado contadores de uso y resultados de costes monetarios, con moneda, importe y conceptos; estos últimos pueden tener unidades diferentes de tokens. — [Anthropic: Tool use, Pricing](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview#pricing); [OpenAI: Usage API](https://platform.openai.com/docs/api-reference/usage).

### Inferences

**Ecuación contable propuesta, sin precios actuales.** Sea `J` el conjunto de todas las llamadas del trabajo, incluidas auxiliares y subagentes. Para cada llamada `j`:

```text
C_proveedor = Σ(j∈J) [(Uj·pUj + Σt Wjt·pWjt + Hj·pHj + Oj·pOj) / 10^6 + Fj]
```

- `U`: entrada ordinaria; `W_t`: escritura de caché por clase/TTL; `H`: lectura facturada de caché; son categorías disjuntas.
- `O`: salida facturable total; incluye razonamiento cuando la API lo factura dentro de salida. No sumar de nuevo el desglose de razonamiento. Si hay modalidades con tarifas diferentes, desglosar también `O` y entrada por modalidad.
- `p`: tarifa efectiva por millón para el modelo, proveedor, modalidad y condiciones de la llamada; `F`: otros cargos atribuibles, sin duplicarlos si ya están incluidos en el importe observado.
- La ecuación supone facturación lineal dentro de cada categoría. Si hay bandas de contexto, descuentos, compromisos o cambios de tarifa, aplicar su regla real por llamada. Es una reconstrucción a conciliar con los cargos del proveedor, no sustituto de la factura.

Si el producto añade infraestructura o margen, separar `C_producto = C_proveedor + C_infra + C_servicio`. No se sabe si «Nahual costó más» describe cargo API, estimación de interfaz, saldo de suscripción o tiempo humano.

**Carga repetida y crecimiento del historial.** Supuestos: `n` llamadas; bloque inicial fijo de `B` tokens; incremento retenido de `g` tokens por paso, sin poda ni compactación. La exposición de entrada es:

```text
I_total = n·B + g·n·(n−1)/2
```

El crecimiento cuadrático es una propiedad de esos supuestos, no una ley de toda ejecución. Con caché todavía hay exposición de contexto, pero el dinero se calcula separando lectura, escritura y entrada ordinaria. Un resultado de `x` tokens retenido durante `k` llamadas añade `k·x` exposiciones; filtrarlo antes de entrar puede ahorrar más que abreviar un bloque leído solo una vez. El ahorro monetario depende de las categorías afectadas.

**Amortización de un prefijo.** Supuestos: prefijo de `B` tokens; una escritura a tarifa `pW`; `r` reutilizaciones completas a `pH`; alternativa sin caché a `pU`; mismo resto del trabajo:

```text
C_cache = B·(pW + r·pH)/10^6
C_sin_cache = B·(1+r)·pU/10^6
C_cache < C_sin_cache ⇔ r·(pU−pH) > pW−pU
```

Si `pU > pH`, el umbral es `r > (pW−pU)/(pU−pH)`. Si hay expiraciones o misses con nuevas escrituras, sumarlas; no asumir una sola escritura. Un prefijo largo y bien reutilizado puede costar menos que uno corto sin caché: reducir caracteres no garantiza reducir dinero.

**Tres métricas diferentes:**

1. Elegibilidad: ¿el prefijo cumple modelo, mínimo, configuración y breakpoint?
2. Hit por petición: proporción de llamadas con lectura no nula; no indica qué fracción se reutilizó.
3. Hit ponderado por tokens: `ΣH / Σ(U+W+H)`. Agregar contadores, no promediar porcentajes de llamadas de tamaños distintos. Para aislar eficacia de la caché, añadir `ΣH / Σ(prefijo elegible)` con una definición explícita del denominador.

Para retries, contar intentos y cargos efectivamente observados. Reejecutar un comando local sin inferencia no es lo mismo que pedir una nueva decisión al modelo; un timeout con procesamiento del servidor tampoco equivale necesariamente a una petición rechazada antes de inferencia. No atribuir automáticamente tarifa completa a todo intento fallido.

### Gaps

- Sin modelos exactos, tarifas efectivas y usage no se puede calcular un coste ni porcentaje de ahorro para Nahual.
- No se conoce la política de caché que aplicaba al ejecutar la tarea. La documentación es viva; lo consultado el 04-11-2026 no prueba la configuración ni condiciones históricas del caso.
- Los cargos agregados requieren aislar proyectos, claves e intervalos para no incorporar actividad ajena. No se ha accedido a cuentas ni facturas.

## 3. ¿Qué optimizar, cuándo conservar herramientas y cómo comprobarlo?

### Takeaway

El objetivo defendible es reducir coste por tarea resuelta manteniendo calidad y latencia aceptables. Un harness mínimo sirve como control experimental; shell-only y más herramientas son decisiones que deben evaluarse por su efecto en el trabajo completo.

### Cited Findings

- **Evidencia medida de carga diferida:** Anthropic compara aproximadamente 77K tokens de contexto inicial con 8,7K al usar Tool Search, y comunica una reducción del 85% en su escenario. También informa mejora de precisión en evaluaciones MCP. Es evidencia interna de una biblioteca grande, no una reducción universal del 85% de la factura ni una prueba sobre Nahual. — [Anthropic: Advanced tool use, Tool Search](https://www.anthropic.com/engineering/advanced-tool-use#tool-search-tool).
- **Evidencia medida de filtrado mediante código:** el mismo artículo reporta 43.588 → 27.297 tokens medios, reducción del 37%, en tareas complejas de investigación con Programmatic Tool Calling. Se limita a ese experimento y no equivale directamente a dinero ahorrado ni a una comparación shell-only. — [Anthropic: Advanced tool use, Programmatic Tool Calling](https://www.anthropic.com/engineering/advanced-tool-use#programmatic-tool-calling).
- **Mejor interfaz puede justificar más descripción:** Anthropic reporta un 40% menos de tiempo de finalización tras mejorar una descripción de herramienta en su sistema de investigación. El trabajo también informa hasta 90% menos tiempo de investigación con paralelismo en consultas complejas. Son resultados del autor en ese sistema, no garantías para código. — [Anthropic: Multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system).
- **Latencia y entrada no son proporcionales:** OpenAI ofrece como heurística que recortar 50% de salida puede recortar aproximadamente 50% de latencia, mientras recortar 50% del prompt puede aportar solo 1–5%, con salvedades para contextos enormes. Recomienda reducir llamadas, paralelizar trabajo independiente y usar código clásico donde proceda. Son orientaciones, no benchmarks reproducibles de Nahual. — [OpenAI: Latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization).
- **La superficie de herramientas debe evaluarse:** OpenAI recomienda pocas funciones iniciales, nombres/descripciones claros, trasladar lógica conocida al código y combinar funciones que siempre se ejecutan consecutivamente; sus límites sugeridos son heurísticos. Anthropic advierte que búsqueda dinámica añade un paso y puede no compensar en bibliotecas pequeñas. — [OpenAI: Function calling](https://developers.openai.com/api/docs/guides/function-calling); [Anthropic: Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use).

### Inferences

**Criterios de optimización propuestos, derivados de esos mecanismos:**

| Intervención | Adoptarla cuando… | Coste o riesgo a medir |
|---|---|---|
| Compactar system/AGENTS y evitar duplicados | Baja entrada ponderada sin perder restricciones útiles | Más errores o exploración por instrucciones insuficientes |
| Skills con carga progresiva | El catálogo es pequeño y los cuerpos se cargan solo al ser pertinentes | Activaciones incorrectas, releer cuerpos ya retenidos, coste de descubrimiento |
| Schemas diferidos o subconjunto estable | Ahorro de entrada supera búsqueda adicional | Cambiar herramientas tempranas puede romper caché; comprobar soporte del proveedor |
| Resultados acotados y filtrados localmente | Conservan errores, rutas, diff y evidencia necesaria | Truncar demasiado puede provocar nuevas lecturas y diagnósticos erróneos |
| Compactación de historial | Ahorro futuro supera resumen, cache misses y relecturas | Pérdida de estado y razonamiento rehecho; conservar estado de herramientas exigido por la API |
| Ajustar esfuerzo y verbosidad | Reduce salida total sin aumentar fallos | Límites demasiado bajos pueden producir salida incompleta y reintentos |
| Modelo más económico y escalamiento selectivo | Mejora coste por éxito incluyendo router y escalaciones | Más llamadas, fallos, incompatibilidad de estado o pérdida de reutilización |
| Checkpoints y parada explícita | Evitan reinicios y repeticiones sin omitir validación necesaria | Trabajo incompleto o estado inconsistente |
| Delegación selectiva | Subtareas independientes producen valor suficiente o cumplen un límite de tiempo | Sumar coordinación, contexto de trabajadores, solapamientos y síntesis |

**Shell-only: tradeoff, no conclusión.** Un shell compacto permite filtrar, agrupar búsquedas y transformar datos fuera del modelo; puede reducir schemas y viajes al LLM. Pero el modelo debe generar comandos y parsers, resolver quoting, interpretar stdout, editar correctamente y recuperarse de fallos. Una herramienta especializada puede aportar resultados más breves, edición fiable y menos reparaciones. La condición propuesta es conservar una herramienta si su coste adicional de definición/carga es menor que el ahorro medido de inferencia, resultados y recuperación, a calidad comparable. No hay evidencia aquí de que quitar Read/Grep/Edit o usar exclusivamente shell mejore el coste neto.

**Separar dinero de tiempo:** el coste suma las llamadas de todas las ramas; la latencia de pared depende de la ruta crítica. Como aproximación conceptual, sumar en esa ruta colas/red, prefill, generación y ejecución de herramientas. Paralelizar puede acelerar sin ahorrar tokens e incluso elevarlos; streaming puede mejorar espera percibida sin reducir el cargo. Medir tiempo al primer token, tiempo total y p50/p95, además de dinero.

**Comparación controlada propuesta:**

1. Fijar tarea, commit inicial, dependencias, archivos disponibles, criterios de éxito y comprobaciones finales. Para aislar harness, fijar proveedor, modelo/snapshot, esfuerzo y modalidad. Comparar productos con distintos modelos responde otra pregunta y debe etiquetarse así.
2. Registrar por llamada `task_id`, `request_id`, agente/padre, modelo, configuración, timestamps, motivo, contexto/tokens por bloque, usage íntegro, resultados retenidos, error y retry. Incluir llamadas de resumen, planificación, router y síntesis. No contabilizar dos veces un subagente ya agregado por el SDK.
3. Separar ensayos con caché fría y caliente; registrar TTL, prefijo/breakpoints y aciertos reales. Alternar orden y repetir porque las trayectorias son variables; no presentar una sola ejecución como benchmark general.
4. Ablacionar una intervención cada vez: duplicados/instrucciones, skills, schemas, salidas, esfuerzo, delegación. Si cambian conjuntamente, se pierde atribución causal.
5. Comparar éxito funcional y regresiones, coste de todos los intentos, tokens por categoría, número de inferencias, errores y latencia. Conciliar estimación con importe facturado atribuible.

Métrica propuesta: `coste_por_éxito = coste_total_de_todos_los_intentos / número_de_tareas_exitosas`, sobre una muestra y política de reintentos definidas; si no hay éxitos, no producir un cociente finito. Como simplificación teórica, para intentos independientes de coste medio `c` y probabilidad fija de éxito `q`, con reintentos ilimitados, `E[coste_hasta_éxito] = c/q`. Los agentes reales pueden aprender, cambiar de coste o tener fallos correlacionados: usar entonces la métrica empírica y no esa simplificación.

**Criterio final:** conservar un componente si mejora la frontera calidad–coste–latencia para tareas representativas. Una instrucción más larga o un modelo más caro por token pueden salir más baratos por tarea correcta si evitan suficiente trabajo posterior. No optimizar el número de herramientas ni el de archivos de skills como sustituto de esta medición.

### Gaps

- La evidencia cuantitativa de ingeniería citada es interna y autorreportada por Anthropic, principalmente sobre investigación/MCP; no es un ensayo independiente de harnesses de programación. No permite trasladar porcentajes a Nahual.
- Se consultaron URLs oficiales directamente con Webfetch, sin buscador; no es una revisión exhaustiva de literatura. Un intento de URL de Costs devolvió 404; se utilizó la referencia oficial de Usage que incluye resultados de costes.
- No se inventaron benchmarks, precios actuales ni estimaciones monetarias. Las reglas de caché, campos y controles deben verificarse contra el modelo, endpoint, versión y proveedor concretos antes de instrumentarlos.
- El resultado permite diseñar una medición causal y decidir optimizaciones; no establece qué mecanismo causó el sobrecoste observado.
