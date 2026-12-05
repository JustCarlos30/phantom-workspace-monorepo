# Intención, esfuerzo adaptativo y ciclo de vida de tareas en un harness económico

Ampliación de `reports/Harness mínimo con criterio.md`. Consulta: **4 de noviembre de 2026**. Se ha leído el informe base; estas notas se concentran en los problemas nuevos de intención, burocracia de tarjetas, delegación calibrada y cierre durable. «Como ODD» se interpreta como la etiqueta informal del usuario para graduar esfuerzo según el cambio; no se le atribuye una metodología formal. Los fallos relatados por el usuario son contexto del encargo, no resultados de un experimento propio.

**Conclusión:** conservar el planner avanzado como capacidad invocable, separar intención de esfuerzo y hacer obligatorio el registro del resultado, no la tarjeta extensa. La arquitectura que sigue es una **propuesta para evaluar**, no una arquitectura validada experimentalmente ni una recomendación de instalar un framework.

## 1. ¿Cómo separar intención, impacto, incertidumbre y esfuerzo sin crear burocracia?

### Takeaway

La intención determina qué resultado se solicita y qué acciones corresponden; impacto e incertidumbre determinan cuánto explorar y verificar. Propuesta: una vía conversacional y tres carriles operativos pequeños, con promoción basada en descubrimientos concretos y sin tarjeta de planificación para cada intervención.

### Cited Findings

