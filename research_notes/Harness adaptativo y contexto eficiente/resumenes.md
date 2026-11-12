# Resúmenes, lecturas y exploración delegada: economía y fiabilidad del contexto

Fecha de consulta: **4 de noviembre de 2026**. Extensión temática de `/home/carlosj/harness-engineer/reports/Harness mínimo con criterio.md`, leído como antecedente; conserva su criterio de coste por tarea aceptada. Investigación documental, sin experimentos propios ni inspección de la implementación de Cartographer. Las políticas, ecuaciones y ejemplos siguientes son propuestas o deducciones explícitas, no resultados medidos del harness del usuario. Documentación web viva; versiones de los artículos identificadas cuando corresponde.

## 1. ¿Si leer solo sirve para entender, no resulta más barato recibir un resumen?

### Takeaway

**Sí puede ser más barato para el ejecutor y más limpio para el contexto principal; no necesariamente es más barato para el sistema completo.** Alguien debe localizar y leer la evidencia, decidir qué significa, redactar el resumen y después consumirlo. El resumen gana cuando evita suficiente lectura, historial repetido, razonamiento o reparaciones para pagar esa transformación; la reutilización entre consumidores aumenta sus posibilidades.

### Cited Findings

- **[S1] Anthropic, “Effective context engineering for AI agents”, 29-09-2025.** Distingue recuperación just-in-time mediante rutas y referencias, compactación, notas persistentes y subagentes. Reconoce que explorar en ejecución tiene latencia y puede seguir callejones sin salida. Describe subagentes que exploran ampliamente y devuelven resultados condensados, aislando el detalle del coordinador. Es orientación y experiencia del proveedor, no una comparación económica controlada de coding. [Texto completo](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- **[S2] Claude Code, “Create custom subagents”.** Cada subagente dispone de contexto propio y envía solicitudes propias que cuentan para los límites de uso de la conversación; el aislamiento del contexto principal no elimina esas solicitudes. Permite elegir modelos para controlar costes, pero eso es una capacidad de configuración, no garantía de ahorro. [Documentación](https://code.claude.com/docs/en/sub-agents).
- **[S3] Claude API, “Prompt caching”.** Reutiliza prefijos, distingue entrada ordinaria, escrituras y lecturas; la entrada total de Messages se obtiene sumando `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`. Identidad del prefijo, breakpoints, mínimos y TTL condicionan el acierto; no basta con que el texto esté guardado en disco. [Documentación](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).
- **[S4] OpenAI API, “Prompt caching”.** Reutiliza estados KV de prefijos coincidentes, requiere coincidencia del prefijo renderizado y documenta diferencias por modelo. La compactación puede romper reutilización desde el primer cambio. En Responses, para los modelos con escrituras desglosadas, la entrada ordinaria es `input_tokens − cached_tokens − cache_write_tokens`; las escrituras por TTL son partes del total, no cargos que deban sumarse otra vez. [Documentación](https://developers.openai.com/api/docs/guides/prompt-caching).

### Inferences

#### La respuesta aplicada a Cartographer → planificador → tarjetas → implementadores → juez

La intuición del usuario identifica una ventaja real: **el modelo que implementa no necesita conservar todo el recorrido intelectual de quien investigó**. Si Cartographer descarta diez rutas y entrega dos símbolos relevantes, el implementador puede recibir el resultado útil sin los resultados descartados. Eso puede mejorar foco y continuidad, aunque no pruebe ahorro agregado [S1, S2].

Pero «leer» no es una operación económica única:

1. Una herramienta local puede leer, parsear o filtrar archivos sin inferencia LLM; tiene coste de cómputo/I/O, pero no tokens API por cada byte que inspecciona fuera del prompt.
2. El contenido devuelto al modelo se convierte en entrada facturable según proveedor y caché.
3. Interpretarlo puede cambiar salida facturable, razonamiento, cantidad de turnos y reparaciones; esos efectos deben medirse, no inferirse contando líneas.
4. Si queda en el historial reenviado, puede reaparecer como entrada en llamadas posteriores, a tarifa ordinaria, de escritura o de lectura de caché [S3, S4].

Por tanto, comparar **resumen de 1.000 tokens contra 20.000 tokens volcados indiscriminadamente** favorece de antemano al resumen. El competidor serio es **búsqueda y lectura dirigida del ejecutor**, que quizá solo necesita 1.500 tokens exactos y sus tests. A la inversa, cuando encontrar esos 1.500 exige explorar mucho, el aislamiento mediante scout sí puede aportar valor [S1].

| Estrategia | Ventaja esperada, por comprobar | Coste y riesgo que deben entrar en la comparación |
|---|---|---|
| Ejecutor busca y lee fragmentos dirigidos | Sin intermediario semántico; adaptación inmediata a lo que descubre | Exploración en su historial, callejones sin salida y posteriores reenvíos |
| Mapper lee una vez y produce resumen para un uso | Aísla ruido; puede sustituir lectura del modelo caro por lectura del barato | Lectura del mapper, generación del resumen, consumo del padre/worker, coordinación y omisiones; una sola utilización puede no amortizarlo |
| Resumen reutilizado por N workers/tareas | Amortiza descubrimiento y síntesis comunes | Cada consumidor paga su entrada; comprobar vigencia, invalidar, actualizar y resolver diferencias entre tareas |
| Extracción determinista | Símbolos, firmas, imports, matches y rangos originales sin inventar una explicación | Desarrollo del extractor, cobertura del lenguaje y errores de selección; AST/grafo no revelan toda la semántica dinámica |
| Evidencia estructurada + referencias + lectura JIT | Orientación compacta con acceso al detalle que importe al editar | Algunas lecturas adicionales y resolución de referencias; debe medirse frente a la lectura dirigida pura |

La recomendación provisional es la última combinación, aprovechando lo ya existente: **Cartographer como índice verificable; planificador como autor de decisiones e hipótesis; tarjetas como contratos pequeños; implementador con acceso JIT; juez con evidencia independiente**. No asumir que Cartographer usa LLM ni que su coste ya está amortizado: distinguir scanner determinista, inferencias opcionales y consumo posterior.

#### Contabilidad sin doble conteo

Con precios por millón, sumar las llamadas efectivamente facturadas del episodio:

```text
C_proveedor = Σ_j [(U_j·pU_j + Σ_t W_jt·pW_jt + H_j·pH_j + O_j·pO_j)/10^6 + F_j]
j ∈ {scouts, síntesis, padre/planificador, workers, juez, compactación, reintentos, reparaciones}
```

`U`, `W` y `H` son categorías **disjuntas** de entrada ordinaria, escritura por TTL y lectura de caché. `O` es salida facturable total según la API; `F` son cargos adicionales no incluidos. Usar precios efectivos, bandas y descuentos reales. Normalizar los contadores distintos de Claude y Responses como indican [S3, S4]. No cobrar simultáneamente entrada ordinaria y escritura por el mismo token, ni escritura total y sus subtotales. No añadir «razonamiento oculto estimado» encima de una salida facturable que ya lo contiene. Si la telemetría del padre ya agrega hijos, no sumarlos otra vez.

Generar un resumen es salida de una llamada; consumir ese texto después es entrada de otra. **Ambos cargos son reales**, no duplicación contable. Lo que no procede es sumar además un coste ficticio de «entender el repositorio» sobre la misma salida ya cobrada. Si el razonamiento no está expuesto, conservar usage/cargo disponible y declarar la incertidumbre.

Separar `C_proveedor` de herramientas/cómputo, trabajo humano e implantación. La métrica decisoria sigue siendo `CPA = gasto de todos los episodios / episodios aceptados`, incluyendo fallidos y rescates, con aceptación y latencia al lado. No usar solamente coste de las ejecuciones exitosas.

#### Punto de equilibrio sencillo

Para N usos comparables de una misma base de conocimiento:

```text
C_directo = B + Σ_i (D_i + R_Di)
C_resumen = B + A + V(N) + Σ_i (S_i + J_i + K_i + R_Si)

El resumen ahorra si:
A + V(N) < Σ_i [D_i − S_i − J_i − K_i + R_Di − R_Si]
```

- `B`: solo trabajo realmente común, que puede cancelarse; si cambia el juez o el razonamiento posterior, no es común.
- `A`: construir la tarjeta/mapa, incluida exploración, generación y validación inicial.
- `V(N)`: comprobaciones de vigencia y regeneraciones durante esos N usos.
- `D_i`: coste de descubrimiento/lectura directa y su arrastre en llamadas posteriores.
- `S_i`: consumo de resumen por **todos** los receptores, padre incluido si lo lee.
- `J_i`: lecturas JIT posteriores y su arrastre; `K_i`: coordinación incremental.
- `R_Di`, `R_Si`: coste de rescate/reparación de cada política. Asignar cada llamada a una sola partida. Son cantidades monetarias efectivas con caché, no tokens sin ponderar.

Si las partidas por uso son aproximadamente constantes, `g = D − S − J − K + R_D − R_S`; hace falta `N·g > A + V(N)`. Si `g ≤ 0`, reutilizar más no paga la construcción bajo esos supuestos. Si cambia el código antes, N termina en la invalidación: consumidores futuros hipotéticos no son amortización realizada.

**Ejemplo totalmente hipotético, no tarifas de ningún proveedor:** `A=$0,10`, `V=$0,02` por lote, `D=$0,040`, `S=$0,006`, `J=$0,010`, `K=$0,004`, reparaciones iguales. `g=$0,020`; hace falta `N>6`. Un uso cuesta $0,140 frente a $0,040; diez usos cuestan $0,320 frente a $0,400, excluyendo B en ambos. Si la lectura directa caliente baja D a $0,014 y las otras partidas permanecen iguales, g pasa a ser negativo. Si las reparaciones del resumen añaden $0,015 por uso, el umbral original sube a `N>24`. Son sensibilidades algebraicas; no predicciones.

N cuenta **usos que sustituyen trabajo**, no número de workers nominales. Cinco workers sobre módulos disjuntos no amortizan necesariamente el mismo mapa. Si el mapa ya se generaba por otra necesidad, evaluar tanto coste marginal de usarlo como coste completo del pipeline; no convertirlo automáticamente en gratuito.

#### Caché, compresión y latencia son ejes distintos

- Un bloque original largo y estable puede ser barato de reenviar en caliente; uno breve pero reescrito puede perder el prefijo compartido. Eso no elimina el coste inicial ni garantiza que conservar el largo sea mejor [S3, S4].
- Caché **no reduce el contexto lógico disponible al modelo** ni corrige evidencia falsa; un acierto de caché no certifica frescura del repositorio.
- Mantener instrucciones y evidencia compartida estable al principio; objetivo variable, estado y novedades después. No reescribir tarjetas equivalentes en cada turno por estilo. Roles, herramientas, modelo y prefijos diferentes pueden impedir compartir caché entre agentes: medir aciertos por llamada, no asumirlos [S3, S4].
- Delegar un descubrimiento que bloquea la implementación añade dependencia secuencial. Scouts independientes pueden reducir ruta crítica sin reducir trabajo agregado. Medir tiempo de pared p50/p95, tiempo hasta primera edición útil y suma de tiempos de servicio; no confundirlos. En reutilización, la construcción puede salir de la ruta crítica, pero sigue entrando en coste amortizado.

### Gaps

- No hay trazas, precios efectivos, modelos ni tasa de reutilización/invalidez de las tarjetas del usuario; no se puede calcular su punto de equilibrio real.
- No se ha demostrado que modelos baratos interpreten correctamente las partes difíciles del repositorio, ni que el planificador avanzado compense esas posibles pérdidas. Precio menor por token no equivale a menor coste por aceptación.
- Las dos guías de caché son contratos vivos, no evidencia de una factura histórica ni descuentos universales. No se adoptan porcentajes comerciales de ahorro ni límites de un modelo como reglas generales.

## 2. ¿Qué fiabilidad se pierde al resumir y qué evidencia específica de coding tenemos?

### Takeaway

**El resumen debe ser un índice de evidencia y decisiones, no una autoridad sustitutiva del código.** Hay evidencia empírica de coding de que gestionar contexto ayuda en determinados regímenes, pero no de que toda síntesis LLM sea mejor que seleccionar u ocultar observaciones; las omisiones y la aceptación de premisas compartidas requieren verificación aparte.

### Cited Findings

- **[S5] Lindenbauer et al., “The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management”, arXiv:2508.21433v3, 27-10-2025.** Compara historial sin gestión, enmascarado de observaciones antiguas y resumen LLM en SWE-agent sobre SWE-bench Verified, con cinco configuraciones de Qwen/Gemini. Es evidencia de tareas de reparación de repositorios, no solo recuperación sintética. [Artículo completo](https://arxiv.org/html/2508.21433v3); [registro y versiones](https://arxiv.org/abs/2508.21433).
- En su tabla 1, Qwen3-Coder 480B pasa de coste medio por instancia $1,29 y 53,4% resuelto sin gestión a $0,61/54,8% con masking y $0,64/53,8% con resumen. **Contraejemplo importante:** Gemini 2.5 Flash con thinking pasa de 40,4% resuelto a 36,4% con masking y 31,4% con resumen, aunque ambos cuestan menos. No basta con reproducir la conclusión del abstract sobre calidad: hay una pérdida significativa en esa configuración. Son resultados de los autores, no reproducidos aquí [S5, tabla 1](https://arxiv.org/html/2508.21433v3#S4.T1).
- Su apéndice A distingue costes Gemini devueltos por Vertex API de costes Qwen autoalojados calculados a posteriori con precios de Alibaba. Qwen3-32B no recibe diferenciación hit/miss en esa tarifa. Las pruebas OpenHands e híbridas usan subconjuntos de 50 instancias; trasladar sin ajuste la ventana de masking perjudicó OpenHands. No son facturas homogéneas ni una medición de Cartographer. [Método y resultados](https://arxiv.org/html/2508.21433v3#A1); [generalización](https://arxiv.org/html/2508.21433v3#S5.SS1).
- **[S6] Liu et al., “Lost in the Middle: How Language Models Use Long Contexts”, arXiv:2307.03172v3.** Estudia QA multidocumento y recuperación clave–valor; encuentra sensibilidad a la posición de información relevante, con peor desempeño en posiciones centrales en los modelos estudiados. **No evalúa generación de parches, costes multiagente ni los modelos actuales del usuario.** [Registro primario](https://arxiv.org/abs/2307.03172v3).
- **[S7] Claude API, “Compaction overview”.** Compactación sustituye turnos antiguos por un resumen; distingue compactación de limpieza reglada de resultados y permite conservar turnos recientes. Es contrato funcional y guía del proveedor, no garantía de preservación semántica ni rentabilidad. [Documentación](https://platform.claude.com/docs/en/build-with-claude/compaction). Anthropic advierte además que compactar agresivamente puede eliminar detalles cuyo valor solo aparece después [S1](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

### Inferences

#### Qué significa «contaminar» el contexto, de manera comprobable

No llamar contaminación a toda lectura. **Un fragmento original pertinente puede corregir una hipótesis falsa del resumen**. Operacionalizar el problema mediante estos mecanismos y observaciones, sin asumir causalidad por longitud [S1, S5, S6]:

| Mecanismo propuesto | Señal observable en una trayectoria |
|---|---|
| Material irrelevante domina la selección | El agente actúa sobre un módulo parecido pero ajeno al fallo; medir fragmentos consumidos sin vínculo con decisiones y errores de localización |
| Información obsoleta o engañosa | Se implementa una API eliminada o una premisa contradicha por HEAD; medir contradicciones detectadas y reparaciones atribuibles |
| Fallo de recuperación | No se recupera un caller/test crítico o se devuelve el homónimo equivocado; auditar contra evidencia necesaria definida después por revisión |
| Restricción disponible pero desatendida | Un requisito explícito presente se incumple; distinguir no recuperar, no incluir y no usar |
| Historial voluminoso repetido | Aumenta entrada y latencia sin beneficio demostrado; no afirmar degradación de calidad sin comparación emparejada |

Un resumen puede reducir los dos primeros problemas o causarlos: selecciona menos datos, pero su interpretación puede volver una conjetura breve y falsa mucho más influyente. Un extractor determinista evita parafrasear mal una firma; no evita omitir el caller decisivo. La recuperación y la compresión tienen fallos distintos.

#### Tarjeta portable propuesta

Estructura recomendada, ilustrativa, para extender las tarjetas existentes:

```yaml
card_id: <identificador y versión>
repo: <identidad>
source_state: <commit completo + hash del diff local si existe>
scope: <subsistema, tarea y límites de cobertura>
anchors:
  - path: <ruta>
    symbol: <símbolo cualificado>
    range: <líneas en ese estado, solo ayuda de navegación>
    content_hash: <huella del fragmento o archivo>
constraints:
  - rule: <restricción normativa>
    authority: <usuario, AGENTS aplicable, contrato o test>
facts:
  - claim: <hecho observado>
    evidence: <ancla y/o comando con resultado>
hypotheses:
  - claim: <explicación propuesta, todavía no demostrada>
    confidence: <alta/media/baja con motivo; no probabilidad calibrada>
    falsify_by: <lectura o prueba que podría refutarla>
unresolved: [<preguntas abiertas; no rellenar con suposiciones>]
next_reads: [<originales a consultar justo antes de editar>]
acceptance: [<comprobaciones requeridas y origen del requisito>]
freshness: <dependencias y condición de invalidación>
```

Reglas propuestas:

1. **Separar lo normativo de lo descriptivo.** «El usuario exige compatibilidad» es restricción; «parece que nadie llama a esta función» es hipótesis. Una tarjeta no puede elevar una inferencia a requisito por repetirla.
2. **Anclar afirmaciones, no solo listar archivos al final.** Ruta + símbolo + commit/snapshot; las líneas solas envejecen. En workspace sucio, commit no basta. Conservar identificadores y evidencia original recuperable.
3. **Leer original antes de editar contratos o lógica delicada.** Firma/cuerpo pertinentes y caller/test cuando la semántica lo requiera; no releer todo el repositorio automáticamente. Ambigüedad, contradicción, baja confianza y cambio de dependencias disparan recuperación adicional.
4. **Vigencia por dependencia.** Comprobar cambios de archivos/símbolos, tests, configuración, esquema y dependencias que sustentan cada hecho. Reutilizar partes intactas y regenerar las afectadas. Ante dependencia dinámica desconocida, marcar cobertura incompleta y ampliar validación; un hash local sin cambios no prueba invariancia global.
5. **Evitar resumen de resumen de resumen.** Mantener un registro canónico de evidencia atómica; actualizar desde originales y deltas verificados. Compactar narrativa operativa sin borrar restricciones, preguntas pendientes ni procedencia. La deriva acumulativa es un riesgo lógico de perder el acceso a lo omitido, no una tasa medida aquí.
6. **Juez con independencia informativa.** Puede usar la tarjeta para orientarse, pero acepta contra petición, restricciones originales, diff, código vigente y pruebas externas pertinentes. Si planificador, worker y juez solo ven el mismo resumen defectuoso, sus acuerdos están condicionados por la misma omisión; no son tres confirmaciones independientes. Cambiar de modelo no recupera automáticamente el dato ausente.

#### Compresión/compactación frente a recuperación

- **Recuperación:** decide qué partes del repositorio consultar ahora. Puede fallar por no encontrar o seleccionar mal; no requiere resumir todo antes.
- **Extracción selectiva:** devuelve fragmentos originales, firmas o resultados de consulta; baja volumen sin tener que reinterpretar toda su semántica.
- **Resumen/compresión semántica:** reemplaza contenido por una representación más corta. Añade coste de transformación y riesgo de pérdida; puede conservar relaciones que un mero recorte no conserva.
- **Compactación del historial:** gestiona continuidad de una tarea larga: decisiones, estado, intentos fallidos, pendientes y evidencia reciente. No sustituye al índice del repositorio ni garantiza que este esté actualizado [S1, S7].

Estas operaciones se complementan. Para una sesión larga: extracción dirigida desde el inicio, resultados voluminosos recuperables fuera del prompt, conservación selectiva de evidencia reciente y compactación cuando el crecimiento realmente lo justifique. **No usar el estudio de masking como prueba de que eliminar cualquier historia es seguro:** su estrategia conserva acciones/razonamiento y usa ventanas ajustadas; la tabla 1 contiene pérdidas de resolución [S5].

### Gaps

- No se encontró en las fuentes consultadas un ensayo que compare exactamente el pipeline Cartographer + planificador avanzado + tarjetas + implementadores baratos + juez contra lectura dirigida con idéntica calidad de aceptación.
- S5 compara gestión de historial, no exclusivamente un resumen del repositorio consumido una vez. Sus modelos, precios, ventanas y benchmarks limitan la transferencia; ausencia de diferencia significativa no demuestra equivalencia.
- S6 sirve para motivar pruebas de posición/relevancia, no para atribuir una penalización universal por token ni fijar un umbral de contexto seguro en coding. Tampoco permite deducir factura API de complejidad teórica de atención.
- Omisiones, deriva y errores correlacionados son riesgos de diseño plausibles; no hay aquí una estimación empírica local de sus frecuencias.

## 3. ¿Qué política conviene adoptar y cómo contrastarla a igualdad de aceptación?

### Takeaway

**Usar lectura dirigida como baseline y tarjetas con evidencia verificable cuando haya exploración amplia o reutilización real.** La prueba decisiva debe comparar estrategias de lectura dentro del mismo pipeline, medir todos los dólares y exigir la misma aceptación externa, con caché fría/caliente y tipos de tarea separados.

### Cited Findings

- La recomendación de recuperación híbrida/JIT y la advertencia de que explorar también tiene latencia proceden de [Anthropic, ingeniería de contexto, S1](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- La necesidad de contrastar resumen con una alternativa sencilla de gestión está respaldada por la comparación de coding de [The Complexity Trap, S5](https://arxiv.org/html/2508.21433v3). Sus ventanas y resultados dependen del scaffold; no se adopta su configuración como predeterminada universal.
- La separación entre ahorro lógico de contexto y coste de caché se apoya en los contratos de [Claude, S3](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) y [OpenAI, S4](https://developers.openai.com/api/docs/guides/prompt-caching). Ninguna de estas fuentes establece la política económica óptima para el usuario.

### Inferences

#### Política práctica propuesta

1. **Bug localizado o cambio pequeño:** ejecutor lee símbolo, entorno y tests dirigidos; mapa determinista si ayuda a localizar. No activar un scout LLM solo porque hay archivos que leer.
2. **Exploración amplia, muchas rutas descartadas:** scout acotado por pregunta/presupuesto y salida con evidencia; padre recibe hallazgos y pendientes, no el recorrido entero. Autorizar al worker a contrastar originales.
3. **Varios consumidores con conocimiento común estable:** tarjeta reutilizable versionada; registrar usos efectivos, coste inicial y actualizaciones. Las tarjetas específicas se cargan selectivamente; no entregar todas a todos.
4. **Datos extraíbles mecánicamente:** preferir parser/consulta/búsqueda para nombres, firmas, relaciones y fragmentos exactos; reservar LLM para decidir relaciones semánticas y trade-offs. El mantenimiento del extractor también se amortiza.
5. **Dependencias inciertas, cambios de contrato o fallos de aceptación:** ampliar lecturas originales y comprobaciones. El resumen orienta; no restringe artificialmente el acceso a información que falta.
6. **Historial largo:** medir arrastre, caché y pérdidas antes de compactar agresivamente. Preservar prefijos estables donde sea compatible con vigencia y calidad; no mantener datos falsos para salvar un hit.
7. **Decisión económica:** conservar cada mecanismo por estrato si mantiene calidad acordada y reduce coste total o latencia de valor suficiente. Si compra más aceptación a mayor precio, reportarlo como tal, no como ahorro de contexto.

#### Experimento emparejado: estrategias de lectura

**Primera fase: aislar el mecanismo.** Congelar commits iniciales, tarea literal, criterios de aceptación, modelos por rol, esfuerzo, herramientas, permisos, techo agregado y protocolo del juez. Mantener el pipeline del usuario; cambiar solo cómo obtiene evidencia. Costes del planificador/juez se registran incluso cuando parecen comunes. No forzar a todos a seguir idénticos pasos o editar igual número de archivos.

| Brazo | Intervención |
|---|---|
| A: directo dirigido | El ejecutor obtiene originales por búsqueda/lectura selectiva; sin síntesis previa LLM |
| B: resumen de un uso | Scout explora y redacta tarjeta para ese episodio; contar íntegra construcción y consumo |
| C: resumen reutilizable | Misma tarjeta para lote declarado de N usos con conocimiento solapado; incluir chequeos e invalidación |
| D: extracción determinista | Cartographer entrega índice, firmas y fragmentos sin resumen semántico LLM |
| E: híbrido | D + hechos/hipótesis compactos anclados y lecturas originales JIT |

Todos conservan acceso a originales y la misma regla de recuperación cuando aparece incertidumbre. Un brazo «solo resumen, sin originales» puede servir como prueba diagnóstica de dependencia, pero evalúa una política distinta; no es requisito para elegir el mejor diseño operativo.

**Segunda fase: ablación del historial**, sobre la estrategia de evidencia mejor respaldada: historial conservado frente a enmascarado selectivo de observaciones antiguas frente a compactación LLM. Mantener el resto. Así no atribuir a las tarjetas un ahorro causado en realidad por ocultar logs o resumir conversaciones. Registrar cuándo se dispara cada operación y cuánto cuesta.

**Tercera fase, si se necesita:** mantener fijo el mecanismo ganador y cambiar solo modelo del scout o implementador. Esto aísla selección de contexto de arbitraje entre modelos caros/baratos. Después evaluar la política adaptativa completa en tareas reservadas nuevas.

#### Muestra, caché y reutilización

- Emparejar por tarea y snapshot; aleatorizar/intercalar brazos y repetir para estimar variabilidad. Como piloto operativo, 12–20 tareas diversas con varias repeticiones; no es cálculo de potencia. La campaña decisoria depende de variabilidad y diferencia relevante.
- Estratificar: bugs localizados, diagnóstico desconocido, cambios multifichero, contratos/APIs, trabajo largo; además repo familiar/nuevo y evidencia estable/cambiante. No extrapolar rentabilidad del lote repetitivo a una tarea aislada.
- Cruzar **dos ejes independientes**: tarjeta inexistente/existente y caché del proveedor fría/caliente. Una tarjeta persistente puede consumirse con caché fría; una lectura directa puede ir caliente. Medir hits reales; sesión nueva no equivale a caché fría.
- Registrar calentamiento, escrituras y TTL; evitar contaminación cruzada entre brazos con los controles realmente disponibles. Si no puede verificarse frío, rotular «frío no verificado». No inventar una purga remota.
- Para C, declarar N y horizonte antes; medir secuencias de tareas con dependencia compartida y una rama con cambios relevantes que exijan invalidación. Solo reutilizar conocimiento del repositorio disponible antes de cada tarea, nunca soluciones de tareas reservadas futuras. Reportar coste desde cero y marginal con artefacto existente; no mezclar ambos.

#### Igual aceptación y métricas

La aceptación común se define antes: reproducción del bug que falla antes/pasa después cuando proceda, tests funcionales y de regresión protegidos, restricciones originales y revisión del diff/alcance. Aplicar parches exportados en entornos limpios. El juez del pipeline es una fase facturable, **no la definición exclusiva de verdad**; contrastar su veredicto contra evaluación externa. Revisión ciega al brazo cuando sea posible.

Registrar por episodio y lote:

```text
task_id, tipo, snapshot, brazo, repetición, estado_tarjeta, N_real
árbol de llamadas, request_id, rol, modelo, uso/cargo, precio y modalidad
entrada ordinaria / escritura por TTL / lectura de caché / salida facturable
construcción, consumo, coordinación, compactación, juez y reparaciones
aceptación autónoma/asistida, regresiones, falsos positivos del juez
lecturas originales, relecturas, referencias rotas, omisiones/contradicciones
invalidez detectada/no detectada, actualizaciones y número de reutilizaciones
latencia de pared p50/p95, primera edición útil, minutos humanos activos
```

Presentar gasto agregado, tasa de aceptación y **CPA de todos los intentos**, frío/caliente y por tipo de tarea. Para lotes reutilizados: `coste_construcción + actualizaciones + todos_los_usos`, no asignar a cada uso todo el coste inicial ni omitirlo en todos. Añadir cómputo/herramientas y trabajo humano como CPA operativo separado. Si no hay aceptaciones, reportar gasto y cero éxitos, no un cociente finito.

Predefinir margen de no inferioridad de aceptación y ahorro mínimo relevante. Comparar diferencias emparejadas y su incertidumbre por tarea; para C, mantener juntas observaciones de un mismo lote/tarjeta al remuestrear. Mostrar «solo A», «solo variante», «ambos», «ninguno». Menos dólares con menos aceptación no demuestra eficiencia a calidad constante; puede requerir evaluar el fallback completo. No seleccionar retrospectivamente el mejor intento ni declarar equivalencia porque una prueba no resulte significativa.

**Regla de adopción propuesta:** E o C reemplazan A en un estrato cuando superan el criterio de calidad predeclarado y mejoran economía o latencia con incertidumbre tolerable. Si el intervalo permite decisiones opuestas, resultado inconcluso. El objetivo no es demostrar que resumir gana, sino encontrar cuándo la transformación de evidencia se paga.

### Gaps

- Este protocolo está diseñado, no ejecutado. No hay cifras locales que permitan recomendar un N, longitud de tarjeta, umbral de compactación o modelo óptimo.
- La aceptación automatizada puede no cubrir mantenibilidad o requisitos implícitos; deben explicitarse antes y registrar revisión humana, sin cambiar el criterio por brazo.
- Cobertura documental deliberadamente acotada a siete fuentes primarias mediante URLs directas; sin buscador web ni revisión exhaustiva de literatura hasta noviembre de 2026. Se eligió S5 como evidencia de coding relevante y verificada, sin atribuir resultados a SWE-Pruner no comprobados.
- **Conclusión:** la pregunta del usuario acierta sobre aislamiento y amortización potencial. La extensión al informe previo es que un scout puede ser rentable incluso con un solo uso si sustituye suficiente exploración cara; también puede encarecerlo. La hipótesis debe resolverse sumando el pipeline completo y verificando que la información comprimida conserva la aceptación.
