# Construye menos harness y exige evidencia

**Un harness mínimo competente necesita un bucle modelo–herramienta–observación, acceso fiable al repositorio, contexto selectivo, límites de ejecución, trazas y verificación del resultado.** AGENTS.md, skills, MCP y subagentes justifican su coste cuando corrigen una carencia concreta y mejoran aceptación, coste total o tiempo bajo condiciones comparables. El objetivo económico es el **coste por tarea aceptada**, no minimizar herramientas, tokens visibles o líneas del runtime. Que Nahual haya costado más ante la misma petición no identifica la causa ni demuestra que produjera un resultado equivalente. Sin código, configuración ni trazas de Nahual, todos los mecanismos propuestos aquí son hipótesis. La decisión práctica es instrumentar ambos sistemas, compararlos mediante tareas emparejadas y retirar componentes de uno en uno antes de optimizar o reconstruir el harness.

*Alcance y método.* Síntesis de las tres notas entregadas —arquitectura, costes y evaluación— y comprobación directa de las fuentes primarias clave, consultadas el **4 de noviembre de 2026**. No hay investigación anterior ni experimentos propios. «Gentle shell» significa aquí **harness mínimo conceptual**, no un producto; «con criterio» exige juicio crítico. La cobertura paralela de esta investigación no constituye evidencia de que delegar sea rentable en las tareas de programación del usuario. Los enlaces a documentación y ramas `main` son fuentes vivas, no snapshots históricos inmutables.

## 1. Un núcleo pequeño necesita feedback, límites y trazabilidad

Conviene separar tres objetos. El **modelo** es el componente generativo servido con una versión y parámetros determinados. El **harness** construye su contexto, procesa respuestas, ejecuta herramientas, administra estado y decide cuándo continuar o terminar. El **agente** es el sistema en funcionamiento: modelo y harness actuando sobre un entorno. Otro sistema, el *harness de evaluación*, prepara tareas, registra ejecuciones y califica resultados. Por eso, cambiar de cliente y modelo simultáneamente permite comparar productos, pero no aislar el efecto del harness ([Anthropic, evaluación de agentes](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)).

La arquitectura mínima propuesta para coding local es:

```text
objetivo + aceptación + mapa breve del proyecto
                      ↓
              contexto activo selectivo
                      ↓
modelo → acción validada → ejecutor → observación → modelo
            límites          repo          registro
                      ↓
          fin / bloqueo / presupuesto agotado
                      ↓
           verificación externa + diff
```

Para operar hacen falta un adaptador del proveedor, un bucle, herramientas capaces de leer/buscar/editar/ejecutar y un workspace preparado. Para operar **con criterio** hacen falta además contratos claros —rutas, directorio de trabajo, errores y códigos de salida—, timeout por comando, cancelación, presupuesto global y reintentos acotados. La shell local no es por sí misma un sandbox: el aislamiento debe elegirse según el entorno. La trayectoria debe conservar configuración, llamadas y resultados; la salida entregada al modelo puede estar acotada, dejando el contenido íntegro recuperable. Son recomendaciones de diseño, respaldadas por implementaciones mínimas que ya incluyen límites y serialización, no un estándar universal ([mini-SWE-agent, código del agente](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/agents/default.py)).

