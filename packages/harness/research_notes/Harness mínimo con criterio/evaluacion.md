# Evaluación de harnesses mínimos y elaborados: Nahual frente a baseline

## 1. ¿Qué se compara y qué permite concluir la evidencia?

### Takeaway

La comparación relevante es entre dos sistemas completos bajo condiciones controladas, con el mismo modelo, y con éxito definido por aceptación verificable. Un resultado de benchmark mide desempeño en sus tareas y reglas: no establece por sí solo cuánto le cuesta al usuario obtener trabajo aceptado. [Anthropic: evaluaciones de agentes](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents); [METR: estudio original](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/).

**Corte de investigación: 4 de noviembre de 2026.** Se consultaron directamente las URL citadas, sin herramienta de búsqueda. Las páginas de documentación son mutables; las fechas de publicación solo se indican cuando la fuente las muestra. No se han ejecutado experimentos ni hay trazas reales del usuario. No se ha inspeccionado la implementación de Nahual: las variantes de más abajo son propuestas, no descripciones confirmadas del producto.

### Cited Findings

- **Modelo, agente y harness no son intercambiables.** Anthropic define el *agent harness* o *scaffold* como el sistema que procesa entradas, orquesta llamadas a herramientas y devuelve resultados; evaluar un agente implica evaluar modelo y harness juntos. Distingue además el *evaluation harness*: infraestructura que ejecuta tareas, registra pasos, califica y agrega resultados. Una tarea tiene entradas y criterios de éxito; un *trial* es un intento; el resultado es el estado final del entorno, no lo que el agente declara haber logrado. Publicado el **9 de enero de 2026**. [Fuente](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
- **La variabilidad exige múltiples intentos.** La misma fuente recomienda repetir trials, distingue `pass@k` —al menos un éxito entre k intentos— de `pass^k` —todos los k intentos tienen éxito— y advierte de entornos compartidos que introducen correlación o ventajas por estado residual. También recomienda evaluar el resultado sin imponer secuencias de herramientas innecesariamente rígidas. [Fuente](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
- **Las evals deben ser específicas del uso y calibradas con juicio humano.** OpenAI recomienda definir objetivo, dataset, métricas y comparación; registrar interacciones y evitar conjuntos que no reflejen el tráfico real. Sus umbrales numéricos ilustrativos de otros dominios no son estándares para agentes de programación. La página consultada también anuncia la retirada de su plataforma Evals; este protocolo aprovecha la metodología y no requiere ese servicio. [Documentación oficial](https://platform.openai.com/docs/guides/evaluation-best-practices).
- **SWE-bench mide resolución de issues con parches en repositorios.** Usa problemas de GitHub y un evaluador basado en Docker. SWE-bench Verified tiene 500 problemas verificados por ingenieros; esto no convierte su distribución en la del usuario ni elimina todas las limitaciones del evaluador. [Descripción oficial](https://www.swebench.com/SWE-bench/); [referencia del evaluador](https://www.swebench.com/SWE-bench/reference/harness/).
- **Resolución y no regresión son dimensiones distintas.** En el código consultado, `get_resolution_status` exige éxito completo en los grupos `FAIL_TO_PASS` y `PASS_TO_PASS` para resolución completa. Hay detalles de parsing, tipos de evaluación y tratamiento de estados que dependen de versión; no debe sustituirse el evaluador oficial por una interpretación superficial de «todos los tests verdes». [Código primario, rama mutable `main`](https://raw.githubusercontent.com/SWE-bench/SWE-bench/main/swebench/harness/grading.py).
- **Cuidado con resultados cacheados.** La documentación de SWE-bench dice que la caché de resultados usa `run_id` e `instance_id`, sin considerar el contenido del diff. Un parche distinto con esos mismos identificadores puede recibir el resultado anterior. La caché de imágenes Docker es otro mecanismo separado. [Referencia oficial](https://www.swebench.com/SWE-bench/reference/harness/).
- **Harbor ofrece una estructura útil sin definir la economía del usuario.** Una tarea se compone de instrucciones, entorno y script verificador; un trial es un intento del agente. Sus jobs permiten configurar agente, modelo, concurrencia, intentos y reintentos y guardar la configuración. Es infraestructura de evaluación; su reward no equivale automáticamente a aceptación humana o rentabilidad. [Formato de tareas](https://docs.harborframework.com/tasks/overview.md); [ejecución de jobs](https://docs.harborframework.com/jobs/run-a-job.md).
- **METR no demuestra que «la IA ralentiza siempre».** Su estudio publicado el **10 de julio de 2025** aleatorizó acceso a IA en 246 tareas de 16 desarrolladores experimentados que trabajaban en repositorios conocidos; encontró un 19 % más de tiempo en aquella condición y contexto. La propia fuente excluye generalizaciones a la mayoría del desarrollo, a otros dominios o a modelos futuros. Explica que tests algorítmicos, expectativas de revisión humana y asistencia interactiva miden cosas diferentes. [Estudio original y limitaciones](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/).
- **La actualización importa para el corte de 2026.** El **24 de febrero de 2026**, METR informó que su experimento posterior daba una señal poco fiable del efecto actual: rechazo a participar sin IA, selección de tareas, cambio de remuneración y dificultades para medir tiempo al usar agentes concurrentes. No corresponde presentar el 19 % de 2025 como una estimación vigente para Nahual, ni los resultados posteriores como una aceleración precisa establecida. [Actualización primaria](https://metr.org/blog/2026-02-24-uplift-update/).

### Inferences

**Definiciones operativas propuestas para este experimento:**

| Concepto | Definición que se registrará |
|---|---|
| Modelo | Identificador/versionado del modelo servido, proveedor, endpoint y parámetros de generación/razonamiento. Es el componente generativo, no el producto completo. |
| Agente | Modelo ejecutándose en un bucle que observa resultados, decide acciones y utiliza herramientas hasta terminar. |
| Harness del agente | Cliente/bucle, instrucciones, construcción y compactación de contexto, herramientas, permisos, memoria, skills, MCP, delegación y reglas de parada. |
| Harness de evaluación | Runner externo común: prepara snapshots, lanza variantes, recoge trazas, verifica parches y calcula métricas. |
| Mínimo/elaborado | Etiquetas descriptivas que deben traducirse a un manifiesto de componentes; no niveles universales de calidad. |

Estas definiciones adaptan las distinciones de [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents). El resultado defendible será «esta configuración tuvo este coste/aceptación en esta muestra y presupuesto», no «menos instrucciones son siempre mejores» ni «más herramientas producen más productividad».

Conviene responder dos preguntas por separado:

1. **Efecto de la configuración Nahual:** mismo cliente/bucle base y mismo modelo, cambiando el paquete de instrucciones/herramientas que constituye Nahual. Permite atribuir mejor diferencias a ese paquete.
2. **Elección del producto que usará la persona:** Nahual frente a otro cliente completo, con diferencias documentadas. Es una comparación válida de sistemas, pero mezcla efectos de interfaz, harness, herramientas y configuración.

Primero ejecutar la comparación controlada; después, si resulta relevante, comparar las configuraciones de uso habitual. Cambiar también de modelo responde una tercera pregunta, de sistema/precio, no una ablación pura de harness. Esta separación es una propuesta metodológica basada en la evaluación conjunta modelo+harness de [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).

### Gaps

- No hay evidencia empírica recogida aquí de superioridad económica de Nahual o de un baseline concreto.
- No conocemos la distribución de trabajo, criterios de aceptación, tarifa humana, contrato del proveedor ni frecuencia real de caché del usuario. No se pueden calcular ahorro esperado, pesos de tareas o tamaño muestral definitivo.
- Las fuentes consultadas son una selección dirigida de fuentes primarias, no una revisión exhaustiva de todo lo publicado hasta la fecha de corte. Los benchmarks públicos pueden además tener exposición en entrenamiento; no se ha medido contaminación de los modelos que se vayan a elegir.

## 2. ¿Cómo ejecutar una comparación controlada y observable?

### Takeaway

Propuesta: tareas emparejadas, snapshots independientes, orden aleatorio, aceptación prefijada y repeticiones que midan variabilidad. Separar el piloto usado para depurar del conjunto reservado para decidir, y separar las repeticiones experimentales de los reintentos que tendría un flujo de trabajo real. La propuesta aplica aislamiento, múltiples trials y evaluación del resultado recomendados por [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents), con tareas versionadas como en [Harbor](https://docs.harborframework.com/tasks/overview.md).

### Cited Findings

- Anthropic recomienda tareas inequívocas con solución de referencia, conjuntos equilibrados, entornos limpios, verificadores resistentes a atajos y lectura de transcripciones para distinguir fallos del agente de fallos de la evaluación. Los jueces LLM requieren calibración humana y no sustituyen pruebas ejecutables cuando estas son posibles. [Fuente](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
- Harbor separa instrucciones, entorno, solución y tests y permite versionar configuraciones. Sus opciones de intentos y reintentos son controles distintos: se debe verificar qué significa cada uno en la versión instalada antes de automatizar una campaña. [Tareas](https://docs.harborframework.com/tasks/overview.md); [jobs](https://docs.harborframework.com/jobs/run-a-job.md).
- La caché de prompts reutiliza prefijos: no es memoria semántica de una solución. Las definiciones de herramientas, instrucciones e historial pueden formar parte del prefijo. Las reglas de lectura/escritura, duración, campos de usage y tarifas dependen del modelo y plataforma. No basta contar tokens visibles ni asumir que «nueva sesión» significa caché fría. [Claude: caché](https://platform.claude.com/docs/en/build-with-claude/prompt-caching); [OpenAI: caché](https://platform.openai.com/docs/guides/prompt-caching).

### Inferences

Todo lo que sigue es un **protocolo propuesto**, no un procedimiento validado específicamente para Nahual ni un estándar de tamaños o umbrales.

#### A. Congelar el contrato experimental

Antes de ver resultados, completar una ficha con dos variantes: **B = baseline mínimo competente** y **N = Nahual**, ambas con versión o hash. El baseline debe poder leer, buscar, editar y ejecutar las pruebas necesarias; vaciarlo de capacidades esenciales solo construiría un rival artificial.

| Control | Qué igualar y registrar |
|---|---|
| Modelo y proveedor | Mismo identificador/snapshot servido, endpoint, región cuando aplique y modo de servicio; detectar alias cambiantes y actualizaciones. |
| Generación | Mismo esfuerzo de razonamiento, temperatura y parámetros compatibles, límite por respuesta y ventana disponible. Una seed, si existe, no garantiza equivalencia entre trayectorias distintas. |
| Precio | Mismo plan y reglas de facturación; moneda, fecha de consulta, descuentos, batch/prioridad, contexto largo y caché. Guardar referencia tarifaria y gasto realizado. |
| Repositorio y tarea | Mismo commit inicial, prompt literal, adjuntos, fixtures y restricciones. Sin parches, conversaciones ni historia de soluciones de corridas anteriores. |
| Entorno | Misma imagen/digest, dependencias bloqueadas, SO/arquitectura, CPU/RAM, red y datos externos capturados cuando sea posible, credenciales/permisos equivalentes. |
| Presupuesto | Mismo techo global por episodio en dinero y tiempo; límites de llamadas/tokens/reintentos documentados. Presupuesto del padre más todos los hijos, no por agente. |
| Interacción humana | Primero modo autónomo para aislar el sistema. Para modo asistido, mismo protocolo de ayuda, disponibilidad y registro del tiempo activo. |
| Evaluación | Mismos tests externos, rúbrica, plazo de revisión y política de clasificación de fallos. Revisor ciego a la variante en lo posible. |

Igualar techos no exige gastar lo mismo ni producir la misma trayectoria: el uso eficiente del presupuesto es parte del resultado. Fijar demasiados límites simultáneos puede hacer que uno domine; registrar qué límite termina cada episodio. Si se estudian varios presupuestos, usar una parrilla prefijada y mostrar la frontera coste/aceptación, sin escoger retrospectivamente el presupuesto ganador.

#### B. Crear una muestra provisional sin inventar trazas

Construir tareas desde issues/backlog relevantes y casos diseñados por una persona que conozca el dominio. Etiquetar procedencia: real pendiente, reconstruida de historial o sintética. Los issues históricos pueden ser conocidos por el modelo; no dar acceso al parche resuelto ni a commits posteriores. Incluir tareas públicas de SWE-bench/Harbor como estrato de calibración, no como sustituto automático del trabajo propio.

| Tipo de tarea | Qué debe estresar | Evidencia de aceptación propuesta |
|---|---|---|
| Corrección localizada | Diagnóstico y edición proporcionada | Reproducción que falla antes y pasa después; regresiones relevantes. |
| Cambio multifichero | Navegación e invariantes entre módulos | Tests de integración/API y compatibilidad explícita. |
| Funcionalidad pequeña | Convertir requisitos en comportamiento | Casos nominales, bordes y errores definidos antes del intento. |
| Refactor | Preservación de comportamiento | Suite existente más invariantes del cambio solicitado. |
| Test/build/dependencias | Uso de terminal y entorno | Instalación/build reproducible y comprobación del artefacto. |
| Investigación sin cambio | Comprensión, localización y explicación | Respuesta contrastada con código y referencias verificables. |
| UI, solo si forma parte del trabajo | Comportamiento e integración visual | Flujos ejecutables más revisión con rúbrica o capturas comparables. |
| Trabajo largo o reanudado | Compactación, persistencia, delegación | Hitos y aceptación final; estrato separado del trabajo corto. |

Etiquetar además repositorio, lenguaje, dificultad estimada antes del experimento, cantidad de contexto, necesidad de herramientas externas y duración esperada. Incluir casos donde una skill/MCP/delegación ayuda y casos donde no hace falta: de otro modo se premia activar componentes siempre. No fabricar frecuencias «representativas»: publicar resultados por estrato y escenarios de pesos hasta disponer de datos reales.

Dividir en **piloto/desarrollo** y **evaluación reservada**. En el piloto se corrigen tareas ambiguas, entornos rotos y trazas incompletas. Después se congelan configuraciones y verificadores. Cambiar Nahual tras ver el conjunto reservado convierte ese conjunto en desarrollo; una nueva decisión requiere tareas reservadas nuevas.

#### C. Definir aceptación antes de ejecutar

Una tarea se acepta cuando satisface todos sus requisitos obligatorios y la revisión requerida, sin exceder la política de intervención del episodio. Registrar por separado:

- corrección funcional y casos límite;
- ausencia de regresiones cubiertas por la suite acordada;
- alcance, compatibilidad, estilo/mantenibilidad y documentación cuando sean requisitos;
- aprobación humana y minutos de revisión/retrabajo.

Los tests finales deben correr sobre el parche exportado en un entorno limpio con verificador protegido de modificaciones del agente. Comprobar que realmente se ejecutaron; una suite vacía, un skip indebido o una afirmación «tests passed» no acreditan resolución. Validar una solución de referencia y, para bugs, que el caso de reproducción falla en el estado inicial. No exigir coincidencia textual con el parche de referencia ni llamadas a herramientas específicas salvo que sean un requisito legítimo de la tarea.

Si hay reparación manual, etiquetar **aceptación asistida** y sumar su coste; no contar el resultado como éxito autónomo original. Una salida parcialmente útil recibe una etiqueta diagnóstica, no una fracción de tarea aceptada en la métrica principal. Un juez LLM puede ayudar a revisar, con versión/rúbrica fijas y calibración humana; no debe ser el único árbitro de corrección de código cuando hay pruebas ejecutables.

#### D. Emparejar, repetir y analizar sin pseudorreplicación

1. Para cada tarea, ejecutar B y N desde clones/sandboxes independientes del mismo snapshot; aleatorizar el orden B/N por bloque de tarea, repetición y condición de caché. Intercalar variantes para no confundirlas con carga del proveedor u hora del día.
2. Repetir ambas variantes el mismo número de veces prefijado. Por ejemplo, **un piloto de 12 tareas con 3 repeticiones por variante** puede comprobar viabilidad; es una propuesta de arranque, **no** evidencia de potencia suficiente ni umbral establecido. La campaña final se dimensiona según variación observada, efecto económicamente relevante y presupuesto.
3. Una repetición científica vuelve al inicio y mide variabilidad; no es un reintento gratuito que se pueda seleccionar después. Si el producto permite reintentos, definir un **episodio** con máximo de intentos y regla de selección/parada realista. Cada repetición del experimento ejecuta ese episodio completo y carga todos sus costes.
4. Registrar diferencias emparejadas de aceptación, coste y minutos humanos. Publicar casos «solo N», «solo B», «ambos» y «ninguno», y probabilidades de aceptación por tarea. No comparar únicamente el mejor intento o los intentos exitosos.
5. Para incertidumbre, una opción es bootstrap emparejado por tarea: remuestrear tareas conservando juntas ambas variantes y sus repeticiones, y recalcular diferencias y ratios. Si se pretende generalizar entre repositorios, considerar agrupación por repositorio; con pocos repositorios la evidencia sobre esa generalización será débil. No tratar cada llamada LLM o cada test como observación independiente.
6. Distinguir variabilidad entre tareas de variabilidad entre ejecuciones. Más repeticiones no sustituyen cobertura de tareas; más tareas con un único intento tampoco caracterizan bien la estabilidad por tarea.

**Criterios de parada propuestos:** fijar antes el número de tareas/repeticiones de la campaña y el máximo de gasto/tiempo. Si se agota el presupuesto sin precisión suficiente, concluir «inconcluso». Para parar anticipadamente por evidencia, usar un diseño secuencial con reglas e intervalos adecuados previamente elegidos; mirar resultados repetidamente y detenerse al aparecer una ventaja favorece falsas conclusiones. Detener un episodio al aceptar, alcanzar un límite o cumplir otra regla operacional prefijada. No seleccionar éxitos mediante tests ocultos si ese selector no estaría disponible al usuario.

Clasificar timeouts y fallos causados por el propio harness como resultados operativos. Las incidencias externas demostradas pueden tener una política de repetición simétrica, fijada antes; conservar intentos y facturación originales, informar análisis con/sin esas incidencias y no borrar fallos difíciles retrospectivamente. Asignaciones no ejecutadas por un corte presupuestario son datos faltantes, no éxitos ni fallos inventados.

#### E. Estratificar caché sin alterar el tratamiento

Separar al menos **arranque frío** y **uso caliente**, manteniendo esas condiciones para ambas variantes:

- **Frío de prompt:** sin reutilización previa del prefijo objetivo al inicio del episodio, según controles disponibles del proveedor y contadores observados. Permitir reutilización intrasesión si forma parte del uso normal; frío de arranque no significa cache-off durante toda la tarea.
- **Caliente de prompt:** prefijo estable previamente preparado con la misma política, intervalo/TTL y patrón de concurrencia en ambas variantes; sin introducir respuestas o soluciones previas. Contabilizar calentamiento, escrituras y lecturas. Si se amortiza entre sesiones, declarar cuántas.
- **Caché de entorno:** fijar o estratificar aparte dependencias, imágenes, builds e índices. **Memoria de tareas resueltas** es otra intervención, no un simple cache hit de proveedor.
- Una sesión nueva no vacía necesariamente la caché remota. Si no se puede controlar/verificar el frío, etiquetarlo «frío solicitado/no confirmado» y analizar el uso observado; no añadir texto aleatorio al prompt para forzar misses sin reconocer que cambia el contexto.
- No excluir del brazo caliente los intentos que sufrieron misses: conservar la política asignada, registrar hits reales y añadir análisis descriptivo. Condicionar solo a hits puede seleccionar casos distintos entre variantes.
- No favorecer al brazo que se ejecuta segundo mediante calentamiento cruzado accidental; usar separación soportada por el proveedor o un plan de ejecución que documente esa contaminación. No asumir que una clave de routing garantiza aislamiento o hit.

Publicar resultados por condición. Sin conocer la proporción real de sesiones frías/calientes, mostrar escenarios; mezclar según frecuencias inventadas puede invertir la decisión. Las diferencias de políticas y contadores entre proveedores se fundamentan en [Claude](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) y [OpenAI](https://platform.openai.com/docs/guides/prompt-caching), pero las reglas experimentales anteriores son propuestas propias.

#### F. Observar el contexto y hacer ablaciones

Por episodio guardar `task_id`, `run_id` único, variante/hash, repetición, condición de caché, tiempos y motivos de parada, snapshot/digest, prompt y parámetros, respuesta/usage por petición, IDs de facturación, herramientas y resultados, diff final y reporte del evaluador. En SWE-bench usar identificadores de evaluación nuevos para cada parche/repetición, conforme a su [advertencia de caché](https://www.swebench.com/SWE-bench/reference/harness/).

Además registrar, hasta donde la API/cliente lo permita:

- mensajes efectivos enviados: instrucciones de sistema/desarrollador visibles, `AGENTS.md` aplicables y orden/alcance, listados de skills y textos cargados, esquemas MCP disponibles/descubiertos;
- eventos «anunciado → cargado → invocado», contenido de herramientas incorporado, tokens por origen con método de estimación, pico de contexto, truncamientos y compactaciones;
- delegación padre/hijo: modelos, prompts/contextos compartidos, llamadas, fallos, merges y gasto; sumar hijos una vez, conciliando si el padre ya informa totales;
- feedback humano, aclaraciones, revisión, rescates y cambios manuales.

No equiparar «instalado» a «enviado en cada turno» ni atribuir coste fijo a todos los MCP/skills sin inspeccionar serialización y carga diferida. Un cache hit reduce facturación/procesamiento según proveedor, pero el contenido cacheado sigue formando parte del contexto lógico. Si hay prompts ocultos o razonamiento privado no exportable, marcar la observabilidad como parcial; no reconstruir una supuesta cadena de pensamiento.

**Ablaciones propuestas tras la comparación principal:**

| Variante | Pregunta causal limitada |
|---|---|
| B mínimo competente | Referencia de economía/aceptación sin personalizaciones opcionales. |
| N completo | Efecto conjunto de la configuración Nahual congelada. |
| N sin `AGENTS.md` opcionales | ¿Aporta valor ese contenido y su mecanismo de carga? Mantener requisitos de aceptación en el contrato externo común. |
| N sin skills | ¿Qué cambia al retirar sus instrucciones y activación? Separar catálogo anunciado de contenido cargado. |
| N sin MCP opcionales | ¿El acceso/descubrimiento externo compensa coste, latencia y fallos? Registrar si se pierde una capacidad exclusiva. |
| N sin delegación | ¿La coordinación reduce tiempo o mejora aceptación después de sumar todos los hijos? Mismo presupuesto global. |

Retirar un componente a la vez estima su efecto **condicionado al resto de N**, no un valor universal. Si un MCP da información exclusiva, medir por separado acceso a esa información y mecanismo de integración; de lo contrario se confunde mejor contexto con mejor orquestación. Si `AGENTS.md` contiene requisitos que solo N recibe, una mejora puede venir de información adicional: explicitarlo y, si se busca aislar el canal de instrucciones, incluir una variante con igual información por otro canal. Las interacciones entre componentes pueden requerir pruebas factoriales dirigidas; no sumar ahorros de ablaciones como si fueran independientes. Usar nuevas tareas reservadas para confirmar la configuración escogida y tratar la exploración de muchas variantes como exploratoria.

### Gaps

- Sin manifiesto de Nahual no se sabe qué componentes son opcionales, qué se inyecta realmente ni si la misma API/modelo está accesible desde ambos brazos.
- La muestra propuesta no estima automáticamente productividad longitudinal: entrenamiento del usuario, mantenimiento, elección de tareas y concurrencia cotidiana requieren observación posterior.
- El número final de tareas, repeticiones y nivel de incertidumbre deben fijarse con los costes y la variabilidad del piloto. No hay un «mínimo de runs» universal demostrado por las fuentes consultadas.

## 3. ¿Qué scorecard y reglas convierten resultados en una decisión económica?

### Takeaway

La métrica principal propuesta es **coste total de todos los episodios dividido por tareas aceptadas**, incluyendo fallos y reintentos, acompañada de cobertura/aceptación y tiempo humano. Elegir el harness por resultados aceptados y restricciones del usuario, no por el menor coste de una corrida ni por un porcentaje de benchmark aislado. Es una propuesta económica; la necesidad de combinar resultados, coste, trazas y juicio humano está respaldada por [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) y [OpenAI](https://platform.openai.com/docs/guides/evaluation-best-practices).

### Cited Findings

- Los proveedores distinguen categorías de tokens con precios distintos. Claude documenta entrada no cacheada, escritura y lectura de caché, y salida; OpenAI documenta contadores y reglas que dependen de la generación de modelo. No es correcto aplicar una sola tarifa a todos los tokens ni sumar campos que ya se incluyen en otros. [Claude: uso y tarifas de caché](https://platform.claude.com/docs/en/build-with-claude/prompt-caching); [OpenAI: contabilidad de caché](https://platform.openai.com/docs/guides/prompt-caching).
- METR muestra por qué debe medirse tiempo observado y explicitar qué trabajo se considera terminado. Su actualización señala que trabajar en otra tarea mientras un agente corre vuelve difícil interpretar el tiempo por tarea: tiempo de pared y trabajo humano activo no son equivalentes. [Estudio original](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/); [actualización de 2026](https://metr.org/blog/2026-02-24-uplift-update/).
- `pass@k` acredita que existe una solución entre varios intentos, pero no establece qué coste tuvo encontrarla ni si un usuario puede identificarla con el feedback disponible. La distinción de múltiples intentos y fiabilidad está documentada por [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).

### Inferences

#### Contabilidad propuesta

Para variante `h`, tarea `i` y repetición del episodio `r`:

```text
A_hir = 1 si el episodio produce una tarea aceptada según el contrato; 0 si no.

C_API = suma de todas las llamadas del padre y los hijos:
        entrada ordinaria × tarifa ordinaria
      + escrituras de caché por categoría × su tarifa
      + lecturas de caché × su tarifa
      + salida facturable × su tarifa
      + otros cargos del proveedor no incluidos antes.

C_variable = C_API + herramientas/MCP de pago + sandbox/CI/cómputo
             + coste del tiempo humano activo de preparación por tarea,
               interacción, revisión, diagnóstico y reparación.

C_total_periodo = suma(C_variable de todos los episodios)
                 + implantación y mantenimiento imputados al periodo/volumen.

CPA_h = C_total_periodo_h / suma(A_hir).
```

Usar unidades tarifarias correctas, por ejemplo dividir tokens entre un millón cuando el precio sea por millón. Normalizar usage a categorías no solapadas antes de sumar. El razonamiento facturado debe registrarse según proveedor sin añadirlo dos veces si ya está en salida. También contar llamadas fallidas cobradas, reintentos, warm-up y selección de candidatos. Conciliar la suma con factura/usage real; las estimaciones del cliente no sustituyen la conciliación.

Separar **CPA API**, **CPA operativo** —coste variable completo— y **CPA con implantación/mantenimiento**. Informar coste de construir la evaluación aparte del coste de operar el agente; sigue siendo una inversión que el usuario puede incluir en la decisión de adopción, con una regla explícita de imputación. Para mantenimiento e implantación, mostrar distintos volúmenes y horizontes en lugar de esconderlos detrás de una amortización arbitraria.

Si no hay tareas aceptadas, CPA no es un valor finito estimable: informar «sin aceptadas» y gasto total. No promediar solo costes de éxitos ni ratios por tarea con denominador cero. Con el mismo número de repeticiones por tarea, la suma anterior representa episodios de servicio repetidos; no significa que se hayan resuelto ese número de necesidades únicas distintas.

Si se desea una **tarea única resuelta tras varios intentos**, cada tarea es un episodio de esa política: sumar todos sus intentos y contar como máximo una aceptación. No usar la unión retrospectiva de repeticiones experimentales como si el usuario hubiera obtenido gratis el mejor parche.

**Ejemplo hipotético, no dato observado:** B gasta 30 € en 10 episodios y acepta 3: CPA = 10 €. N gasta 50 € y acepta 8: CPA = 6,25 €. N cuesta más por episodio y menos por aceptación. Aun así, si los éxitos adicionales son tareas poco valiosas o la revisión humana cambia, la decisión requiere más información.

Para una mezcla de estratos con pesos de tareas `w_s` que suman 1:

```text
CPA_mezcla_h = [suma_s w_s × coste_medio_hs + coste_fijo_imputado_por_tarea]
              / [suma_s w_s × probabilidad_aceptacion_hs].
```

No es la media ponderada de los CPA de cada estrato. Sin pesos observados, presentar escenarios explícitos de mezcla de tareas y arranques frío/caliente, conservando también la tabla desagregada.

#### Scorecard práctico para completar

En cada celda N/B anotar estimación, numerador/denominador y rango de incertidumbre cuando proceda. Las filas no son un índice con pesos ocultos; distinguen resultado principal, restricciones y diagnósticos.

| Métrica | Baseline B | Nahual N | Comparación/uso |
|---|---|---|---|
| Manifiesto, modelo/proveedor, precio, commit y presupuesto | Por completar | Por completar | Comprobar comparabilidad antes de interpretar. |
| Tareas únicas, episodios, repeticiones y estratos | — | — | Cobertura y exposición experimental real. |
| Aceptadas/episodios; autónomas y asistidas separadas | — | — | Diferencia emparejada y heterogeneidad por tarea. |
| Solo B / solo N / ambas / ninguna | — | — | Cobertura complementaria; no perder tareas importantes. |
| Gasto API total, incluido fallos e hijos | — | — | Explicar coste, no seleccionar solo éxitos. |
| Coste operativo total | — | — | Incluir herramientas, cómputo y trabajo humano. |
| CPA API / operativo / con fijos imputados | — | — | Métrica principal económica con incertidumbre. |
| Minutos humanos activos por episodio y por aceptación | — | — | Revisión, ayuda y reparación separadas. |
| Tiempo de pared y cola por episodio | — | — | Mediana y cola cuando la muestra permita estimarla; no sumar como tiempo humano. |
| Retrabajo, rechazos y regresiones | — | — | Aplicar requisitos obligatorios predefinidos. |
| Tokens: ordinarios/escritura/lectura/salida; pico de contexto | — | — | Conciliar coste y detectar inflación de contexto. |
| Caché fría/caliente: asignación y uso observado | — | — | No mezclar condiciones accidentalmente. |
| Herramientas, skills/MCP cargados/usados y delegaciones | — | — | Relacionar mecanismos con coste/aceptación. |
| Motivo de parada: éxito/límite/error; incidentes externos | — | — | Diferenciar fallos del sistema y problemas del experimento. |
| Observabilidad: peticiones y costes trazables, partes ocultas | — | — | Explicitar la fuerza de la atribución causal. |
| Resultados por tipo de tarea, repo y presupuesto | — | — | No ocultar regresiones en un promedio global. |

En el bootstrap emparejado, recalcular CPA y diferencias sobre los mismos bloques de tareas para ambas variantes. Si muchas remuestras tienen cero aceptaciones, no descartarlas para producir un intervalo atractivo: informar inestabilidad y priorizar gasto, tasa de aceptación y la necesidad de más evidencia.

#### Reglas de decisión propuestas, sin umbrales universales

1. **Primero validez y requisitos obligatorios.** Si cambian modelo, tests, presupuesto o acceso a información sin estar documentado, la atribución al harness queda confundida. Si un sistema incumple requisitos no negociables del trabajo, un CPA bajo no lo vuelve aceptable. Los requisitos proceden del usuario y la tarea, no de porcentajes genéricos.
2. **Dominancia práctica.** Favorecer una variante si conserva o mejora aceptación en los estratos importantes, reduce coste total y cumple las restricciones de tiempo/calidad, considerando la incertidumbre. Una media puntual favorable con intervalos amplios es evidencia provisional, no una victoria demostrada.
3. **Más coste y más aceptación.** Calcular `ΔC / ΔA` sobre exposición comparable cuando `ΔA > 0`: coste incremental por aceptación adicional. Compararlo con el valor o coste de fallback que el usuario esté dispuesto a pagar por esas tareas. Considerar qué tareas se ganan y cuáles se pierden; no todos los éxitos valen lo mismo.
4. **Menos coste y menos aceptación.** No declarar ganador al más barato automáticamente. Estimar la política completa: intento inicial más diagnóstico y fallback humano/otro agente, incluidos costes de fracasos. Si se propone routing por tipo de tarea, fijarlo con datos de desarrollo y confirmarlo en tareas nuevas.
5. **Equivalencia práctica definida por el usuario.** Antes de la campaña, fijar la mayor pérdida tolerable de aceptación, el ahorro mínimo que compense migración/mantenimiento y los límites de tiempo/revisión. Son preferencias económicas locales. No afirmar que «mejorar un 10 %», «pasar el 80 %» o «usar menos de X tokens» sea un estándar probado. Que una diferencia no sea estadísticamente detectable tampoco demuestra equivalencia.
6. **Componentes opcionales con evidencia incremental.** Conservar una skill, MCP, `AGENTS.md` o delegación si la ablación muestra valor en tareas pertinentes después de sumar costes humanos y operativos; confirmar antes de generalizar. Si aporta valor solo en un estrato identificable, evaluar activación selectiva en lugar de cargarlo siempre.
7. **Parada por información suficiente o presupuesto.** Terminar según el plan fijado. Si la incertidumbre todavía permite decisiones económicas opuestas, declarar inconcluso y mantener la configuración vigente hasta otra prueba, o tomar una decisión provisional explícitamente reversible según costes locales. No inventar un ganador.
8. **Confirmación en uso futuro.** Cuando existan datos, recoger prospectivamente tareas antes de escoger el harness, criterios de aceptación, gasto, tiempo activo y resultados rechazados/abandonados. Revisar mezcla y caché reales y recalcular. Evitar registrar solo demos exitosas o tareas elegidas después de ver qué sistema las resolvió.

La última regla responde a las limitaciones de selección y medición observadas por [METR en 2026](https://metr.org/blog/2026-02-24-uplift-update/); no presupone que su efecto cuantitativo se transfiera al usuario.

### Gaps

- No se puede recomendar económicamente N o B antes de medir aceptación y costes bajo el contrato descrito.
- La tarifa del tiempo humano y el valor de terminar cada tipo de tarea son decisiones del usuario. Sin ellas, publicar euros de API y minutos humanos separados es más honesto que inventar un ROI.
- Los tests solo cubren lo que verifican; la aceptación inicial no prueba ausencia de defectos posteriores. Si el usuario necesita economía a largo plazo, fijar una ventana de seguimiento y añadir incidentes/retrabajo observados con la misma regla en ambos brazos.
- El experimento offline permite comparar sistemas en tareas controladas; todavía no demuestra aumento del throughput diario, calidad sostenida o ahorro mensual real. Esa traducción requiere mezcla, volumen, revisión, concurrencia, mantenimiento y precios efectivamente observados.