- Anthropic distingue workflows con recorridos definidos por código de agentes que deciden dinámicamente sus acciones. Su patrón de routing clasifica entradas y las dirige a tratamientos especializados; admite tanto modelos como clasificadores tradicionales cuando las categorías se distinguen con precisión. Recomienda empezar por la solución más simple y añadir complejidad cuando mejore resultados. Es orientación de ingeniería, no demostración de ahorro para este harness. [S1: Building effective agents](https://www.anthropic.com/engineering/building-effective-agents).
- OpenAI documenta una combinación de orquestación por LLM y por código; entre sus patrones incluye clasificación con salida estructurada seguida de selección programática del agente. Esto acredita mecanismos disponibles, no la exactitud de un router concreto. [S3: Agent orchestration](https://openai.github.io/openai-agents-python/multi_agent/).
- Anthropic aconseja evaluaciones equilibradas de activación y no activación: optimizar solo cuándo debe usarse una herramienta puede inducir su uso generalizado. También diferencia la trayectoria registrada del resultado realmente presente en el entorno. [S2: Demystifying evals](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).

### Inferences

#### Dos decisiones distintas: qué se pide y qué esfuerzo merece

**Propuesta local**, inspirada en la separación de patrones de S1 y S3, sin atribuirles esta taxonomía:

| Eje | Pregunta | Consecuencia operativa |
|---|---|---|
| Intención | ¿Discutir alternativas, explicar, inspeccionar el estado real o implementar? | Determina entregable y acciones pertinentes. |
| Impacto | ¿Qué comportamiento, usuarios o contratos alcanza el cambio observado? | Determina cobertura de verificación y cuidado al integrar. |
| Incertidumbre | ¿Se conoce la causa, el punto de modificación y la aceptación? | Determina investigación y necesidad de plan. |
| Esfuerzo | ¿Qué presupuesto de contexto, llamadas, razonamiento y comprobaciones conviene? | Selecciona carril y configuración, revisables con evidencia. |

La intención puede ser compuesta: «explícame la causa y arréglala» autoriza ambas fases; «¿qué pasaría si quitamos estos logs?» pide análisis, no eliminación. «¿Puedes quitar este log?» normalmente es una petición de acción, no una consulta de capacidad. El router necesita el contexto inmediato, el objetivo activo y las restricciones explícitas; clasificar solo el último verbo no basta.

**Conversación que cambia de intención.** «Todavía no lo cambies» limita acciones posteriores; «vale, aplícalo» puede resolver su referente con la propuesta previa. «Antes explícame esto» suele suspender la ejecución para responder, sin cancelar automáticamente el objetivo. Registrar la relación con la tarea activa y resolver solo la ambigüedad que cambie el resultado. No pedir confirmación cuando la petición y el alcance ya sean claros.

Una inspección debe consultar el repositorio cuando eso se solicita, pero no introducir cambios como consecuencia implícita del diagnóstico. Ejecutar un comando no garantiza que sea solo lectura: escoger herramientas acordes con esa intención. Que una conversación mencione código, riesgos o un diseño futuro no la convierte en un encargo de implementación.

#### Vía conversacional y tres carriles operativos

| Vía/carril propuesto | Entrada típica | Proceso mínimo | Registro |
|---|---|---|---|
| **Conversación** | Brainstorming o explicación; puede requerir razonamiento profundo. | Responder con argumentos y referencias pertinentes. | Traza del turno; ninguna tarjeta de ejecución por defecto. |
| **Inspección acotada** | Localizar una causa, comprobar uso o revisar un diff. | Leer/buscar y obtener evidencia; entregar hallazgos y límites. | Registro breve de objetivo y resultado. Tarjeta solo si hay investigación prolongada o delegación que coordinar. |
| **Cambio directo** | Modificación localizada, aceptación clara y pocas dependencias conocidas. | Inspección suficiente → edición → comprobación pertinente → cierre. | Traza breve de tarea; sin invocar el planner avanzado por rutina. |
| **Trabajo coordinado** | Incertidumbre relevante, cambios acoplados o subtareas con dependencias. | Resolver incógnitas, planificar lo necesario, delegar cuando compense e integrar/verificar. | Tarjeta completa, reutilizando el registro ya existente. |

Estos carriles son políticas, no productos ni equivalentes a modelos. Una explicación exigente puede usar un modelo capaz sin tarjeta. Un cambio directo puede justificar revisión específica. Un solo agente puede recorrer todo el trabajo coordinado cuando dividirlo no aporte valor. El planner existente se conserva para las tareas que necesitan su capacidad, sin imponer su salida a todas las entradas.

**Ejemplo de logs.** Quitar un mensaje de depuración aislado con destino y uso conocidos puede ir directo. Añadir serialización de objetos dentro de un bucle frecuente, emitir datos de usuario o retirar un evento que consume una alerta requiere inspeccionar esas dependencias reales. No asumir «logging = bajo riesgo» ni desplegar un ritual de seguridad para todos los logs: comprobar qué se registra, dónde se ejecuta y quién depende de ello cuando el código afectado lo haga pertinente. Son criterios de diseño del ejemplo, no una clasificación empíricamente validada.

**Promoción de carril.** El agente registra el hecho que rompe la hipótesis inicial: causa no localizada, consumidores adicionales, cambio de contrato, pruebas que descubren un alcance mayor o conflicto de integración. Puede aumentar esfuerzo y coordinación dentro del objetivo delegado sin aprobación rutinaria. Si necesita cambiar el resultado pedido —por ejemplo, sustituir una API pública cuando se pidió retirar un log—, debe resolver ese cambio de alcance con el usuario, no confundirlo con «usar más tokens».

Promover amplía el mismo registro, conserva evidencia y evita una planificación desde cero. Un descubrimiento que reduce incertidumbre también permite simplificar los pasos restantes. No hay que volver a clasificar ante cada lectura: hacerlo al cambiar la petición o aparecer información que altere la ruta.

#### Reglas, clasificador compacto o el mismo agente

| Mecanismo | Cuándo probarlo | Riesgo/coste que medir |
|---|---|---|
| Reglas deterministas | Modos explícitos, cancelaciones, restricciones y validación de estados/herramientas. | Ambigüedades que las reglas no cubren; evitar regex como intérprete universal del lenguaje. |
| Mismo agente | Conversación contextual y volumen donde otra llamada puede costar más de lo que evita. | Tendencia a sobreactuar, sobredimensionar o ignorar un cambio de intención. |
| Clasificador compacto | Categorías estables, ejemplos etiquetados y tráfico donde derive llamadas caras o prevenga errores reales. | Llamada adicional, contexto duplicado, rutas equivocadas y abstenciones. |

Punto de partida propuesto: el agente que ya interpreta la petición emite una decisión breve; el runtime comprueba las acciones disponibles y las transiciones. Añadir un clasificador separado solo tras medir su valor incremental. Su salida podría limitarse a `intent`, `lane`, `reason`, `unresolved`: una etiqueta y una razón operativa, no otra tarjeta narrativa. La abstención significa que hay una distinción sin resolver; no demuestra que toda ambigüedad requiera interrumpir al usuario. Una puntuación de confianza del modelo no es una probabilidad calibrada por sí sola.

#### Señales medibles para elegir el router

Propuesta de evaluación local a partir del principio de activación/no activación de S2:

- **Ruta errónea por intención:** episodios etiquetados incorrectamente / episodios revisados, con matriz discutir–explicar–inspeccionar–implementar y ejemplos de contexto completo.
- **Sobreactuación:** episodios no ejecutivos con ediciones o tarjetas ejecutivas innecesarias / episodios no ejecutivos. Separar crear papeleo de modificar indebidamente el producto.
- **Infraejecución:** encargos claros de implementación que terminan solo en consejos / encargos claros de implementación.
- **Sobrecoste:** dinero, tokens, llamadas y latencia de router, planner y mantenimiento de tarjetas; informar valores absolutos y proporción del episodio cuando el denominador sea útil.
- **Promoción:** motivo, momento, trabajo descartado y éxito posterior. Auditar si refleja mala ruta inicial o información que solo podía descubrirse trabajando; no toda escalada es un error.
- **Inflación de alcance:** cambios fuera del objetivo pedido, distinguidos de mayor esfuerzo dentro de él.
- **Cambio conversacional:** casos de pausa, cancelación y «aplícalo», con comprobación de que se retuvo el objetivo correcto.

Comparar políticas con los mismos episodios y aceptación común; incluir el coste de rescate y de los errores. No asignar aquí porcentajes tolerables ni límites de tokens inventados. El criterio económico es coste por resultado aceptado, acompañado de calidad y latencia, como en el informe base.

### Gaps

- Las fuentes consultadas no validan específicamente estos cuatro valores de intención ni estos carriles; son una arquitectura candidata.
- Sin trazas del planner del usuario no se puede decidir si el origen es el prompt, la activación del planner, un clasificador o una transición de estado defectuosa.
- No hay evidencia local para elegir tamaño del clasificador, modelo o umbral de promoción. La precisión global ocultaría errores costosos en clases minoritarias.

## 2. ¿Cómo distinguir traza y tarjeta, y cerrar tareas de manera durable?

### Takeaway

Una tarea necesita identidad, responsable y resultado persistente aunque no necesite un plan extenso. Propuesta: el runtime posee las transiciones y la reconciliación; el agente y el verificador aportan entregables y evidencia, pero «he terminado» no constituye el cierre por sí solo.

### Cited Findings

- Anthropic define transcript como registro de una ejecución y outcome como estado final real del entorno; recomienda evaluar lo producido y evitar secuencias rígidas de herramientas que penalizan soluciones válidas. [S2](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
- OpenAI diferencia agentes como herramientas —el gestor conserva control y compone la respuesta— de handoffs —el especialista pasa a ser agente activo durante el resto del turno—. La documentación de handoffs especifica además que los argumentos estructurados del traspaso no sustituyen el input del receptor; este hereda historial salvo filtrado explícito. [S3](https://openai.github.io/openai-agents-python/multi_agent/); [S4: Handoffs](https://openai.github.io/openai-agents-python/handoffs/).
- LangGraph persiste estado por checkpoints y conserva escrituras de nodos exitosos para evitar repetirlos cuando otro falla en el mismo superpaso. Sus modos de durabilidad intercambian rendimiento y garantías: persistir solo al salir no permite recuperar estado intermedio tras un crash; el replay vuelve a ejecutar los nodos posteriores al checkpoint, incluidas llamadas LLM y API. Son contratos de ejecución, no garantías de corrección del código entregado. [S5: Checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers.md).
- Temporal distingue timeout de un intento, timeout del conjunto de intentos y heartbeat para detectar pérdida de actividad. Documenta que los trabajos breves no necesitan actualizaciones de progreso y que los reintentos dependen de la política definida. Son mecanismos de detección y recuperación, no prueba de que una tarea de coding esté resuelta. [S6: Detecting Activity failures](https://docs.temporal.io/encyclopedia/detecting-activity-failures).

### Inferences

#### Tres objetos, una sola fuente de estado

Propuesta derivada de separar trayectoria, resultado y control en S2–S6:

1. **Traza de ejecución:** eventos de llamadas, herramientas, respuestas, coste y errores. El runtime los captura; no hace falta que el agente los vuelva a redactar.
2. **Registro breve de tarea:** identidad del objetivo, responsable y desenlace. Para un cambio directo basta objetivo, aceptación breve, referencia al producto/diff y comprobación/resultado. Los demás datos pueden venir automáticamente de la traza.
3. **Tarjeta de planificación:** añade descomposición, dependencias, decisiones, propietarios de subtareas y criterios específicos. Se usa donde esa coordinación sea útil. Es una vista del registro, no un segundo estado editable que puede divergir.

Los eventos conversacionales se registran sin convertir cada pregunta en una tarea abierta. Una implementación directa sí obtiene un registro de tarea económico, creado al admitirla; no tiene que pasar por una ceremonia del planner.

Campos mínimos conceptuales: `task_id`, `goal_revision`, intención/carril actuales, objetivo y aceptación, `owner`, estado, intento activo, fechas de actividad, referencias a entregables, verificación y motivo de desenlace. Rutas, versiones y referencias a evidencias sustituyen copias completas del historial en cada tarjeta.

#### Estados y propiedad

```text
queued → running → verifying → closed(outcome)
             ↑          │
             └── repair ┘  [dentro del presupuesto]

running / verifying → suspended → running
cualquier estado no terminal → closed(outcome distinto de completed)
```

Desenlaces terminales propuestos: `completed`, `failed`, `cancelled`, `superseded`, `expired`. Se puede conservar un resultado parcial en cualquiera de ellos, sin presentarlo como éxito. `suspended` no es terminal: exige motivo, responsable de reanudación y condición o fecha de revisión. Un bloqueo no puede quedar como tarea activa sin dueño indefinidamente.

- **Responsable del objetivo:** el orquestador conserva aceptación e integración del conjunto. Si usa un worker como herramienta, este posee su ejecución acotada, no la aceptación global. Un handoff conversacional no transfiere automáticamente la propiedad durable: el cambio debe quedar registrado explícitamente.
- **Worker:** devuelve entregable, evidencia, límites y referencias a su intento. No marca la tarea padre como completada.
- **Verificador:** emite `pass`, `fail` o `inconclusive` con evidencia correspondiente a la revisión del objetivo y al artefacto examinado. No necesita modificar las tarjetas directamente.
- **Runtime:** persiste transiciones válidas y el desenlace, libera propiedad y registra el aviso al usuario. No necesita otra llamada LLM para recordar cerrar una tarjeta cuyo contrato ya está satisfecho.

La tarea padre se cierra cuando se verificó el resultado integrado, no al sumar mensajes «done» de hijos. Antes de cerrarla, debe haber un desenlace o transferencia explícita para cada hijo todavía activo; no se exige completar trabajo cancelado o sustituido.

#### Contrato de cierre y evidencia

Para `completed`, exigir el entregable solicitado y aceptación satisfecha por evidencia aplicable. Una inspección entrega hallazgos con referencias; un cambio entrega el estado modificado o parche y sus comprobaciones pertinentes. Guardar comandos, códigos de salida y referencias al resultado cuando existan; declarar comprobaciones omitidas y su razón. No crear tests triviales que solo reproduzcan la edición ni invocar una suite total por cada línea cambiada.

La verificación corresponde al artefacto real: identificar snapshot/revisión o huella del diff y, cuando afecte al resultado, el entorno. Cambiar el código después invalida la evidencia afectada; no reutilizar un `pass` de una versión distinta. Un test que pasa acredita lo que cubre; no elimina incertidumbre sobre requisitos no comprobados.

**Commit y push no son condiciones generales de cierre.** El entregable puede ser un cambio verificado en el workspace o un parche. Se exige commit, PR o publicación únicamente cuando el encargo lo incluya. Tampoco se requiere aprobación humana general: preguntas y decisiones humanas aparecen ante ambigüedades materiales, restricciones del encargo o calibración de la evaluación, no como etapa obligatoria para cada tarea.

#### Interrupciones, caducidad y reconciliación

Aplicación ligera de las ideas de S5 y S6, sin proponer instalar esos sistemas:

1. Persistir admisión, asignación, entregable y desenlace en un almacén local transaccional. La respuesta final del chat y la tarjeta no deben ser los únicos lugares donde vive el resultado.
2. Al cancelar o cambiar de objetivo, detener nuevas acciones del intento anterior y registrar el cambio de revisión. Conservar el trabajo ya producido para reconciliarlo; no borrar modificaciones por rutina.
3. En el arranque y al finalizar una ejecución, recorrer tareas no terminales: comprobar si su proceso sigue vivo, si hay entregable pendiente de verificación o si se perdió el worker. Un heartbeat indica actividad, no corrección ni aceptación.
4. Usar límites distintos para comando/intento y episodio completo. Al expirar un intento, recuperar o cerrar con desenlace explícito según presupuesto y estado real. La expiración jamás equivale a `completed`.
5. Antes de repetir una edición tras timeout, inspeccionar el workspace: la operación pudo terminar sin que se guardara su confirmación. Reanudar desde evidencia y operaciones repetibles, no repetir ciegamente efectos.
6. Para workers concurrentes, asociar propietario e identificador de intento a una concesión temporal; una reasignación invalida respuestas tardías del intento anterior. Para ejecución serial basta inicialmente el identificador de ejecución y reconciliación de procesos.
7. Si queda suspendida, programar revisión local o reconciliar en el próximo arranque. Sin proceso activo no hay garantía de revisión puntual: mostrar esa limitación y no anunciar un watchdog inexistente.

Indicadores propuestos: tareas no terminales sin propietario vivo; tareas con entregable y evidencia pero sin cierre; cierres sin evidencia válida; hijos que sobreviven al cierre del padre; tiempo desde última actividad; reanudaciones que repiten trabajo y cierres reabiertos por falsa aceptación. Los límites de caducidad se eligen con la distribución observada y el presupuesto, no con una cifra universal.

### Gaps

- Persistencia de estado no restaura por sí sola procesos, dependencias ni archivos externos; no se ha auditado la recuperación del harness actual.
- S5 y S6 documentan semántica de sus propias implementaciones. Una tabla local no hereda sus garantías por usar términos como checkpoint, heartbeat o lease.
- No hay medición que justifique infraestructura distribuida. La primera candidata es una máquina de estados pequeña y persistente, con más mecanismos solo ante fallos reales.

## 3. ¿Cuándo delegar o enrutar modelos, y cómo verificar sin encarecer todo?

### Takeaway

La unidad de decisión es la subtarea con su contexto y aceptación, no la etiqueta «escribir código». Propuesta: comprobar primero lo determinista, añadir revisión LLM de cuestiones concretas cuando aporte valor y medir el coste del sistema completo, incluidas integración, falsos juicios y reparación acotada.

### Cited Findings

- Anthropic presenta orchestrator–workers para trabajo cuyo desglose no se conoce de antemano, y evaluator–optimizer cuando hay criterios claros y la iteración proporciona valor medible. Son patrones combinables, no pasos obligatorios de toda tarea. [S1](https://www.anthropic.com/engineering/building-effective-agents).
- Anthropic describe graders de código como rápidos, baratos y reproducibles, pero limitados en matices; los graders basados en modelos son flexibles, no deterministas, más caros y requieren calibración humana. Recomienda usar comprobaciones deterministas donde sea posible, dar al juez una salida de desconocimiento y revisar trayectorias para detectar fallos del evaluador. [S2](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
- **Evidencia experimental:** Kim y colaboradores, *Towards a Science of Scaling Agent Systems*, versión 3 del 8 de abril de 2026, estudian 260 configuraciones en seis benchmarks, cinco arquitecturas y tres familias de modelos. Los autores reportan que el beneficio depende de la estructura y coordinación de la tarea; en SWE-bench Verified las variantes multiagente evaluadas quedan por debajo de su baseline de un agente, mientras otros dominios muestran mejoras. No es una comparación del planner del usuario. [S7: estudio primario, §§4.1–4.2](https://arxiv.org/html/2512.08296v3#S4).
- **Límites importantes del mismo estudio:** las pruebas SWE-bench Verified y Terminal-Bench usan subconjuntos de 20 instancias por configuración por coste de evaluación; el análisis económico de la figura 3 utiliza los otros cuatro benchmarks. La versión revisada trata varias asociaciones como patrones direccionales después de examinar dependencia por dataset; la saturación del baseline individual es su hallazgo más robusto. Su ajuste predictivo entre dominios es limitado. No se deben convertir sus umbrales estimados en reglas universales del harness. [S7: §§4.1, 4.5, 5 y apéndice F](https://arxiv.org/html/2512.08296v3).
- El mismo trabajo prueba heterogeneidad limitada y contextual, no establece que un planner caro más workers baratos sea la asignación óptima general. La distinción entre razonamiento integrado y coordinación fragmentada permite formular hipótesis, no declarar incapaz a un único modelo para todos los papeles. [S7: §5](https://arxiv.org/html/2512.08296v3#S5).

### Inferences

#### Delegar por contrato y calibración

La política «planner capaz → worker económico → juez» es una candidata razonable para subtareas con entradas suficientes, frontera clara, dependencia limitada y aceptación comprobable. No presupone que implementar sea mecánico: localizar la causa, preservar contratos, diseñar pruebas e integrar cambios también exigen criterio. Un modelo económico puede ser adecuado en unas distribuciones e inadecuado en otras; un único modelo capaz puede resultar más barato si evita transferencias y reparaciones.

Contrato propuesto de delegación: objetivo y revisión, límites relevantes, archivos/puntos de entrada conocidos, aceptación, evidencia esperada, presupuesto y señales de devolución. Enviar contexto seleccionado con referencias recuperables; no clonar toda la conversación ni entregar un resumen que elimine restricciones necesarias. S4 confirma que un handoff puede heredar historial completo: cambiar de agente no constituye por sí solo una optimización del contexto.

Delegar cuando haya independencia o contexto especializado con valor medible. Mantener juntos los cambios fuertemente acoplados y asignar integración a un propietario claro. No producir una tarjeta nueva por worker si un hijo ligero del registro padre expresa ya su contrato.

**Escalación acotada:** si el worker descubre una incógnita fuera de su contrato, devuelve evidencia y la pregunta pendiente; si falla una comprobación pertinente, puede reparar dentro del presupuesto; si necesita cambiar alcance, devuelve control al responsable. No encadenar delegación recursiva o reintentos hasta consumir cualquier ahorro potencial. Establecer límites explícitos de gasto/tiempo e intentos según la tarea, sin fijar aquí números arbitrarios.

#### Orden de verificación propuesto

1. **Entregable y comprobaciones mecánicas pertinentes.** Confirmar que existe el cambio solicitado, examinar diff y ejecutar pruebas, tipos o lint que cubran el efecto real cuando correspondan. Separar fallo del producto de fallo del entorno.
2. **Revisión LLM limitada a preguntas residuales.** Por ejemplo: «¿se conserva el contrato con este consumidor?» o «¿la solución introduce un caso no cubierto?». Entregar requisitos, artefacto y evidencia; exigir ubicación y argumento reproducible para los hallazgos. Evitar una segunda planificación general disfrazada de revisión.
3. **Decisión registrada.** `pass`, `fail` o `inconclusive`; no premiar al juez por emitir siempre una opinión segura. Si un fallo mecánico es aplicable al requisito, la aprobación narrativa del juez no lo neutraliza. Si el check es defectuoso, corregir su interpretación con evidencia en lugar de ignorarlo silenciosamente.
4. **Reparación dirigida y limitada.** Resolver el hallazgo concreto y volver a comprobar lo afectado. Al alcanzar el límite, cerrar como fallo o suspender con responsable y razón. El juez no puede renovar indefinidamente el presupuesto.

No toda edición directa necesita un juez independiente: añadirlo cuando las comprobaciones disponibles dejen una cuestión relevante o la evaluación local muestre beneficio. Tampoco «otro agente» garantiza independencia: mismo modelo, contexto y rúbrica pueden compartir errores. La verificación determinista también puede ser incompleta o estar mal diseñada; conviene conservar reproducción y contraste externo de resultados para calibrarla, conforme a S2.

#### Qué medir antes de fijar modelos y roles

Propuesta de comparación sobre episodios reales, sin inventar resultados:

- Un agente capaz con esfuerzo adaptado frente a planner–worker–verificador; después, variar un rol/modelo cada vez para separar el efecto de delegar del de cambiar capacidad.
- Éxito al primer intento, aceptación final, regresiones, abandono y escalación, por tipo de subtarea. Contabilizar rescate e integración, no solo coste del worker exitoso.
- Coste por resultado aceptado y tiempo de pared, sumando router, planner, workers, juez, reparaciones, herramientas y trabajo humano activo.
- **Falsa aceptación del juez:** soluciones defectuosas que aprueba / soluciones defectuosas revisadas en una muestra con referencia independiente. **Falso rechazo:** soluciones válidas que rechaza / soluciones válidas revisadas. Registrar además inconclusos y desacuerdo por criterio.
- Hallazgos válidos y accionables frente a comentarios genéricos, reparaciones causadas por falsos positivos, conflictos de integración y éxito de las escalaciones.
- Muestreo de resultados aprobados y fallidos para calibración humana o comprobación externa reforzada. El juez que se está evaluando no puede ser la única referencia de su propia calidad.

Primer conjunto de casos: explicación sin cambios; brainstorming sobre logs; petición inequívoca de editar un log; logging con dependencia real de rendimiento o datos; «inspecciona sin modificar»; «ahora aplícalo»; pausa conversacional durante ejecución; descubrimiento de consumidores adicionales; worker que cae después de editar; verificador que cae tras guardar evidencia; respuesta tardía tras reasignación; padre con hijo aún activo. Son casos propuestos de evaluación del harness, no tests añadidos al repositorio del usuario.

**Secuencia ligera recomendada para experimentar:** introducir distinción de intención y registro breve; hacer explícito y durable el desenlace; observar rutas y cierres; comparar delegación en subtareas acotadas; introducir router separado o infraestructura adicional solo si corrige un fallo cuyo coste se ha medido. El planner avanzado gana así un ámbito útil sin convertirse en peaje universal.

### Gaps

- No se ha ejecutado ninguna comparación local: no se afirma ahorro, tasa de acierto, modelo ganador ni número óptimo de agentes.
- La evidencia experimental de S7 no valida estos carriles, esta máquina de estados ni una política de juez para las tareas del usuario; además, sus muestras de coding son pequeñas.
- S1–S6 son guías de proveedor o contratos de implementación, no ensayos causales de economía de este harness. Sus mecanismos inspiran propuestas, pero no prueban rentabilidad.
- Se consultaron **siete fuentes primarias fuertes** mediante acceso directo, sin herramienta de búsqueda. S1 (19-12-2024), S2 (09-01-2026) y S7 v3 (08-04-2026) tienen fecha/versionado identificables; S3–S6 son documentación viva consultada el 04-11-2026. La URL antigua de ejecución durable de LangGraph redirigió a persistencia; se cita la página de checkpointers efectivamente revisada. No se pretende cobertura exhaustiva de todo lo publicado hasta la fecha ni se han reproducido los experimentos externos.