**Shell-only es una elección de interfaz, no una condición de minimalismo.** Mini-SWE-agent usa bash e historial lineal; Pi construye su conjunto de coding con `read`, `bash`, `edit` y `write`. Ambos muestran arquitecturas pequeñas inspeccionables. Una herramienta de edición aumenta el runtime y puede reducir errores de quoting, reparaciones y vueltas del modelo; una shell permite filtrar datos y agrupar operaciones sin otra integración. La comparación relevante es el trabajo completo, no contar funciones ([mini-SWE-agent, README](https://github.com/SWE-agent/mini-swe-agent); [Pi, herramientas](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/src/core/tools/index.ts)).

El contexto inicial debe contener objetivo, restricciones, criterios de aceptación, comandos de comprobación y un mapa breve; código y referencias se leen según necesidad. Hay que distinguir **persistencia del producto**, **trayectoria de ejecución** y **conocimiento durable del proyecto**. Guardar mensajes no restaura dependencias o procesos. Checkpoints, reanudación y compactación se justifican en trabajo largo; una base vectorial o memoria automática no son requisitos iniciales. Finalmente, terminar el bucle no equivale a resolver: tests pertinentes, inspección del diff y requisitos externos sostienen la aceptación, complementados por revisión humana cuando corresponda ([Anthropic, patrones de agentes](https://www.anthropic.com/engineering/building-effective-agents)).

## 2. Las fuentes prueban posibilidades, no ahorro universal

La jerarquía de evidencia debe ajustarse a la pregunta. **Código inspeccionable prueba cómo se implementa algo; documentación oficial define contratos; un benchmark caracteriza una distribución y presupuesto; un estudio de caso describe una experiencia contextual.** Para decidir sobre Nahual, una comparación local controlada, con trazas y aceptación verificable, tiene más valor que una promesa general del proveedor. Ninguna de estas categorías demuestra por sí sola causalidad económica para el usuario.

Mini-SWE-agent anuncia unas cien líneas para su clase central y **más del 74 % en SWE-bench Verified**. Es una afirmación del proyecto, no una medición reproducida aquí: hay código adicional de modelo, entorno y ejecución, y no se auditó una fila completa con modelo, commit, presupuesto y trayectorias que permita adoptar ese porcentaje como resultado propio. El sitio oficial identifica Verified como 500 problemas filtrados por humanos y Bash Only como evaluaciones bajo el mismo entorno mini-SWE-agent. Esto respalda exigir un baseline sencillo; no demuestra que quitar herramientas reduzca la factura ni que el resultado se transfiera a productos completos o mantenimiento prolongado ([README oficial](https://github.com/SWE-agent/mini-swe-agent); [SWE-bench, metodología y leaderboard](https://www.swebench.com/)).

El caso de OpenAI del 11 de febrero de 2026 describe un producto interno con aproximadamente un millón de líneas, unas 1.500 PR fusionadas y una estimación propia de una décima parte del tiempo manual. **No es un ensayo controlado de productividad ni de coste API.** Su contribución útil es concreta: sustituyeron un gran manual por un AGENTS.md breve que enlaza documentación, y convirtieron invariantes en comprobaciones mecánicas. También añadieron observabilidad y herramientas de UI ante cuellos de botella reales; los autores advierten que la autonomía depende de esa inversión. Un runtime pequeño y un repositorio rico en feedback son compatibles ([OpenAI, harness engineering](https://openai.com/index/harness-engineering/)).

En consecuencia, un titular de rendimiento exige revisar modelo y esfuerzo, dataset, presupuesto, número de intentos, selección de candidatos, criterio de éxito, costes y versiones. `pass@k` acredita encontrar al menos una solución entre varios intentos; no acredita que el usuario pueda reconocerla gratis. También importan exposición de tareas públicas al entrenamiento, cobertura incompleta de tests y diferencias frente al trabajo real. La evaluación debe juzgar el estado final, no la afirmación del agente ni una secuencia de herramientas innecesariamente rígida ([Anthropic, evaluación de agentes](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)).

## 3. Cada capa debe pagar una carencia identificada

La regla propuesta es **añadir capacidad ante un fallo observado y conservarla si su valor incremental compensa inferencia, latencia y mantenimiento**. Primero conviene considerar un script determinista: una operación repetible no necesita necesariamente otro razonamiento del modelo. Anthropic recomienda empezar por la solución más simple y aumentar complejidad cuando mejore resultados demostrablemente; es orientación de ingeniería del proveedor, no una ablación universal ([Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)).

| Capa | Cuándo justifica su coste | Evidencia que exigir |
|---|---|---|
| **AGENTS.md** | Convenciones y comandos del proyecto evitan redescubrimiento o incumplimientos recurrentes. | Menos errores/relecturas y mejor aceptación; contenido vigente, breve y sin duplicación. |
| **Skills** | Un procedimiento especializado recurrente requiere instrucciones, referencias o scripts que sobran en el contexto habitual. | Activaciones pertinentes y omisiones; coste del catálogo y del contenido cargado; calidad y llamadas evitadas. |
| **MCP** | Se necesita una integración reutilizable con servicio, datos o estado externo. | Acceso y operaciones fiables frente a CLI/API; esquemas cargados, descubrimiento, latencia y mantenimiento. |
| **Subagentes** | Hay subtareas independientes o contexto especializado cuyo valor compensa coordinación e integración. | Aceptación, tiempo de pared, conflictos y coste agregado de padre e hijos. |

AGENTS.md funciona mejor como mapa del proyecto que como enciclopedia; las reglas comprobables deben migrar a tests o linters. No existe una longitud óptima universal: las aproximadamente cien líneas del caso de OpenAI son una decisión local. Un archivo en disco no consume tokens por existir; el coste aparece al incorporarlo al contexto. Hay que inspeccionar carga efectiva, alcance y precedencia, no inferirlos del nombre del archivo ([OpenAI, conocimiento del repositorio](https://openai.com/index/harness-engineering/)).

Una **skill empaqueta conocimiento procedural; MCP conecta capacidades y datos**. Pueden complementarse, pero no son sustitutos. La arquitectura de skills documentada por Anthropic precarga nombre y descripción, lee el cuerpo cuando resulta pertinente y carga referencias después: «instalada» no significa «completa en cada petición». Tampoco todos los esquemas MCP deben estar precargados: la carga diferida evita parte del contexto inicial, a cambio de descubrimiento adicional. Anthropic reporta una reducción del contexto de unas 77.000 a 8.700 tokens en su escenario de biblioteca grande; no representa una reducción universal de factura ni un resultado sobre Nahual ([Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills); [Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)).

Delegar merece una exigencia especial: **paralelismo reduce ruta crítica, no necesariamente trabajo total**. Cada hijo necesita contexto, ejecuta llamadas y devuelve material que debe integrarse. En su sistema de investigación, Anthropic reconoce duplicación y menor paralelismo real en muchas tareas de código. Sus resultados multiagente no establecen rentabilidad para programación. La cobertura paralela utilizada para preparar estas notas tampoco compara contra investigación secuencial ni mide economía de las tareas del usuario ([Anthropic, sistema de investigación multiagente](https://www.anthropic.com/engineering/multi-agent-research-system)).

## 4. El sobrecoste de Nahual exige una contabilidad completa

Primero hay que precisar qué significa «costó más»: cargo API, estimación del cliente, consumo de suscripción, tiempo transcurrido o trabajo humano. Misma petición no garantiza mismo modelo, trayectoria, alcance de verificación o calidad. **No hay evidencia para atribuir a Nahual ninguno de los mecanismos siguientes**, ni para ordenar su probabilidad.

| Hipótesis | Señal discriminante en las trazas |
|---|---|
| Más instrucciones o duplicados | Tamaño por bloque y hashes repetidos de AGENTS, skills y prompts. |
| Resultados demasiado extensos | Tokens retenidos de lecturas/logs y crecimiento del contexto entre llamadas. |
| Peor reutilización de caché | Lecturas/escrituras efectivas, prefijo cambiante, configuración y TTL. |
| Más razonamiento, vueltas o recuperación | Salida facturable, llamadas, errores, reintentos, resúmenes y trabajo repetido. |
| Delegación o llamadas auxiliares | Árbol padre–hijo, modelos utilizados, solapamiento y síntesis. |
| Condiciones económicas o alcance distintos | Tarifas/modo efectivos, comprobaciones realizadas y aceptación independiente. |

La contabilidad propuesta suma **todas** las llamadas del episodio, incluidas planificación, compactación, routers, hijos y reintentos cobrados. Con precios por millón:

```text
C_API = Σ_j [(U_j·pU_j + Σ_t W_jt·pW_jt + H_j·pH_j
              + O_j·pO_j) / 1.000.000 + F_j]
```

`U` es entrada ordinaria, `W_t` escritura de caché por categoría/TTL, `H` lectura de caché y `O` salida facturable total; las categorías de entrada deben ser **disjuntas**. `F` recoge cargos adicionales no incluidos. Las tarifas son las efectivas por modelo, modalidad y condición contractual; aplicar bandas o descuentos reales cuando correspondan. No se fijan precios actuales ni se reconstruye la factura histórica con condiciones de hoy.

La normalización evita un error importante. En Claude Messages, la documentación define entrada total como `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`: `input_tokens` no contiene toda la entrada. En OpenAI Responses, `input_tokens` sí es total; se restan lecturas y escrituras desglosadas, cuando apliquen, para obtener entrada ordinaria. No sumar simultáneamente escritura total y sus subtotales, ni añadir razonamiento otra vez si ya está incluido en salida facturable. Las reglas deben verificarse contra endpoint y versión concretos; incluso las políticas de escritura cambian entre modelos ([Claude, contadores de caché](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#tracking-cache-performance); [OpenAI, contabilidad de caché](https://platform.openai.com/docs/guides/prompt-caching#monitor-cache-performance)).

Un prefijo estable no garantiza acierto; importan mínimos, breakpoints, retención y disponibilidad. La caché tampoco elimina el contenido del contexto lógico. Por ello, abreviar un prompt no garantiza ahorro monetario y conservar historial no es gratis. Deben conciliarse contadores con cargos atribuibles, contando cada hijo una vez si el SDK ya agrega su gasto. Un error HTTP no demuestra automáticamente una llamada facturada completa.

La métrica económica principal propuesta es:

```text
CPA_API = gasto API de todos los episodios / episodios aceptados
CPA_operativo = (API + herramientas + cómputo + trabajo humano activo)
                / episodios aceptados
```

Añadir implantación y mantenimiento con volumen y horizonte explícitos; separar el coste de construir la evaluación. Incluir fracasos y todos los intentos de la política real. Si no hay aceptadas, informar gasto y ausencia de éxitos, sin cociente finito. No promediar únicamente ejecuciones exitosas. Un sistema más caro por intento puede salir más barato por aceptación; aun así deben acompañarse CPA, tasa de aceptación, regresiones, tiempo de pared y minutos humanos, para no ocultar pérdida de cobertura o calidad.

## 5. Una comparación emparejada convierte hipótesis en decisiones

### Congelar dos sistemas comparables

Definir **B**, baseline mínimo competente, y **N**, Nahual completo, con versiones o hashes. Para aislar personalizaciones, usar cuando sea posible el mismo bucle base y cambiar el paquete de contexto/herramientas. Para elegir producto, comparar clientes completos y declarar diferencias. Igualar modelo/snapshot, proveedor, esfuerzo, parámetros compatibles, prompt literal, commit inicial, dependencias, permisos, red y criterios de aceptación. Fijar el mismo techo global de dinero/tiempo para padre e hijos; igualar techo no obliga a igualar gasto. Registrar qué límite terminó cada episodio.

El evaluador común debe ejecutar el parche exportado en un entorno limpio y comprobar funcionalidad, regresiones y requisitos de alcance/mantenibilidad acordados. Proteger las comprobaciones externas de modificaciones del agente; verificar que realmente se ejecutaron. Para bugs, validar que la reproducción falla antes y pasa después. La reparación humana se registra como aceptación asistida y añade coste, sin convertir retrospectivamente el intento en éxito autónomo. Estas medidas concretan la evaluación de resultados y entornos aislados recomendada por Anthropic ([guía primaria](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)).

### Emparejar tareas, repetir y controlar estado

Empezar reconstruyendo la tarea que motivó la duda y ampliar a una muestra del backlog: correcciones localizadas, cambios multifichero, pequeñas funciones y trabajo largo si es habitual. Incluir casos que necesiten una extensión y casos que no. Separar piloto de tareas reservadas para decidir. Como arranque operativo, **12 tareas con 3 repeticiones por variante** permiten depurar medición; es una propuesta, no garantía de potencia estadística. Dimensionar la campaña final según variabilidad, ahorro relevante y presupuesto.

Cada par B/N arranca desde snapshots independientes; aleatorizar e intercalar orden para reducir efectos de horario o carga del proveedor. Una repetición experimental mide variabilidad desde cero; un reintento operativo pertenece al episodio y se paga. No elegir el mejor parche retrospectivamente. Separar arranque frío y uso caliente de prompt, contando calentamiento y amortización declarada; una sesión nueva no vacía necesariamente caché remota. Registrar aciertos reales, posible calentamiento cruzado y estado de dependencias/builds por separado. Si el frío no es verificable, etiquetarlo así.

Publicar aceptación, gasto completo, CPA y tiempo humano, además de diagnósticos de tokens, llamadas, errores y parada. Mostrar «solo N», «solo B», «ambos» y «ninguno», con resultados por tipo de tarea. Para incertidumbre, remuestrear pares por tarea conservando juntas sus repeticiones; no tratar cada llamada como observación independiente. Fijar antes tamaño, presupuesto y regla de parada. Si la incertidumbre permite decisiones económicas opuestas, el resultado es **inconcluso**; más repeticiones de pocas tareas no sustituyen diversidad.

### Ablacionar sin confundir capacidad con mecanismo

Después de B contra N, retirar de N **un componente cada vez**: instrucciones opcionales/duplicados, skills, MCP opcionales y delegación. Mantener los requisitos comunes. Si MCP da información exclusiva, comparar también igual información vía CLI/API; si AGENTS contiene requisitos exclusivos, ofrecerlos por otro canal para aislar su mecanismo. Separar catálogo de skills, cuerpos cargados y activación. Retirar una capa estima su efecto condicionado al resto: no sumar ahorros como independientes. Investigar interacciones solo donde las trazas lo justifiquen y confirmar la configuración elegida en tareas reservadas nuevas.

Conservar una capa cuando mejore aceptación o ahorre coste/tiempo suficiente en los estratos relevantes, incluyendo mantenimiento. Si aumenta coste y aceptación, calcular coste incremental por aceptación adicional y contrastarlo con valor o fallback humano. Si reduce ambos, evaluar la política completa de rescate. Los umbrales tolerables son decisiones del usuario; una diferencia no detectable no demuestra equivalencia.

### Datos concretos que aportar a continuación

- **Un par real Nahual/baseline:** petición literal, fecha, identificador de ambos harnesses, versiones/configuración y definición de «más caro».
- **Estado inicial y entregables:** commit o snapshot, dependencias, diff final de cada ejecución, pruebas y criterio de aceptación; indicar ayuda y reparación manual.
- **Peticiones y respuestas exportadas:** timestamps, `request_id`, modelo/proveedor/endpoint, parámetros, mensajes efectivos accesibles, herramientas/resultados y `usage` íntegro.
- **Contexto y orquestación:** AGENTS aplicables, catálogo/cuerpos de skills, esquemas MCP cargados, compactaciones, retries y árbol de hijos con llamadas auxiliares.
- **Contabilidad:** cargos atribuibles y tarifas de aquella ejecución, política y contadores de caché, cómputo/herramientas pagadas y minutos humanos. Omitir credenciales; marcar partes no exportables sin inventar su contenido.

## Conclusión

La siguiente inversión útil para Nahual es **hacer observable una comparación reproducible**. Si el gasto adicional se concentra en contexto repetido sin mejora de aceptación, habrá una intervención localizada; si compra verificaciones o éxitos que el baseline no consigue, eliminarlo puede empeorar la economía. Si cambian modelo o facturación, la explicación pertenecerá a otro nivel del sistema. Las trazas permiten escoger entre esas posibilidades sin convertir preferencias arquitectónicas en diagnósticos.

El criterio de minimalismo más defendible es mantener **un núcleo estable y extensiones que ganen su permanencia**. Un harness propio aporta valor cuando ofrece control o capacidades necesarias a un coste total aceptable. Esa afirmación solo se vuelve económica al incluir intentos fallidos, aceptación externa, revisión humana y mantenimiento en la misma decisión.
