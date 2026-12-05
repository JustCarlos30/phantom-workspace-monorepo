# Phantom: gobernanza humana ligera e intervención por excepción

Notas de investigación — **4 de noviembre de 2026**. Alcance: autoridad sobre convenciones y decisiones importantes, delegación revocable e interrupciones selectivas. Bootstrap/Cartographer y todas las reglas propuestas para Phantom son **hipótesis de diseño**, no comportamiento de un producto verificado. Se consultaron cinco fuentes principales; no se ejecutaron experimentos ni se auditó su implementación. Documentación viva: fecha de consulta, no snapshot histórico. El informe previo «Harness mínimo con criterio» se usó solo para delimitar el alcance.

**Lectura rápida:** delegar decisiones ordinarias dentro de límites confirmados; preguntar por excepciones materiales o conflictos de autoridad; informar sin exigir respuesta cuando el trabajo ya esté autorizado; aplazar la rama bloqueada si falta respuesta. La confianza y la frecuencia de un patrón no pueden promoverlo a obligación. Estas son recomendaciones derivadas, pendientes de validación en Phantom.

## 1. ¿Cuándo preguntar, actuar, informar o aplazar?

### Conclusión

Preguntar tiene valor cuando una respuesta puede cambiar una decisión y evita un coste mayor que la interrupción. Antes de optimizar esa utilidad, Phantom debería comprobar si la decisión pertenece al mandato delegado: una acción fuera del mandato no se vuelve autorizada porque parezca beneficiosa.

### Hallazgos citados

