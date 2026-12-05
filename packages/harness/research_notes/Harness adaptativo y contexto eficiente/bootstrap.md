# Bootstrap de proyecto y descubrimiento económico de convenciones

Consulta: **4 de noviembre de 2026**. Extensión de `/home/carlosj/harness-engineer/reports/Harness mínimo con criterio.md`, leído como antecedente. Estas notas investigan el onboarding, la vigencia del conocimiento y la verificación específica; no reevalúan la arquitectura general ni implementan configuración. Las recomendaciones identificadas como propuestas no son resultados experimentales. Se utilizan siete fuentes principales: dos trabajos empíricos, documentación de Codex y Claude Code, y documentación de pnpm, Turborepo y Nx; el caso OpenAI ya citado en el informe sirve como octava fuente de contraste operativo.

## 1. ¿Qué evidencia justifica un Bootstrap reutilizable frente a explorar todo en cada tarea?

### Takeaway

No hay evidencia aquí de que un Bootstrap interrogativo sea universalmente rentable. Sí hay razones para probar una **inicialización breve, revisable y actualizada por cambios**, concentrada en conocimiento operativo no obvio y errores recurrentes: generar otro resumen general del repositorio no ha demostrado mejorar la resolución y puede aumentar el trabajo.

### Cited Findings

