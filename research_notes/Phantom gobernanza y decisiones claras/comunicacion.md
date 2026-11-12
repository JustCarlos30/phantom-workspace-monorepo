# Phantom: comunicación concisa orientada a decisiones con gobernanza conservada

Fecha de consulta: 4 de noviembre de 2026. Alcance: comunicación dirigida a la persona que usa un harness de agentes de programación. No se estudia la compresión del contexto interno del modelo. Investigación documental; sin cambios de código o configuración. Las políticas y cifras de longitud que siguen son propuestas para validar en Phantom, no resultados experimentales.

## 1. ¿Cuándo ayuda explicar más y cuándo solo añade trabajo?

### Takeaway

La evidencia favorece seleccionar información que permita comprobar y corregir una recomendación, no maximizar la explicación ni minimizar palabras a cualquier precio. Entender cómo funciona el modelo, sentirse convencido y decidir mejor son resultados diferentes.

### Cited Findings

**S1. Buçinca, Malaya y Gajos (2021), “To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI in AI-assisted Decision-making”.** PACM HCI, CSCW1. Estudio primario; texto completo consultado.

- Experimento con 199 participantes retenidos, tarea de sustitución de ingredientes y una IA simulada con 75 % de acierto al reconocer el ingrediente relevante. Comparó ausencia de IA, explicación inmediata, explicación con incertidumbre y tres intervenciones: ayuda a demanda, decisión inicial antes de ver la ayuda y espera de 30 segundos. No era una tarea de programación ni un asistente generativo. — [Método, §§3.1–3.6](https://arxiv.org/html/2102.09692v1#S3).
- Las funciones de forzamiento cognitivo, agrupadas, mejoraron las decisiones cuando la IA fallaba frente a las explicaciones simples, pero no produjeron diferencias significativas en rendimiento agregado sobre todos los casos. Tampoco eliminaron la dependencia excesiva. No se encontraron diferencias significativas entre las intervenciones individuales dentro de cada categoría. — [Resultados, §4.1](https://arxiv.org/html/2102.09692v1#S4.SS1).
- Matiz importante frente al título/resumen: en la detección del ingrediente fuente de carbohidratos, seguir la recomendación incorrecta bajó de 0,64 a 0,48 —medias marginales—, diferencia significativa; en la decisión completa de sustitución, la reducción de 0,30 a 0,26 no fue significativa. No convertir «reduce sobredependencia» en una afirmación uniforme sobre todas las métricas. — [Tabla 2](https://arxiv.org/html/2102.09692v1#S4.T2).
- El trabajo encuentra una tensión entre eficacia y aceptabilidad: los diseños más eficaces recibían valoraciones subjetivas menos favorables; los beneficios también variaban con la motivación para el esfuerzo cognitivo. Esto no demuestra que deba añadirse fricción a toda interacción. — [Texto original](https://arxiv.org/html/2102.09692v1). DOI: https://doi.org/10.1145/3449287.

**S2. Bansal et al. (2021), “Does the Whole Exceed its Parts? The Effect of AI Explanations on Complementary Team Performance”.** CHI 2021. Estudio primario; texto completo consultado.

- El programa de estudios reunió 1.626 usuarios y tres conjuntos de tareas: sentimiento de reseñas de cerveza y libros, y razonamiento LSAT. Se seleccionaron ejemplos para que la precisión de la IA fuera comparable a la humana. Comparó recomendación más confianza con diversas explicaciones, incluidas explicaciones expertas y una estrategia adaptativa que añadía una alternativa cuando la confianza era baja. — [Introducción y método](https://arxiv.org/html/2006.14779v3).
- Hubo rendimiento complementario humano–IA, pero las explicaciones no aumentaron significativamente el rendimiento frente a mostrar recomendación y confianza. Aumentaron la aceptación de recomendaciones tanto correctas como incorrectas. La estrategia adaptativa tampoco mejoró significativamente el rendimiento final; no basta, por tanto, con afirmar que «mostrar alternativas cuando hay dudas» resuelve el problema. — [Resultados y discusión, §§5–6](https://arxiv.org/html/2006.14779v3#S5).
- Las explicaciones LSAT incluían justificaciones narrativas condensadas a un máximo de dos frases para respuestas correctas, y argumentos creados para alternativas. La concisión no garantizó discriminación entre consejo correcto e incorrecto. El estudio no aisló causalmente la longitud ni prueba que lo breve sea peor que lo largo. — [§4.2.2](https://arxiv.org/html/2006.14779v3#S4.SS2.SSS2). DOI: https://doi.org/10.1145/3411764.3445717.

**S3. Poursabzi-Sangdeh et al. (2021), “Manipulating and Measuring Model Interpretability”.** CHI 2021; primera versión de 2018. Estudio primario; texto completo de la versión 5 consultado.

- Cuatro experimentos prerregistrados, N=3.800, sobre estimación de precios de apartamentos. Variaron presentación transparente/opaca y dos/ocho variables, manteniendo las mismas predicciones para los estímulos. Ver un modelo transparente con pocas variables mejoró la capacidad de simularlo, sin demostrar que se siguieran más sus predicciones cuando convenía. — [Introducción y método](https://arxiv.org/html/1802.07810v5).
- La transparencia dificultó corregir errores grandes en varios experimentos, pero ese patrón no apareció en el tercero. En el cuarto, resaltar posibles casos atípicos eliminó la diferencia entre presentaciones transparentes y opacas. Los autores consideran estos resultados compatibles con sobrecarga informativa; no midieron directamente todos los procesos cognitivos necesarios para establecer ese mecanismo como explicación definitiva. — [Resumen de los cuatro experimentos, §1.2](https://arxiv.org/html/1802.07810v5#S1.SS2).
- Implicación empírica acotada: un aviso específico que dirige la atención a la anomalía relevante puede ser más útil que exponer los mecanismos completos. No es evidencia de que toda transparencia perjudique ni de que siempre deban ocultarse detalles. — [Experimento 4](https://arxiv.org/html/1802.07810v5#S6). DOI: https://doi.org/10.1145/3411764.3445315.

**S4. Vasconcelos et al. (2023), “Explanations Can Reduce Overreliance on AI Systems During Decision-Making”.** PACM HCI 7, CSCW1, pp. 1–38. Estudio primario; metadatos y resumen editorial verificados en Crossref. No se obtuvo el texto completo: ACM devolvió 403. Las afirmaciones aquí se limitan al resumen, sin atribuir tamaños de efecto o resultados por condición no comprobados.

- Cinco estudios, N=731, con laberintos e IA simulada manipularon dificultad de la tarea, dificultad de la explicación y recompensa monetaria. Los autores informan que estos costes y beneficios afectan a la sobredependencia, y que hay escenarios en que las explicaciones sí la reducen. Proponen entender la consulta de explicaciones como una decisión estratégica de coste–beneficio. — [Resumen editorial y registro bibliográfico](https://api.crossref.org/works?query.title=Explanations%20Can%20Reduce%20Overreliance%20on%20AI%20Systems%20During%20Decision-Making&rows=1).
- Su interpretación es que algunos resultados nulos anteriores pueden deberse a que explicar no abarataba suficientemente verificar la predicción. Es una explicación propuesta por los autores, no una demostración de que toda explicación que parezca sencilla funcione. — [DOI del artículo](https://doi.org/10.1145/3579605).

### Inferences

- **Criterio de detalle útil, propuesto para Phantom:** añadir información si puede cambiar la elección, revelar una excepción, facilitar comprobar un hecho o mostrar cómo revertir un impacto material. Mover a evidencia accesible el historial operativo, las alternativas descartadas sin consecuencias y la teoría que no afecta a la decisión. Inferencia de S1–S4; no regla experimental universal.
- **Explicación mínima suficiente:** el conjunto menor de afirmaciones verificables que permite comprender la recomendación, sus consecuencias y una razón material para rechazarla si existe. «Suficiente» depende de la tarea, del usuario y de lo que está en juego; no equivale a un número fijo de frases.
- No optimizar solamente satisfacción, confianza declarada o rapidez. Medir si la persona detecta consejos erróneos y conserva capacidad para corregirlos. S1–S3 muestran que facilidad percibida, comprensión y calidad de decisión pueden divergir.

### Gaps

- Estos experimentos no comparan directamente resúmenes de agentes de programación en español ni permiten estimar una longitud óptima para Phantom.
- S4 aporta evidencia relevante sobre costes humanos de verificación, con validación documental limitada al resumen editorial; no se validaron sus resultados detallados.
- No se verificó un ensayo que aislase «recomendación primero» frente a «contexto primero» en este entorno. Se propone por adecuación a la necesidad del usuario, no como efecto causal demostrado.

## 2. ¿Cómo reducir lectura conservando incertidumbre, contraevidencia y procedencia?

### Takeaway

Propuesta: respuesta directa y material para decidir en la primera vista; pruebas y trazabilidad consultables sin tener que solicitarlas por conversación. La incertidumbre que puede cambiar la elección debe permanecer visible, aunque su desarrollo esté en el expediente.

### Cited Findings

**S5. Nielsen (2006), “Progressive Disclosure”, Nielsen Norman Group.** Contexto de práctica de diseño; no experimento controlado que valide esta política para agentes.

- Recomienda mostrar inicialmente lo más importante y ofrecer material especializado a demanda. Señala dos requisitos: acertar con la separación entre contenido inicial/secundario y hacer evidente y sencillo el acceso al segundo. También advierte del exceso de navegación y controles. — [Artículo original](https://www.nngroup.com/articles/progressive-disclosure/).
- Es orientación profesional sobre interfaces. Su extensión a resúmenes conversacionales y expedientes de evidencia es una propuesta de diseño, no un resultado experimental de NNGroup. — [Fuente y ejemplos originales](https://www.nngroup.com/articles/progressive-disclosure/).
- S2 observó mayor aceptación de consejos incorrectos aun con explicaciones; S3 observó que destacar anomalías podía ayudar donde más transparencia no ayudaba. Por tanto, conservar documentos en segundo plano no sustituye señalar en primer plano las excepciones decisivas. — [S2](https://arxiv.org/html/2006.14779v3); [S3](https://arxiv.org/html/1802.07810v5).

### Inferences

**Política por capas —propuesta para Phantom—**

1. **Responder primero a la petición exacta.** Si se pide una ruta, estado o aclaración puntual, dar ese dato. No convertir cada respuesta en una ficha de decisión ni introducir una recomendación que no se ha solicitado y no es necesaria para avanzar.
2. **Si hay una decisión real, presentar un brief:**
   - **Recomendación:** qué hacer, vinculada al objetivo del usuario.
   - **Razón:** el factor decisivo y su soporte; evitar un alegato acumulativo a favor.
   - **Impacto material:** qué cambia en comportamiento, alcance, compatibilidad, reversibilidad, tiempo o gasto, cuando corresponda.
   - **Incertidumbre / motivo para discrepar:** qué falta verificar, evidencia contraria relevante y en qué condición cambiaría la recomendación. No inventar una objeción para rellenar el campo.
   - **Elección del usuario:** solo lo que requiere realmente su criterio o autoridad. Si la instrucción ya autoriza la ejecución, proceder sin pedir aprobación ceremonial. Si una preferencia no resuelta cambia sustancialmente el resultado, formular una pregunta concreta con el intercambio de valor explícito.
3. **Evidencia a demanda:** enlace directo a un expediente con fuentes, fragmentos relevantes, archivos y líneas, diff o revisión identificada, comandos y resultados, supuestos y alternativas materiales. En una interfaz puede ser un desplegable; en chat, un enlace a una sección o archivo persistente. No terminar siempre con «¿quieres que amplíe?» ni obligar a pedir permiso para acceder a lo ya producido.
4. **Cierre de ejecución:** resultado alcanzado; aceptación comprobada y su alcance; coste material medido o estimado como tal; pendientes/bloqueos. Por ejemplo: «Corregido X. Aceptación: pasó Y en Z; integración no ejecutada. Coste: …, si es relevante y conocido. Pendiente: …». Omitir campos vacíos y no confundir pruebas pasadas con aceptación del usuario.

**Excepciones que deben aflorar incluso en modo breve, cuando existan:**

- Un requisito de aceptación incumplido o una comprobación clave no realizada.
- Evidencia que contradiga materialmente la recomendación; desacuerdo no resuelto entre resultados.
- Un supuesto o dato ausente que pueda cambiar la elección; fuente caducada para una afirmación sensible al tiempo.
- Un cambio material de alcance, coste, compatibilidad, exposición de datos o reversibilidad respecto a lo solicitado.
- Un bloqueo, resultado parcial o necesidad real de una decisión humana para continuar.

Estos elementos son excepciones concretas, no un bloque fijo de advertencias genéricas. Prueba de materialidad propuesta: «¿Podría esto hacer que el usuario eligiera otra opción, limitara la acción o exigiera una comprobación adicional?».

**Procedencia y puntos ciegos compartidos:**

- Si el mismo sistema recomienda y resume, puede excluir precisamente los datos que no reconoció como relevantes. Hacer que otro pase del mismo modelo resuma su justificación no proporciona por sí solo una verificación independiente. Es una vulnerabilidad de diseño inferida; los cinco trabajos no la cuantifican específicamente en pipelines de resumen LLM.
- Construir el resumen desde evidencias conservadas, no solo desde la narrativa del recomendador. Asociar las afirmaciones decisivas a observaciones inspeccionables; conservar también los fallos, resultados contrarios y supuestos abiertos. Registrar el alcance de la búsqueda o comprobación: «no encontrado en lo consultado» no significa «no existe».
- Distinguir **hecho verificado** —qué se observó y dónde—, **inferencia** —qué conclusión se extrae— y **propuesta** —qué se sugiere hacer—. Por ejemplo, «pasaron estas pruebas» es observación; «el cambio parece cubrir el requisito» es inferencia; «recomiendo desplegar» es propuesta. No usar una cifra de confianza autorreportada como si fuera probabilidad calibrada.
- Para un desacuerdo material, enlazar la evidencia contraria, no solo el resumen que hace el propio recomendador de ella. Cuando haya comprobación independiente real —otra fuente, prueba o revisión—, identificarla y delimitar qué verificó. Un enlace hace posible inspeccionar; no garantiza que la fuente sea correcta ni que se haya usado bien.
- En decisiones de consecuencias altas o evidencia conflictiva, priorizar la discrepancia y una comprobación específica antes de ejecutar. S1 respalda que cambiar la interacción puede reducir dependencia excesiva; no justifica imponer esperas, formularios o aprobaciones repetidas a todo el trabajo cotidiano.

### Gaps

- S5 no demuestra experimentalmente que ocultar evidencia tras un enlace conserve por sí mismo la gobernanza. Debe comprobarse que se descubre y se utiliza cuando importa.
- No hay en las fuentes revisadas validación directa de la arquitectura «recomendador + resumidor» ni de un mecanismo que garantice ausencia de omisiones compartidas.
- No puede afirmarse que mostrar contraevidencia garantice mejores decisiones: la estrategia adaptativa de S2 no mejoró significativamente el rendimiento final. Es una salvaguarda propuesta para preservar opciones de discrepancia, cuyo efecto debe evaluarse.

## 3. ¿Conviene imponer límites de longitud y cómo evaluar la política?

### Takeaway

Un presupuesto breve por defecto puede ser útil como contrato de producto; un tope estricto universal no está justificado por estas fuentes. La unidad de optimización debería ser el trabajo humano necesario para tomar una decisión correcta e informada, incluyendo el esfuerzo de verificar.

### Cited Findings

- S1 muestra que menos fricción subjetiva no equivale siempre a menor dependencia excesiva; S2, que añadir explicaciones no mejora necesariamente decisiones; S3, que más información puede interferir con detectar errores; S4, que el coste de verificar ayuda a entender cuándo una explicación sí resulta útil. Ninguno manipula un límite universal de palabras en briefs de agentes. — [S1](https://arxiv.org/html/2102.09692v1); [S2](https://arxiv.org/html/2006.14779v3); [S3](https://arxiv.org/html/1802.07810v5); [S4, resumen verificado](https://doi.org/10.1145/3579605).
- La divulgación progresiva exige acertar con lo que queda visible y evitar que navegar por los detalles se convierta en trabajo adicional. Es guía de práctica, no prueba de una extensión óptima. — [S5](https://www.nngroup.com/articles/progressive-disclosure/).

### Inferences

**Presupuesto inicial propuesto, no óptimo demostrado:**

- Consulta puntual: respuesta directa; sin plantilla obligatoria.
- Decisión: aproximadamente **80–150 palabras**, con los cinco elementos del brief cuando procedan y enlace al soporte.
- Ejecución: aproximadamente **40–100 palabras**, con resultado, aceptación/verificación, coste material y pendientes cuando existan.
- Son objetivos flexibles de primera vista. Excederlos si hace falta para preservar una excepción material o cumplir una solicitud de detalle. Si el breve ya permite decidir, no ampliarlo hasta llenar el cupo. No trasladar lo importante a un anexo solo para respetar una cifra.

**Ejemplo ficticio de brief; no observación sobre un repositorio real:**

> Recomiendo la corrección local: cubre el fallo observado y tiene menor alcance que sustituir el módulo. Impacto: cambia la validación de entrada; no se ha comprobado todavía la compatibilidad con clientes antiguos. Si hay clientes que dependen de entradas hoy toleradas, cambiaría la recomendación. La opción local encaja con tu petición de corregir el fallo; esa compatibilidad debe comprobarse antes del despliegue. Evidencia: caso de reproducción, diff y resultados en el expediente enlazado.

**Evaluación propuesta —investigación de producto, no implementada—:**

- Comparar comunicación actual, brief con evidencia accesible y resumen de extensión estricta manteniendo iguales los hechos y la calidad de las recomendaciones. Incluir tanto consejos correctos como incorrectos y casos con contraevidencia.
- Medir calidad de la elección según criterios fijados antes; aceptación de consejo erróneo; capacidad de identificar la incertidumbre decisiva; tiempo total hasta decidir **incluyendo consultas al expediente**; esfuerzo percibido; omisiones materiales del resumen. Medir también rechazos de consejo correcto para evitar sustituir sobredependencia por desconfianza indiscriminada.
- Evaluar que cada afirmación crítica tenga soporte fiel y localizable; que las excepciones no desaparezcan por compresión; y que hechos, inferencias y propuestas sean distinguibles. No usar clics en evidencia como sustituto de comprensión.
- Analizar por experiencia del usuario y consecuencias de la tarea. Reducir tiempo conservando calidad y detección de errores sería un éxito; reducir tiempo aumentando aceptación de errores sería un fracaso, aunque el resumen guste más.
- No presentar esta política como «breve = seguro». El objetivo propuesto es **menos lectura obligatoria, menor coste de comprobación y ninguna omisión material conocida**.

### Gaps

- No se ha determinado empíricamente que 80–150 o 40–100 palabras sean mejores que otras extensiones. Tampoco un máximo óptimo de viñetas, alternativas o enlaces.
- La selección consta de cuatro trabajos primarios y una guía de diseño; no es una revisión sistemática ni un inventario exhaustivo hasta noviembre de 2026. Hubo límites de acceso: búsquedas de arXiv devolvieron 429/timeout y el texto completo de S4 no fue accesible. No se infiere ausencia de investigación reciente.
- La transferencia desde clasificación, nutrición, valoración inmobiliaria y laberintos a gobernanza de agentes de programación sigue pendiente de validación. La evidencia apoya cautela frente a explicación persuasiva y atención a verificación, no certifica el esquema concreto de Phantom.