- **[S1] Eric Horvitz, “Principles of Mixed-Initiative User Interfaces”, CHI 1999, pp. 159–166.** El original propone considerar incertidumbre, costes y beneficios de actuar o no actuar, estado de atención y diálogo para resolver incertidumbres relevantes. El apartado “Dialog as an Option for Action” incorpora preguntar como otra acción con utilidad esperada; los umbrales pueden fijarse directamente por diseñadores o usuarios. Es un marco de diseño y decisión ilustrado mediante LookOut, un asistente de calendario/correo, no una validación universal de agentes autónomos. [Texto original del autor](https://erichorvitz.com/chi99horvitz.pdf).
- **[S2] Piotr D. Adamczyk y Brian P. Bailey, “If Not Now, When?: The Effects of Interruption at Different Moments Within Task Execution”, CHI 2004, 24–29 de abril, pp. 271–278.** Experimento intrasujeto con **16 estudiantes**, tres clases de tareas —edición, búsqueda y medios— y cuatro condiciones de interrupción. Los momentos previstos como mejores produjeron menos molestia, frustración y presión temporal que los peores, y mayor respeto percibido. No hubo efectos significativos sobre tiempo de la interrupción ni latencia aproximada de reanudación; el efecto significativo descrito sobre tiempo de tarea correspondió al tipo de tarea. La interrupción era una noticia con pregunta en ventana de pantalla completa, no una consulta de programación. Véanse método y resultados, pp. 273–276. Se omiten porcentajes porque el resumen y el cuerpo expresan de forma inconsistente algunas comparaciones relativas. [Artículo original, copia alojada en Interruptions.net](https://interruptions.net/literature/Adamczyk-CHI04-p271-adamczyk.pdf).
- **[S3] Saleema Amershi, Dan Weld, Mihaela Vorvoreanu, Adam Fourney, Besmira Nushi, Penny Collisson, Jina Suh, Shamsi Iqbal, Paul N. Bennett, Kori Inkpen, Jaime Teevan, Ruth Kikin-Gil y Eric Horvitz, “Guidelines for Human-AI Interaction”, CHI 2019, mayo de 2019, artículo 3.** Propone 18 guías, evaluadas mediante varias fases; el estudio con profesionales incluyó **49 participantes y 20 productos**. G3 recomienda ajustar el momento al contexto, G4 mostrar información pertinente y G10 desambiguar o reducir el servicio ante incertidumbre sobre objetivos. La evaluación respalda la pertinencia de las guías como instrumento de diseño, no una mejora causal demostrada de Phantom. [Ficha y autoría](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/); [original, tabla 1 y evaluación](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

### Inferencias para Phantom — propuestas, no resultados

**Orden de decisión:** comprobar mandato y normas → intentar resolver incertidumbre factual con evidencia disponible → elegir acción y momento. No preguntar al usuario por algo que el repositorio permite averiguar de manera barata y autorizada. No buscar más evidencia técnica para eludir una decisión que solo le corresponde al usuario. Derivación de [S1](https://erichorvitz.com/chi99horvitz.pdf) y [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

| Respuesta propuesta | Condición | Ejemplo acotado |
|---|---|---|
| **Actuar** | Dentro del mandato, compatible con normas confirmadas y sin excepción material. | Corregir un bug y ejecutar comprobaciones pertinentes ya autorizadas. |
| **Preguntar** | Falta una decisión reservada, hay conflicto normativo no resuelto o se necesita ampliar sustancialmente alcance/presupuesto. También si una aclaración útil supera su coste. | El arreglo mínimo conservaría una API; la alternativa cambia el contrato público. |
| **Informar sin bloquear** | La decisión ya está delegada, pero su resultado o desviación es relevante para orientarse o corregir. | Se descartó una convención inferida porque una instrucción vigente la contradice. |
| **Aplazar** | No hay respuesta o conviene esperar un punto de menor interrupción sin ejecutar la decisión pendiente. | Dejar una migración opcional pendiente y seguir con una corrección independiente autorizada. |

La tabla es una política propuesta, inspirada en las alternativas de [S1](https://erichorvitz.com/chi99horvitz.pdf) y en contextualización/reducción de servicio de [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf); no una taxonomía experimentalmente validada.

**Valor de aclaración:** como extensión conceptual de S1, comparar la mejor decisión disponible ahora con la mejor decisión después de recibir una respuesta: `valor neto ≈ reducción esperada de pérdida − coste de preguntar, leer y retomar − coste de retraso`. Incluir posibilidad de no respuesta y respuestas ambiguas. Una duda de baja confianza puede no merecer pregunta si todas las respuestas conducen al mismo parche; una duda pequeña puede merecerla si cambia una decisión costosa. No estimar el beneficio de una respuesta suponiendo que siempre será perfecta. Sin probabilidades calibradas, usar categorías y umbrales explícitos; no porcentajes inventados. [Base decisional, S1](https://erichorvitz.com/chi99horvitz.pdf).

**Interrupción mínima útil:** una tarjeta con decisión requerida, recomendación, consecuencia diferencial y alcance de la autorización; detalle bajo demanda. Ejemplo: «La alternativa B rompe la API pública y excede el arreglo pedido. Recomiendo A, que conserva compatibilidad. ¿Mantener A o ampliar a B? Sin respuesta, B queda pendiente». Agrupar preguntas relacionadas que no sean urgentes; evitar repetir la misma pregunta mientras siga pendiente. El punto adecuado es una transición de la actividad humana, no necesariamente cada fin de herramienta del agente. Son adaptaciones de [S2](https://interruptions.net/literature/Adamczyk-CHI04-p271-adamczyk.pdf) y de G3/G4/G11 de [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

### Vacíos y límites

- No se encontró en estas fuentes un umbral universal de dinero, tiempo o tamaño del diff para preguntar. «Importante» debe concretarse con el usuario, preferiblemente en términos de consecuencias y límites existentes.
- S2 estudia el momento de interrupciones impuestas, no cuántas aprobaciones conviene solicitar ni cómo conservar autoridad normativa. No permite trasladar sus magnitudes a programación.
- Aplazar sin avisar también puede costar: distinguir «hay una decisión pendiente» de reclamar atención inmediata. No se ha validado aquí una política óptima de agrupación o recordatorios.

## 2. ¿Cómo delegar sin ceder autoridad normativa y conservar corrección, override y revocación?

### Conclusión

Separar lo que el agente cree del proyecto de lo que está autorizado a exigir. La delegación debería reducir preguntas repetidas dentro de un mandato visible y revocable, sin convertir patrones, confianza, éxito previo o silencio en consentimiento.

### Hallazgos citados

- G8 y G9 de Amershi et al. recomiendan descarte y corrección eficientes; G11 permite acceder a una explicación; G14 pide adaptación cautelosa; G15 feedback granular; G16 comunicar consecuencias del feedback; G17 controles globales. G13 recomienda aprender del comportamiento, pero **no establece que aprender una preferencia equivalga a recibir autorización para imponer una regla**. Esta última distinción no está resuelta como protocolo de gobierno en el artículo. [S3, tabla 1 y apéndice](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).
- Horvitz incluye invocación y terminación directas, reducción del coste de equivocarse y refinamiento conjunto de resultados. LookOut permite configurar umbrales de diálogo/acción; cuando pregunta y no recibe respuesta, termina retirándose, en lugar de describir el silencio como confirmación. Es un ejemplo contextual, no una garantía general de consentimiento. [S1, “Handling Invocation Failures” y “Dialog as an Option for Action”](https://erichorvitz.com/chi99horvitz.pdf).

### Inferencias para Phantom — contrato propuesto

**Bootstrap/Cartographer debería producir tres clases independientes**, con procedencia y alcance, no un listado indistinto de «reglas». Es una propuesta específica para Phantom, motivada por controles y adaptación cautelosa de [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf):

1. **Norma explícita:** instrucción emitida por el usuario o por una fuente cuya autoridad haya reconocido. Registrar quién la estableció, para qué tareas/rutas y con qué vigencia. No hace falta reconfirmar cada aplicación de una norma ya autorizada.
2. **Hecho observado:** «el CI ejecuta este comando», con evidencia y fecha. Describe una condición; puede incluso revelar un obstáculo técnico, pero no concede permiso para alterar políticas o desactivar controles.
3. **Convención inferida:** «los módulos comparables suelen usar este patrón», con ejemplos, contraejemplos y confianza. Puede guiar una elección ordinaria ya delegada; no debe prohibir alternativas como si fuese mandato.

**Promoción a política:** propuesta identificada → aprobación explícita del usuario autorizado, vinculada al contenido y alcance → norma activa. Una negativa conserva el rechazo; ausencia de respuesta conserva el pendiente o permite archivarlo sin activación. La aprobación de un parche no aprueba automáticamente una regla permanente. Una autorización explícita a una familia delimitada de decisiones sí permite actuar repetidamente dentro de ella: es consentimiento previo, no consentimiento por silencio. Diseño propuesto a partir de G14/G16/G17 de [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

**Delegación compacta:** objetivo/criterio de aceptación, decisiones ordinarias delegadas, decisiones reservadas, límites materiales y duración. Mostrar solo excepciones nuevas respecto al mandato vigente; no exigir que el usuario lea o apruebe un manual completo antes de trabajar. Una instrucción concreta puede otorgar el mandato sin formulario adicional, siempre que no se inventen poderes persistentes. [Inferencia desde S1](https://erichorvitz.com/chi99horvitz.pdf) y [S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

**Controles de bajo esfuerzo:** «corrige este caso», «usa esta excepción solo aquí», «cambia la norma para este proyecto», «deja de aplicar esa inferencia» y «retira este permiso». Una corrección local no cambia por defecto la norma global. Un override temporal lleva alcance/caducidad; una sustitución permanente crea nueva versión. El resumen confirma brevemente qué cambió y cómo afectará al trabajo siguiente. Explicación accesible sobre demanda, no relato extenso obligatorio. [Derivación de G9/G11/G15–17, S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

**Conflicto:** aplicar precedencia solo si está previamente definida y es pertinente al alcance. Ante dos instrucciones autorizadas incompatibles sin precedencia resolutiva, preguntar mostrando el conflicto concreto; no resolver por mayoría de archivos, antigüedad aparente o confianza del modelo. Un «continúa» ambiguo no debería convertirse automáticamente en aprobación de todas las propuestas pendientes. Este protocolo es una elección de gobierno de Phantom, no una conclusión empírica de S1–S3.

### Vacíos y límites

- Las fuentes HCI seleccionadas no proporcionan un modelo formal de autoridad sobre convenciones de repositorio. La separación norma/hecho/inferencia y la regla de no consentimiento por silencio son decisiones propuestas para satisfacer la preferencia explícita del usuario.
- No se ha inspeccionado Phantom ni verificado Bootstrap/Cartographer. No hay evidencia aquí de que ya registren procedencia, mantengan límites o pidan las excepciones correctas.

## 3. ¿Cómo hacer efectiva esa gobernanza en estado y permisos, y qué queda por validar?

### Conclusión

El mandato debe tener representación persistente y comprobación antes de ejecutar efectos; el texto del prompt ayuda a elegir, pero no basta para imponer límites. La documentación oficial muestra mecanismos aprovechables, sin garantizar por sí sola la autoridad humana ni la corrección semántica de una decisión.

### Hallazgos citados

- **[S4] Anthropic, “Configure permissions”, documentación oficial de Claude Code, sin fecha editorial indicada, consultada el 4-11-2026.** Distingue `allow`, `ask` y `deny`, con precedencia documentada `deny → ask → allow`. Afirma expresamente que los permisos los impone Claude Code, no el modelo, y que instrucciones en prompt/CLAUDE.md no cambian el acceso concedido. La misma página advierte que patrones de Bash no forman una frontera de seguridad del programa y que restricciones de archivos no cubren todos los accesos indirectos de procesos arbitrarios; remite al sandbox para imposición de filesystem/red. Es un contrato documentado con límites, no auditoría independiente ni garantía de respetar convenciones abstractas. [S4, “Manage permissions”, “What a Bash rule doesn't match” y “What Read and Edit rules cover”](https://code.claude.com/docs/en/permissions).
- **[S5] LangChain, “Interrupts”, documentación oficial de LangGraph, sin fecha editorial indicada, consultada el 4-11-2026.** `interrupt()` pausa y persiste estado mediante checkpointer; espera hasta reanudación con `Command(resume=...)` y el mismo `thread_id`. Documenta edición humana de resultados y herramientas. Al reanudar, el nodo se ejecuta desde el principio: los efectos previos pueden repetirse y requieren idempotencia o separación; incluso efectos posteriores necesitan deduplicación ante ciertos fallos/reintentos. La pausa no autentica por sí sola al decisor ni acredita la calidad de la aprobación. [S5, “Pause”, “Resuming”, “Review and edit state” y “Rules of interrupts”](https://docs.langchain.com/oss/python/langgraph/interrupts).

### Inferencias para Phantom — diseño de estado, sin implementación

**Estado mínimo propuesto:** mandato versionado; registros separados de normas/hechos/inferencias; propuestas pendientes; decisiones humanas con identidad/procedencia, alcance y versión; concesiones de capacidad con vigencia; consumo de presupuesto; decisiones revocadas. Una puntuación de confianza describe evidencia, nunca activa una concesión. La propuesta se apoya en la separación entre instrucciones/permisos de [S4](https://code.claude.com/docs/en/permissions) y persistencia/reanudación de [S5](https://docs.langchain.com/oss/python/langgraph/interrupts).

**Transiciones explícitas:** una propuesta puede quedar pendiente, aprobarse, rechazarse o expirar; solo un evento humano válido activa la concesión o norma correspondiente. Timeout, cerrar la tarjeta, compactar conversación, reiniciar sesión o no contestar no producen esa transición. La tarea ordinaria puede continuar con autoridad previa suficiente, pero la acción excepcional sigue bloqueada. El runtime debe distinguir `notify` de `request_decision`; leer un aviso no es aprobar. Es una especificación propuesta, no garantía ya ofrecida por S4/S5.

**Punto de ejecución:** antes de cada efecto, comprobar capacidad, alcance, presupuesto restante y versión vigente; rechazar una acción incompatible o producir la solicitud puntual correspondiente. El presupuesto es agregado al mandato, no se reinicia por reintento. El agente no debe poder editar el registro autoritativo para otorgarse permisos. Toda vía equivalente de ejecución debe pasar por el mismo control; si se permite shell general, una regla sobre la herramienta de edición no cubre automáticamente escrituras por shell. Para límites técnicos fuertes, usar ejecutor/aislamiento adecuados a esos límites. [Motivación y límites documentados en S4](https://code.claude.com/docs/en/permissions).

**Límite semántico:** un permiso de escritura no determina si una modificación cambia una API o contradice una convención. Combinar juicio del agente con comprobaciones deterministas de reglas mecanizables —p. ej., límites de presupuesto, rutas o contratos detectables— y revisión por excepción de lo restante. No prometer que un clasificador semántico impone perfectamente la voluntad humana. La distinción deriva del alcance de permisos por herramientas de [S4](https://code.claude.com/docs/en/permissions); la solución combinada es propuesta propia.

**Reanudar y revocar:** vincular la respuesta al ID de decisión y a la versión exacta de la propuesta; si el contenido cambia materialmente, invalidar la aprobación anterior. Al revocar, invalidar acciones en cola y volver a comprobar antes de efectos posteriores. Solicitar cancelación de trabajo en curso cuando sea posible y comunicar qué ya ocurrió: revocar acceso futuro no deshace un efecto completado. Separar pausa, aprobación y ejecución idempotente; un checkpoint no es rollback de servicios externos. [Derivación de las reglas de reanudación/efectos de S5](https://docs.langchain.com/oss/python/langgraph/interrupts).

**Comprobaciones futuras acotadas:** evaluar tareas reales emparejadas y unos pocos casos de frontera: patrón mayoritario contra norma explícita; propuesta sin respuesta; permiso revocado mientras hay trabajo en cola; reanudación tras cambiar propuesta; ampliación de presupuesto. Medir minutos humanos activos, decisiones excepcionales detectadas/omitidas, preguntas redundantes, lectura requerida y correcciones efectivas, junto a calidad del resultado. Menos preguntas por sí solo no demuestra mejor gobierno. Esta evaluación se propone; no se realizó. [Motivación HCI contextual de S2](https://interruptions.net/literature/Adamczyk-CHI04-p271-adamczyk.pdf) y [controles de S3](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf).

### Vacíos y límites

- No se fijaron versiones ni commits de S4/S5 y no se ejecutó su software. Las afirmaciones sobre mecanismos son documentales y dependientes de configuración; no se extienden a Phantom.
- Ni las guías de diseño, ni el laboratorio de S2, ni los ejemplos de permisos/pausa prueban que «gobernanza por excepción» sea universalmente superior. Su transferencia a tareas de código largas, efectos externos y preferencias cambiantes necesita evaluación local.
- Falta acordar con el usuario el pequeño conjunto de decisiones reservadas y los límites materiales. Esa definición no requiere aprobación repetida del trabajo ordinario; sí requiere evitar que el agente la amplíe por inferencia.