- **Identidad y fechas verificadas.** *Evaluating AGENTS.md: Are Repository-Level Context Files Helpful for Coding Agents?*, Thibaud Gloaguen, Niels Mündler-Sasahara, Mark Niklas Müller, Veselin Raychev y Martin Vechev, afiliaciones ETH Zurich y LogicStar.ai. arXiv **2602.11988**: v1 del **12-02-2026**, v2 del **23-06-2026**, v3 del **29-09-2026**. Se toma v3 como referencia principal, no un titular de febrero. Su benchmark propio ahora se llama **CTXbench**; en v1 aparecía como AGENTbench. — [Registro y versiones](https://arxiv.org/abs/2602.11988); [texto v3](https://arxiv.org/html/2602.11988v3).
- **Diseño y alcance.** Comparan ausencia de archivo, archivo generado mediante inicialización recomendada por cada agente y archivo comprometido por desarrolladores, este último solo donde existe. Son **300 tareas SWE-bench Lite de 11 repositorios Python**, y **138 tareas CTXbench de 12 repositorios Python**. Cuatro parejas agente/modelo: Claude Code/Sonnet-4.5, Codex/GPT-5.2, Codex/GPT-5.1 mini y Qwen Code/Qwen3-30B-coder. Una ejecución por combinación principal, no repeticiones independientes de cada tarea. CTXbench usa descripciones y tests generados con ayuda de un LLM y revisión; la cobertura media del código modificado es **75 %**, con mínimo **2,5 %**. — [v3, §§3–4](https://arxiv.org/html/2602.11988v3).
- **Efecto exacto publicado, sin confundir versiones.** En v3, los archivos generados empeoran el resultado en **5 de 8** configuraciones; el texto reporta caídas medias de «**0.5%**» en SWE-bench y «**2%**» en CTXbench, pero **no significativas**, con p=**0,87** y **0,37**. El coste de inferencia aumenta en promedio **20 % y 23 %**, respectivamente; los pasos aumentan **2,45 y 3,92**. Los archivos de desarrolladores mejoran «**2.4%**» frente a ausencia, p=**0,21**, y superan a los generados, p=**0,038**. Se preserva la notación porcentual del artículo: no se la transforma sin reconstruir datos en puntos porcentuales. **No demuestra equivalencia ni una pérdida universal del 4 %.** — [v3, §4.2 y tabla 3](https://arxiv.org/html/2602.11988v3).
- **Advertencia interna de reporte.** El resumen de v3 dice coste «over 20% on average»; el párrafo de archivos humanos dice «at most 19%», pero su tabla 2 muestra, por ejemplo, GPT-5.2/CTXbench **0,38 → 0,54 USD**, aproximadamente **+42 %** usando cifras redondeadas. No debe citarse ese «máximo 19 %» como máximo por modelo. La tabla y la frase narrativa no coinciden en esa lectura; estas notas no resuelven el denominador pretendido por los autores. — [v3, tabla 2 y §4.2](https://arxiv.org/html/2602.11988v3).
- **Qué significa el sobrecoste.** Encontraron más tests, exploración y uso de herramientas específicas. Mencionar `uv` se asocia a **1,6 usos/tarea**, frente a menos de **0,01** sin mención; no es una tasa de cumplimiento de toda norma. Los mapas generales no redujeron de forma apreciable los pasos hasta el primer archivo del parche de referencia. Por tanto, «no mejoró el benchmark funcional» no equivale a «no transmitió instrucciones», ni a «ese trabajo adicional no tenía valor para requisitos externos al benchmark». — [v3, §4.3](https://arxiv.org/html/2602.11988v3).
- **La versión inicial no debe mezclarse con la revisada.** La introducción de v1 hablaba de mejora media humana del **4 %** y caída generada del **3 %**, mientras su sección de resultados ya daba otras desagregaciones. No es correcto convertir esas frases en un único efecto causal vigente de AGENTS.md. — [v1](https://arxiv.org/html/2602.11988v1); [v3](https://arxiv.org/html/2602.11988v3).
- **Evidencia positiva, con límites importantes.** Shepard y Albrecht, *Probe-and-Refine Tuning of Repository Guidance for Coding Agents*, v2 del **19-06-2026**, refinan guías con probes sintéticos durante **3–5 iteraciones**, unas **22 llamadas por iteración**, y las reutilizan por repositorio. En **500 tareas SWE-bench Verified × 4 ensayos**, Qwen3.5-35B-A3B a 200 pasos consigue **33,0 %** resueltas frente a **28,3 %** con base estática y **25,5 %** sin guía: **+4,7 y +7,5 puntos porcentuales**, p<0,001 en ambos contrastes. La guía refinada promedia **2.754 caracteres**, frente a **1.687** de la estática, una diferencia de longitud que los autores reconocen como confusor. — [texto primario, §§3–4](https://arxiv.org/html/2606.20512v2).
- **Por qué no extrapolar ese beneficio.** Utilizan un harness propio con contexto efectivo de **16k**, un camino adicional de generación de parche si el bucle falla, y guías obtenidas de un commit fijo por repositorio aplicadas a tareas de otros commits. **231/500** tareas son Django. La mejora principal demostrada corresponde a un modelo; la transferencia entre modelos puede degradar el comportamiento. No mide un Bootstrap con preguntas humanas, ni JS, ni ahorro neto amortizado. — [Probe-and-Refine, §§3–4, 7 y 9](https://arxiv.org/html/2606.20512v2).
- **La propuesta de preguntas tiene precedente de producto, no validación causal.** La documentación actual de Claude Code describe `/init` y un flujo interactivo opcional con `CLAUDE_CODE_NEW_INIT=1`: exploración, preguntas para cubrir lagunas y propuesta revisable. Que el producto lo ofrezca no demuestra mejora de calidad o ahorro. — [Claude Code, memoria e inicialización](https://code.claude.com/docs/en/memory).

### Inferences

**Propuesta de ciclo mínimo para el caso planner–Cartographer–subagentes:**

1. **Bootstrap inicial al incorporar el proyecto**, o al detectar que no hay mapa utilizable: descubrir instrucciones existentes, comandos/CI, límites del workspace y decisiones no recuperables del código. El Cartographer produce hechos con referencias e incógnitas, no un catálogo exhaustivo ni políticas nuevas.
2. **Preguntas focalizadas después de ese descubrimiento.** Evitar que el usuario recite `package.json`; preguntar aquello cuya respuesta cambie arquitectura, aceptación o coste de verificación. Como presupuesto inicial propuesto, agrupar **3–5 preguntas**, sin tratar el número como óptimo empírico.
3. **Validar y persistir el mínimo**: normas explícitas con alcance; mapa operacional e índice de fuentes; recetas de verificación que realmente existen. La respuesta del usuario debe quedar accesible a los ejecutores posteriores, no solo en el historial del planner.
4. **En cada tarea**, comprobar identidad/versión del mapa y cambios relevantes, resolver alcance de instrucciones para las rutas objetivo y leer código/tests vecinos. No repetir el escaneo completo ni suponer que el mapa sustituye la exploración local.
5. **Al cerrar**, proponer actualización solo si apareció un hecho durable, una contradicción o una corrección repetible. Excluir detalles transitorios de la tarea y no convertir el parche recién generado en una nueva convención por sí solo.

**Cuándo preguntar:** cuando hay dos decisiones plausibles con consecuencias distintas y la respuesta no está en fuentes vigentes, o cuando una norma explícita contradice ejemplos actuales. Heurística de diseño: preguntar si el daño esperado de asumir mal supera el coste de interrumpir; no hay umbral cuantitativo validado aquí.

Preguntas de alto valor para este usuario:

- «Para “sin fallbacks”, ¿se prohíbe sustituir fallos de infraestructura por resultados vacíos, mantener rutas legacy o ambas cosas? Muéstrame un caso prohibido y uno permitido».
- «Estos archivos siguen un patrón antiguo, pero tu norma actual lo contradice: ¿deben conservarse solo por compatibilidad o migrarse en el alcance solicitado?».
- «El script local y CI verifican conjuntos distintos: ¿qué conjunto define aceptación para este paquete y qué servicios necesita?».
- «¿Este proyecto debe seguir siendo JavaScript, y qué comprobación estática ya se considera obligatoria?»; no proponer TypeScript por defecto.

### Gaps

- Ninguno de los dos experimentos evalúa directamente Bootstrap humano frente a Cartographer por tarea, ni el patrón concreto de tarjetas portátiles y delegación del usuario.
- No se replicaron experimentos ni se auditaron íntegramente datasets/código. Los resultados son afirmaciones primarias leídas, no mediciones propias. No consta aquí una confirmación de revisión por pares.
- No hay estimación defendible del ahorro para este usuario sin medir coste inicial, mantenimiento, exploración evitada e incumplimientos en sus proyectos.

## 2. ¿Cómo separar normas, inferencias y memoria, preservando procedencia y frescura?

### Takeaway

El mapa debe funcionar como **caché de conocimiento con procedencia**, mientras las normas explícitas conservan autoridad y alcance propios. Una pauta frecuente en el código no autoriza al Cartographer a revocar «sin fallbacks»; que una regla esté escrita tampoco garantiza su cumplimiento.

### Cited Findings

- **La carga depende del cliente y del directorio.** Codex construye su cadena una vez por ejecución, desde instrucciones globales hasta directorio actual, con `AGENTS.override.md` antes de `AGENTS.md` y hasta un archivo por directorio; el límite combinado predeterminado es **32 KiB**. La documentación indica reiniciar una sesión si se pretende reconstruir la cadena. Esto no significa que todo archivo anidado del repositorio ya esté cargado. — [OpenAI, descubrimiento de AGENTS.md](https://developers.openai.com/codex/guides/agents-md).
- **Memoria e instrucciones no son configuración ejecutable.** Claude Code distingue instrucciones escritas de auto memory y dice explícitamente que ambas son contexto, no enforcement. La memoria principal no se carga en subagentes ordinarios; una bifurcación de conversación es una excepción documentada. Las reglas por rutas y los documentos detallados permiten carga selectiva. Las importaciones `@` cargan el contenido, por lo que dividir archivos mediante importación no reduce por sí mismo el contexto. — [Claude Code, memoria](https://code.claude.com/docs/en/memory).
- **La compatibilidad no es semántica universal.** La documentación actual de Claude Code admite AGENTS.md desde **v2.1.277**, con condiciones: por defecto un CLAUDE.md o CLAUDE.local.md aplicable puede impedir su carga directa; no lee AGENTS.override.md como Codex. Por ello hay que registrar versión y fuentes efectivamente cargadas, no trasladar reglas de precedencia entre clientes. Es documentación viva consultada hoy, no descripción garantizada de febrero. — [Claude Code, apartado AGENTS.md](https://code.claude.com/docs/en/memory); [Codex](https://developers.openai.com/codex/guides/agents-md).
- **Caso operativo de frescura, ya presente en el informe previo.** OpenAI describe índice breve, documentación versionada como sistema de registro, validaciones de enlaces/estructura y revisión recurrente de documentación obsoleta. También reconoce que los agentes replican patrones existentes, incluso los deficientes. Es un caso interno de ingeniería, no un ensayo del esquema propuesto abajo. — [Harness engineering, 11-02-2026](https://openai.com/index/harness-engineering/).

### Inferences

**Propuesta: distinguir tres clases de entrada, sin fusionarlas en un “resumen verdadero”.**

| Clase | Ejemplo | Tratamiento propuesto |
|---|---|---|
| Norma explícita | «Este repo sigue en JS»; «no ocultar fallos con datos vacíos» | Identificar emisor, decisión, alcance, excepciones y fecha; un patrón contrario es conflicto/deuda, no revocación. |
| Hecho operacional observado | `test:unit` existe y CI lo ejecuta tras codegen | Referencia a archivo/símbolo y revisión; ejecución reciente si se afirma que funciona. No confundir script existente con comando comprobado. |
| Convención inferida | Tres módulos cercanos usan una factoría | Conservar muestra, contraejemplos, confianza y ámbito; no elevar a invariante sin decisión explícita. |

La autoridad es **por tipo de afirmación**, no una lista total: una decisión aprobada determina lo que se quiere; manifest/CI/ejecución informan lo que hay y funciona. Si chocan, registrar la discrepancia. Una CI verde no invalida una prohibición de diseño; una norma antigua no demuestra que su comando siga existiendo. La jerarquía obligatoria del harness sigue aplicando por encima de este esquema de conocimiento.

**Esquema mínimo propuesto**, independiente de formato o herramienta; no pide crear todos estos archivos:

```yaml
project: {id: <identidad-estable>, scope: <raíz-o-workspace>}
revision: <versión-del-mapa>
verified_at: <fecha>
repo_state: {commit: <si-existe>, dirty: <sí/no>, source_hashes: <entradas-relevantes>}
toolchain: {runtime: <observado>, manager: <observado>, workspace_source: <ruta>}
entrypoints: [{area: <dominio>, paths: <pocas-rutas>, source: <referencia>}]
norms:
  - id: <estable>
    kind: explicit | observed | inferred
    statement: <conducta-concreta>
    scope: <rutas/capas>
    source: <archivo-sección-o-decisión-usuario>
    verified_at: <fecha>
    exceptions: <explícitas-o-no-definidas>
    check: <comprobación-existente-o-revisión-semántica>
verification:
  - id: <estable>
    cwd: <directorio>
    argv: <comando-real>
    requires: <generación/build/servicios>
    covers: <qué-verifica>
    last_result: <pass/fail/no-ejecutado + revisión/fecha>
unknowns: [<incógnitas-que-afectan-decisiones>]
```

Mantener en el contexto común una vista compacta: identidad, normas críticas, comandos principales e índice; evidencias extensas y ejemplos se consultan por ámbito. Presupuesto inicial orientativo **500–1.000 tokens** para esa vista, medido y revisable, no “tamaño óptimo” demostrado.

**Tarjeta portable propuesta:** objetivo/aceptación, identidad de proyecto y versión del mapa, rutas objetivo, IDs **y texto breve** de invariantes aplicables, referencias de procedencia, comandos con `cwd`/prerrequisitos y dudas pendientes. Un enlace solo no garantiza que el subagente lo abra; copiar toda la memoria tampoco es necesario. El planner selecciona el contexto; cada ejecutor confirma que sus rutas no activan normas adicionales y reporta conflictos. Compartir conocimiento no exige añadir otro agente permanente.

**Actualización e invalidación propuestas:**

- Comprobar al inicio identidad, alcance, cambios desde la revisión y hashes de fuentes del mapa; incluir cambios sin commit. Un nuevo commit no invalida todo: invalida las entradas que dependan de sus archivos o decisiones.
- Cambios en manifests, lockfile, versión del runtime, definición de workspaces, CI o configuración de tareas invalidan recetas/toolchain; movimiento de paquetes invalida rutas/grafo; cambios de linter/arquitectura invalidan los checks asociados.
- Una corrección explícita invalida de inmediato la formulación anterior dentro de su alcance. Mantener motivo de sustitución y no conservar dos órdenes activas incompatibles.
- Un comando inexistente o fallido rebaja el estado «verificado» y abre una discrepancia; no inventar automáticamente un comando sustituto. Distinguir fallo de entorno de fallo del cambio.
- Fecha reciente no implica verdad. Los hashes detectan modificaciones, no verdad semántica; la ausencia de modificaciones tampoco descarta un cambio externo. Revisar de nuevo cuando el trabajo toque esa zona o tras incidencias.
- Las normas permanecen hasta revocación explícita, aunque sus ejemplos/checks necesiten mantenimiento. Las inferencias se revalidan con muestras locales; no se vuelven normas por acumular repeticiones en memoria.

**“Sin fallbacks”: concretar el contrato, no prohibir palabras.** Propuesta para confirmar con el usuario:

> En los adaptadores de datos de producción, no convertir fallos de red, autenticación, configuración o parseo en éxito aparente mediante datos vacíos, mocks, valores inventados o rutas legacy. Propagar un error con contexto al límite acordado. Las degradaciones previstas requieren contrato explícito y pruebas.

- Prohibido bajo ese alcance: `fetchOrders().catch(() => [])`; capturar un error de credenciales y servir fixtures; cambiar al backend antiguo si el nuevo responde mal; usar `process.env.API_URL || 'http://localhost:3000'` en producción si la configuración es obligatoria.
- No decidir automáticamente: `pageSize ?? 20` puede ser un default contractual de un parámetro opcional; `catch` para limpiar recursos y relanzar no es degradación; un límite UI que muestra un error sin inventar datos puede ser la salida correcta. Una caché ante caída del upstream sí es fallback, pero podría ser una excepción deliberadamente aprobada: no presuponerla permitida.
- Un caso legacy contrario se registra como deuda o excepción identificada, no como licencia para copiarlo. Si el cambio solicitado depende de una excepción no definida, formular la pregunta sobre ese caso antes de elegir una ruta.
- Revisión del diff y pruebas con errores inyectados verifican ejemplos concretos. Una regla AST focalizada puede detectar formas conocidas de ocultamiento; prohibir globalmente `catch`, `||` o `??` mezcla construcciones legítimas con la conducta rechazada.

### Gaps

- No hay una política estándar de TTL, tamaño óptimo o esquema de procedencia validada por las fuentes para este caso; todo el diseño anterior debe evaluarse localmente.
- No se ha inspeccionado el harness real del usuario: no se conoce si el fallo repetido se debe a omisión al delegar, carga incompleta, contradicciones, ambigüedad de «fallback» o incumplimiento aun con contexto correcto.
- No se puede afirmar que las reglas naturales sean enforcement. Tampoco que un check específico pruebe la ausencia de todo fallback semántico.

## 3. ¿Qué debe descubrir y verificar un Bootstrap en JavaScript y monorepos, además de E2E?

### Takeaway

La unidad útil de descubrimiento es el **grafo de paquetes y tareas con comandos reales, directorios y prerrequisitos**, no una lista genérica de herramientas. La verificación debe cubrir el contrato cambiado y los consumidores afectados; pasar E2E no certifica imports permitidos, propagación de errores ni disciplina del workspace.

### Cited Findings

- **Ejemplo pnpm, solo si el proyecto lo usa.** `pnpm -r run/test/exec` excluye por defecto el proyecto raíz; incluirlo requiere la configuración correspondiente. La ejecución recursiva sigue por defecto orden topológico, mientras `--parallel` no espera dependencias. Por tanto, «ejecuté tests recursivos» no implica «verifiqué también la raíz» y paralelizar sin conocer dependencias puede cambiar el procedimiento. — [pnpm, recursive](https://pnpm.io/cli/recursive).
- **Ejemplo Turborepo, solo si está presente.** Las tareas corresponden a scripts de los `package.json`; `dependsOn: ["^build"]` espera los builds de dependencias, y `dependsOn: ["build"]` expresa la dependencia en el mismo paquete. Los outputs deben declararse para restaurar archivos de caché; inputs personalizados pueden eliminar comportamientos predeterminados. La documentación muestra cómo omitir relaciones con dependencias puede producir hits de caché que no reflejan cambios relevantes. — [Turborepo, configuración de tareas](https://turborepo.com/docs/crafting-your-repository/configuring-tasks).
- **Arquitectura verificable también en JS.** Nx ofrece reglas de límites para JavaScript/TypeScript basadas en tags y restricciones; su ejemplo ESLint incluye `*.js`/`*.jsx`, además de TS. El control sobre todo el grafo con Conformance es otra capacidad y requiere plan Enterprise. Esto muestra una posibilidad concreta si ya se usa Nx; no justifica adoptarlo para todos los repositorios ni afirmar cobertura universal del grafo con cualquier linter. — [Nx, module boundaries](https://nx.dev/docs/features/enforce-module-boundaries).
- **Separar estructura de comportamiento.** El caso OpenAI combina tests estructurales y linters personalizados para direcciones de dependencias y otras invariantes, en lugar de confiar solo en pruebas de interfaz. Es evidencia de implementación, no una medida causal del ahorro. — [OpenAI, enforcing architecture](https://openai.com/index/harness-engineering/).

### Inferences

**Inventario mínimo propuesto, con lectura selectiva:**

1. Runtime y versiones: archivos de versión/engines y entorno de CI; módulos ESM/CommonJS, entrypoints/exports y fuentes generadas. No deducir TypeScript por hábito ni añadir una compilación inexistente.
2. Gestor real: campo `packageManager` si existe, lockfile(s), comandos de CI y documentación mantenida. Si hay varios lockfiles y desacuerdo, preguntar o registrar discrepancia; no asumir npm/pnpm/yarn/bun por familiaridad.
3. Workspaces y paquetes: manifiestos, nombres/rutas, dependencias internas y scripts raíz/paquete. Nx, Turbo u otro orquestador se inspeccionan únicamente cuando el repo los tiene; sin ellos puede bastar el grafo declarado y scripts existentes.
4. Grafo de tareas: qué necesita codegen, build previo de dependencias, migraciones, fixtures y servicios. Registrar `cwd`, argumentos, variables requeridas **por nombre, sin secretos**, outputs esperados y orden parcial, no imponer una secuencia única a todas las tareas.
5. Comprobaciones existentes y su alcance: lint/formato, unitarias, integración, contratos, límites de imports y E2E; distinguir requisitos CI de utilidades opcionales. Script con nombre `test` no prueba qué ejecuta: leer su definición y configuración.

**Matriz de aceptación por cambio, propuesta:**

| Cambio | Verificación pertinente, según herramientas existentes |
|---|---|
| Lógica JS localizada | Lint sobre archivos/capas cubiertos; test unitario que discrimine el contrato; reproducción antes/después si es bug. |
| Adaptador/red/almacenamiento | Integración o test contractual; inyectar timeout, credenciales inválidas y datos malformados según el fallo; comprobar que no se informa éxito falso. |
| API pública o paquete compartido | Tests del paquete y consumidores relevantes; resolución real de exports/imports ESM/CommonJS y build si se distribuyen artefactos. |
| Dependencias/imports entre capas | Lint de límites o comprobación estructural existente, incluyendo dependencias declaradas cuando la herramienta las cubra. |
| Cambio de manifest, lockfile o generador | Consistencia de instalación con la modalidad de lockfile que usa CI; tareas requeridas y regeneración verificable. No modificar dependencias para “hacer pasar” una comprobación sin explicar el cambio. |
| Flujo visible de usuario | Integración y E2E del recorrido relevante, además de controles de capas afectadas. |

No ejecutar toda la matriz indiscriminadamente. Elegir por impacto, requisitos explícitos y coste, ampliando al fallar o afectar contratos compartidos. En JS puro, la falta de `tsc` no elimina lint, pruebas contractuales o límites arquitectónicos; `checkJs`/JSDoc solo forman parte del contrato si el proyecto los utiliza o acuerda incorporarlos.

**Selección de afectados:** partir del paquete modificado, añadir consumidores alcanzados por el contrato cambiado y tareas previas requeridas. El grafo declarado es evidencia útil, no verdad completa: configuración compartida, imports dinámicos, codegen y dependencias no declaradas pueden exigir ampliar. Si se toca una configuración transversal o no es fiable el grafo, justificar una comprobación más amplia.

**Qué registrar en la tarjeta y en el resultado:** comando exacto, directorio, conjunto de paquetes/tests seleccionado, prerrequisitos, revisión del código, resultado y si hubo ejecución o restauración desde caché. Un resultado cacheado es evidencia condicionada a inputs/outputs correctamente modelados; no debe describirse como ejecución nueva. Un comando ausente, un servicio no disponible o una selección de cero tests no cuentan como éxito de la tarea.

**Límites deterministas:** un linter prueba únicamente las formas que reconoce; un grafo comprueba aristas conocidas; un test observa casos y aserciones concretos. Ninguno prueba por sí solo que una degradación es legítima, que se conserva toda intención del usuario o que no hay fallbacks escritos de otra forma. Hace falta revisión semántica del diff y contraste con normas explícitas, sin presentar esa revisión como prueba formal.

**Evaluación local incremental propuesta, sin repetir el informe previo:** contrastar exploración por tarea frente a mapa Bootstrap + invalidación selectiva con tareas representativas del usuario. Añadir como métricas: incumplimientos de normas explícitas, comandos incorrectos/orden incorrecto, lecturas repetidas, preguntas realmente decisivas y fallos no detectados por E2E. Amortizar construcción y mantenimiento del mapa por tareas aceptadas; medir todo el árbol de delegación. Una guía que ahorra exploración pero deja pasar «catch → []» no cumple aceptación aunque los E2E estén verdes.

### Gaps

- Las fuentes de tooling describen mecanismos, no comparan causalmente E2E frente a una combinación de checks en el harness del usuario.
- No se dispone de un repositorio JS/monorepo concreto para fijar comandos ejecutables, consumidores o servicios. Los comandos y configuraciones de proveedores anteriores son ejemplos condicionados, no una receta para sus proyectos.
- No se ha demostrado cuánto de «sin fallbacks» puede automatizarse con precisión suficiente: depende de concretar el contrato, los puntos de entrada y las excepciones.
