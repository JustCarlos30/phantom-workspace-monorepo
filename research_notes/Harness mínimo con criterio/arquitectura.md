# Arquitectura de un harness mínimo con criterio

Investigación en español. Fecha de consulta: **4 de noviembre de 2026**. «Gentle shell» se entiende aquí como concepto de harness mínimo, no como producto. No se recibieron archivos, configuraciones ni trazas de Nahual. Las recomendaciones son inferencias de diseño, no resultados experimentales sobre Nahual.

## 1. ¿Qué componentes son necesarios y cuáles son opcionales?

### Takeaway

El mínimo funcional es un modelo con un bucle de acciones y observaciones sobre un entorno de trabajo. Para que además sea útil, verificable y diagnosticable, conviene añadir límites, contexto selectivo, registro de ejecución y comprobaciones externas; MCP, skills, memoria semántica y multiagente son extensiones condicionadas a una necesidad medida.

### Cited Findings

- Mini-SWE-agent separa agente, modelo y entorno. Su clase principal consulta al modelo, ejecuta acciones, incorpora observaciones y repite; incluye límites de llamadas, coste, tiempo y errores consecutivos de formato, además de serialización de trayectoria. No es solamente un `while` sin controles. — [Código de DefaultAgent](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/agents/default.py).
- El proyecto describe una interfaz basada exclusivamente en shell y una historia lineal. Esto permite leer, buscar, modificar archivos y ejecutar pruebas mediante programas del entorno sin requerir una herramienta especializada por operación. — [README oficial](https://github.com/SWE-agent/mini-swe-agent).
- Su entorno local recibe un directorio de trabajo, devuelve salida y código de retorno, aplica timeout y contempla la terminación del grupo de procesos. El código consultado utiliza `subprocess.Popen` y `communicate`, aunque el README resume la arquitectura como acciones mediante `subprocess.run`: conviene distinguir el principio de comandos independientes del detalle vigente de implementación. — [Entorno local](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/environments/local.py); [README](https://github.com/SWE-agent/mini-swe-agent).
- Pi implementa un conjunto de herramientas de coding con **read, bash, edit y write**; también dispone de grep, find, ls y PowerShell como herramientas adicionales. Es una alternativa mínima con interfaces dedicadas para filesystem, no una demostración de que solo shell sea la única arquitectura mínima. — [Definición de herramientas](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/src/core/tools/index.ts).
- Anthropic describe agentes como modelos que usan herramientas en un bucle con feedback del entorno, recomienda condiciones de parada y señala que el código ofrece feedback mediante tests, aunque estos no sustituyen la evaluación de requisitos más amplios. — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents).
- El Agent SDK documenta que contexto incluye prompt, herramientas, historial, argumentos y resultados. Las salidas grandes consumen contexto; la compactación resume y puede perder instrucciones antiguas. Documenta además caché de prefijos y carga diferida de herramientas MCP, por lo que no debe asumirse que todos los esquemas siempre se precargan o se cobran a tarifa completa. — [Agent loop y contexto](https://code.claude.com/docs/en/agent-sdk/agent-loop.md).
- Pi conserva sesiones, permite reanudación y ramificación, y compacta el contexto sin borrar las entradas originales de la sesión. La rama activa, no el árbol completo, alimenta al modelo. — [Sessions and Context](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sessions.md).

### Inferences

**Arquitectura propuesta, no estándar universal ni benchmark propio:**

```text
objetivo + criterios de aceptación + mapa breve del proyecto
                         ↓
                construir contexto activo
                         ↓
modelo → acción validada → ejecutor → observación → modelo
              ↓                ↓                        ↓
       límites y política   workspace              fin / bloqueo
              └───────── registro de eventos ───────────┘
                                      ↓
                          verificación + diff + informe
```

| Componente | Clasificación | Implementación mínima razonable |
|---|---|---|
| Adaptador del modelo | Necesario para operar | Petición/respuesta, mensajes, acciones, uso reportado y errores del proveedor. |
| Bucle y terminación | Necesario para actuar en varios pasos | Ejecutar acciones y devolver observaciones; reconocer fin, bloqueo y cancelación. Distinguir fin del bucle de éxito de la tarea. |
| Ejecución y filesystem | Capacidades necesarias para coding local | Shell con cwd explícito y acceso al repo. Read/edit/write separados son una elección de interfaz, no un requisito lógico. |
| Entorno de trabajo | Necesario | Repo, dependencias y comandos reproducibles. Elegir aislamiento según el entorno de ejecución; una shell local no es por sí misma un sandbox. |
| Contrato de herramientas | Necesario | Argumentos claros, códigos de retorno, errores observables y asociación entre llamada y resultado. Evitar estado implícito de cwd. |
| Límites | Mínimo operativo recomendado | Timeout por comando, presupuesto de llamadas/tiempo/coste, límite de reintentos y parada manual. Dejar margen: el coste de una respuesta en curso puede exceder el umbral. |
| Contexto | Necesario; sofisticación opcional | Objetivo, instrucciones cortas, historial relevante y lecturas bajo demanda. Acotar outputs y guardar su versión completa fuera del contexto. Compactar solo cuando lo justifique la duración. |
| Persistencia de ejecución | No imprescindible para una ejecución efímera; esencial para comparar y depurar | Registro durable de llamadas, resultados, configuración, versiones y costes. JSONL es una opción de diseño, no un formato obligatorio. |
| Continuidad entre sesiones | Opcional según duración | Identificador de sesión, checkpoint de progreso y restauración del contexto. Verificar el workspace real al reanudar. |
| Memoria de proyecto | Útil y barata | Instrucciones versionadas, decisiones y comandos de comprobación. Base vectorial o memoria automática no son necesarias para empezar. |
| Verificación | Necesaria para sostener una afirmación de éxito | Tests pertinentes, compilación/lint cuando apliquen, inspección del diff y criterios de aceptación. Puede usar la misma shell; no exige otro agente. |
| MCP, navegador, skills, subagentes | Opcionales | Incorporar solo para una capacidad o mejora comprobable. |

**Tres persistencias distintas:** archivos del producto; trayectoria de ejecución; conocimiento durable del proyecto. Ninguna implica automáticamente las otras. Guardar mensajes tampoco equivale a restaurar procesos, dependencias o el estado de archivos.

**Dos puntos de partida defendibles:**

1. Baseline de investigación: shell, bucle lineal, límites y trayectoria, al estilo mini-SWE-agent.
2. Uso interactivo: shell + lectura + edición/escritura, sesiones y salidas acotadas, siguiendo el patrón de Pi.

La elección debe minimizar el coste de obtener un resultado correcto, no el número de funciones del runtime. Una herramienta de edición puede añadir código al harness y reducir errores o vueltas del modelo; bash-only puede ahorrar interfaces y exigir más razonamiento o manipulación textual.

### Gaps

- No hay en las fuentes consultadas una ablación universal que determine el conjunto óptimo de herramientas para todos los modelos y tareas.
- No se midió el coste de desarrollar y mantener un harness propio frente a integrar uno existente.
- Sin trazas de Nahual no se puede establecer si el sobrecoste percibido provino del modelo, contexto, caché, herramientas, reintentos o criterios de finalización.

## 2. ¿Qué demuestran mini-SWE-agent, Pi, Anthropic y OpenAI, y qué no?

### Takeaway

Mini-SWE-agent respalda la viabilidad de un scaffold pequeño en reparación de issues; Pi aporta una implementación inspeccionable y extensible. Anthropic ofrece experiencia de proveedor y documentación de producto; OpenAI, un estudio de caso interno. Ninguna fuente prueba que rehacer un harness reduzca por sí solo el coste de una tarea concreta.

### Cited Findings

#### Mini-SWE-agent: benchmark y código abierto

- El sitio oficial de SWE-bench identifica **500 instancias** en Verified, un subconjunto filtrado por humanos, y describe Bash Only como modelos evaluados en el mismo entorno mini-SWE-agent. La métrica publicada es porcentaje de instancias resueltas. — [Leaderboard oficial](https://www.swebench.com/).
- En sus noticias, el sitio fecha en **julio de 2025** el anuncio de mini-SWE-agent con **65%** en Verified. No proporciona ahí día exacto ni toda la configuración de esa ejecución. — [Noticias del leaderboard](https://www.swebench.com/).
- El README consultado afirma **más del 74%** en Verified y unas **100 líneas para la clase del agente**, aclarando que hay código adicional para entorno, modelo y script de ejecución. Son afirmaciones del proyecto; las 100 líneas no son el tamaño de todo el sistema instalado. — [README](https://github.com/SWE-agent/mini-swe-agent).
- La implementación actual incluye configuración, contabilidad, control de errores y guardado de trayectoria; el código del núcleo y el entorno son inspeccionables. — [DefaultAgent](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/agents/default.py); [LocalEnvironment](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/environments/local.py).

**Límite de interpretación:** la evidencia apoya que un modelo capaz puede resolver una proporción sustancial de tareas de reparación con interfaz simple. No aísla causalmente el efecto de quitar herramientas frente a cambiar modelo, presupuesto o configuración. Tampoco demuestra menor coste, superioridad general frente a Claude Code/Codex, desarrollo completo de productos o mantenimiento plurianual. No se usa el >74% como resultado reproducido aquí: no se verificó una fila concreta con modelo, commit, presupuesto, fecha y trayectoria asociados.

#### Pi: arquitectura concreta, no prueba comparativa de ahorro

- La URL histórica `badlogic/pi-mono` redirigió al repositorio **earendil-works/pi**. Su README lo presenta como harness mínimo extensible, con extensiones, skills, plantillas, modos interactivo/JSON/RPC y SDK. Explica que omite funcionalidades como subagentes y plan mode del núcleo y permite agregarlas. — [URL histórica consultada](https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent); [repositorio de destino](https://github.com/earendil-works/pi/tree/main/packages/coding-agent).
- El código confirma cuatro herramientas en `createCodingTools`: read, bash, edit, write. La documentación confirma persistencia, reanudación, árbol de sesiones y compactación. — [Herramientas](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/src/core/tools/index.ts); [sesiones](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sessions.md).
- Las skills publican nombre, descripción y ruta al arrancar; sus instrucciones completas se leen cuando la tarea lo requiere. La documentación advierte que el modelo puede no cargar una skill pertinente y ofrece invocación explícita. — [Skills de Pi](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/skills.md).

**Límite de interpretación:** su código demuestra cómo construir un núcleo pequeño con extensibilidad y continuidad. La existencia de esas funciones no mide cuánto ahorran ni su efecto causal en calidad. No se localizó en las páginas consultadas una comparación controlada Pi versus Nahual u otros harnesses. No se infiere ausencia general de MCP a partir de la ausencia de una función en el README.

#### Anthropic: recomendaciones de ingeniería y runtime reutilizable

- **Building effective agents**, publicado el **19 de diciembre de 2024**, recomienda empezar con la solución más simple y añadir complejidad cuando mejore resultados de forma demostrable. Distingue workflows de rutas predefinidas y agentes con decisiones dinámicas; advierte del intercambio entre rendimiento, latencia y coste. — [Artículo oficial](https://www.anthropic.com/engineering/building-effective-agents).
- El artículo recomienda comprender las abstracciones de los frameworks y probar las interfaces de herramientas. Relata que exigir rutas absolutas resolvió errores de navegación en una implementación propia. Es experiencia reportada por el proveedor, no una ablación completa con resultados estadísticos publicados en ese texto. — [Apéndice sobre herramientas](https://www.anthropic.com/engineering/building-effective-agents).
- La página consultada conserva la fecha original, pero contiene una nota de actualización y enlaces a tooling más reciente. Por tanto, no debe atribuirse todo su contenido visible actual, incluidos nombres de SDK, a diciembre de 2024. — [Artículo vivo](https://www.anthropic.com/engineering/building-effective-agents).
- El **Agent SDK** permite integrar el bucle, herramientas y gestión de contexto de Claude Code en Python/TypeScript. La documentación distingue este SDK del Client SDK para llamadas directas y de Managed Agents alojados por Anthropic. El runtime utiliza el binario de Claude Code; no es solamente un wrapper de la API de mensajes. — [Overview](https://platform.claude.com/docs/en/agent-sdk/overview); [arquitectura del bucle](https://code.claude.com/docs/en/agent-sdk/agent-loop.md).
- El SDK documenta sesiones, permisos, hooks, subagentes, MCP y skills. Describe límites de turnos y presupuesto; la comprobación de gasto llega tras respuestas y puede sobrepasar el umbral por trabajo ya en curso. El subtipo `success` significa terminación normal del agente, no una validación independiente de corrección. — [Bucle, límites y resultados](https://code.claude.com/docs/en/agent-sdk/agent-loop.md).

**Límite de interpretación:** la documentación acredita capacidades y contratos del producto, no que sea la opción más barata. El artículo de patrones sintetiza experiencia del proveedor y clientes; no compara causalmente todos los diseños descritos. Usar el SDK puede ahorrar trabajo de infraestructura, pero ese ahorro de ingeniería es distinto del gasto de inferencia.

#### OpenAI: harness como entorno de ingeniería

- **Harness engineering: leveraging Codex in an agent-first world**, de Ryan Lopopolo, fue publicado el **11 de febrero de 2026**. Describe unos cinco meses de desarrollo de una beta interna, aproximadamente un millón de líneas y unas 1.500 PR fusionadas. Sus autores estiman haber tardado una décima parte del tiempo manual; es una estimación propia, sin experimento controlado publicado en ese artículo. — [Caso oficial](https://openai.com/index/harness-engineering/).
- El equipo sustituyó un gran manual por un `AGENTS.md` de unas 100 líneas que funciona como índice hacia documentación versionada. Introdujo linters y comprobaciones estructurales para hacer cumplir invariantes. — [Conocimiento del repositorio y arquitectura](https://openai.com/index/harness-engineering/).
- También integró navegación/inspección de UI mediante Chrome DevTools, skills, worktrees y logs/métricas/trazas accesibles al agente. El propio artículo advierte que el flujo autónomo depende de esa estructura y tooling y no debe suponerse generalizable sin inversión semejante. — [Legibilidad y autonomía](https://openai.com/index/harness-engineering/).
- Los autores reconocen incertidumbre sobre coherencia arquitectónica a lo largo de años y describen procesos de limpieza para contener deriva. — [Límites reconocidos](https://openai.com/index/harness-engineering/).

**Límite de interpretación:** no es un benchmark de un runtime mínimo, ni demuestra que cada proyecto necesite esa infraestructura. Su concepto de harness incluye la preparación del repositorio y los feedback loops, además del bucle modelo-herramientas. PRs y líneas de código son medidas de actividad, no equivalentes a calidad ni a ahorro neto. No hay contradicción necesaria entre runtime pequeño y entorno de verificación rico.

#### Fechas y trazabilidad de fuentes

- Fecha de consulta de todas las URLs: **2026-11-04**.
- Fecha de publicación verificada: Anthropic **2024-12-19**; OpenAI **2026-02-11**. El anuncio histórico de mini solo da **2025-07**.
- README, documentación del SDK y archivos de `main` son fuentes vivas. No se verificó su fecha de primera publicación ni se fijó un SHA; no se les asigna una fecha inventada y sus enlaces no constituyen snapshots inmutables.
- Las URLs `raw.githubusercontent.com` enlazan directamente al código/documentación de los repositorios oficiales indicados. La redirección de Pi se explicita para evitar presentar la ruta histórica como si siguiera siendo el destino actual.

### Inferences

- Orden de fuerza para esta decisión: código inspeccionable acredita implementación; benchmark con configuración acredita desempeño en una distribución concreta; estudio de caso acredita experiencia contextual; consejo del proveedor orienta hipótesis. Ninguna categoría, aislada, prueba ahorro causal para el caso del usuario.
- El resultado de mini justifica exigir un baseline sencillo antes de comprar complejidad. El caso de OpenAI justifica añadir observabilidad o verificación cuando faltan señales para resolver una tarea; no justifica incorporarlas todas desde el inicio.
- «Mínimo» debe describir el núcleo estable y el coste total de operación, no prometer una cifra de líneas ni convertir bash-only en dogma.

### Gaps

- No se reprodujeron benchmarks ni se descargaron trayectorias completas. La extracción del leaderboard mostró metodología y noticias, pero no una tabla detallada que permitiera auditar el >74% del README.
- No se verificaron ni se adoptaron como conclusiones las promociones del README sobre DeepSWE o superioridad frente a otros productos.
- No hay comparación controlada común a mini, Pi, Agent SDK, Codex y Nahual, ni datos suficientes de mantenimiento de largo plazo.

## 3. ¿Cuándo se justifican herramientas extra, MCP o skills, y cómo evaluar Nahual?

### Takeaway

Una extensión se justifica si resuelve una carencia identificada y mejora una métrica relevante bajo comparación equivalente. El sobrecoste observado con Nahual es una señal para instrumentar y comparar; no permite concluir qué componente falló ni que un harness propio sea intrínsecamente peor.

### Cited Findings

- Anthropic propone añadir complejidad solo cuando mejore resultados medidos y describe el coste/latencia adicional de autonomía y workflows multietapa. — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents).
- La documentación del SDK presenta MCP como conexión a herramientas/datos externos y documenta búsqueda de herramientas para diferir esquemas; con carga anticipada, muchos esquemas pueden ocupar una parte significativa del contexto. — [Overview](https://platform.claude.com/docs/en/agent-sdk/overview); [eficiencia de contexto](https://code.claude.com/docs/en/agent-sdk/agent-loop.md).
- Pi define una skill como instrucciones y recursos especializados para un trabajo que requiere más contexto que una plantilla, pero no necesariamente un nuevo punto de integración ejecutable. Carga las instrucciones bajo demanda. — [Skills](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/skills.md).
- El caso de OpenAI conecta herramientas de UI y observabilidad con un cuello de botella concreto de QA, y convierte reglas repetidas en checks mecánicos. — [Harness engineering](https://openai.com/index/harness-engineering/).
- Tanto mini como el SDK registran uso/coste y estados de salida; el SDK distingue uso del bucle principal de contabilidad del árbol completo de subagentes. Esa distinción importa para no comparar totales incompletos. — [Serialización de mini](https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/src/minisweagent/agents/default.py); [resultados y costes del SDK](https://code.claude.com/docs/en/agent-sdk/agent-loop.md).

### Inferences

#### Regla para incorporar una extensión

| Extensión | Justificación concreta | Qué medir |
|---|---|---|
| Read/search/edit dedicados | Errores frecuentes de quoting, edición o salidas excesivas con shell | Fallos de edición, tokens, vueltas y tareas correctas. |
| Script/CLI determinista | Operación repetible que no requiere juicio del modelo | Tiempo, fallos y llamadas ahorradas. Puede ser la extensión más sencilla. |
| Skill | Procedimiento especializado recurrente, referencias o comandos que no conviene mantener siempre en el prompt | Activación pertinente, omisiones, tokens cargados y calidad. |
| MCP | Acceso a servicio/datos, integración reutilizable o estado de navegador que hace falta para la tarea | Éxito de la operación, latencia, coste de contexto y mantenimiento frente a CLI/API directa. |
| Navegador o inspección visual | Criterio de aceptación que tests de código no cubren, como interacción real de UI | Bugs reproducidos, cobertura del recorrido y evidencia de resolución. |
| Compactación/checkpoints | Trabajo que supera contexto o necesita reanudación | Recuperación de objetivo/estado, relecturas, errores tras resumen y coste. |
| Subagentes | Trabajo separable, contexto especializado o paralelismo que compense coordinación | Tiempo de pared y coste agregado, además de calidad y conflictos. |
| Hooks/checks | Regla repetitiva comprobable automáticamente | Defectos detectados y falsos bloqueos; preferir comprobación determinista cuando sea posible. |

MCP es una interfaz de integración; una skill empaqueta conocimiento procedural. No son sustitutos exactos: una skill puede explicar cómo usar un CLI o MCP, y una herramienta MCP puede funcionar sin skill. Tampoco MCP mejora por sí mismo razonamiento o coste. La carga diferida reduce contexto inicial, pero no elimina ejecución, selección o mantenimiento.

#### Protocolo de comparación propuesto para Nahual

1. **Definir qué significa «costó más».** Separar dólares facturados, tokens, latencia, esfuerzo humano y mantenimiento. Registrar también si el resultado cumplió los mismos criterios.
2. **Congelar condiciones.** Misma tarea y commit inicial, modelo/versionado, proveedor, esfuerzo de razonamiento, presupuestos, dependencias, acceso a red y criterios de aceptación. Registrar instrucciones efectivas, herramientas y carga de skills de ambos harnesses.
3. **Capturar trazas equivalentes.** Por llamada: tokens de entrada/salida y de caché según reporte del proveedor, coste, latencia, herramientas, errores, reintentos, compactaciones y estado final. Conservar outputs íntegros aunque se entreguen resumidos al modelo. Incluir todo el gasto de subagentes.
4. **Comprobar fuera de la declaración del agente.** Evaluar diff, tests relevantes y requisitos. Una respuesta final convincente o un estado de runtime `success` no es el evaluador de corrección.
5. **Usar varias tareas y repeticiones.** Incluir búsquedas/ediciones sencillas, reparación de bugs y tareas más largas representativas. Una sola ejecución puede orientar una investigación, pero no establecer superioridad general. Para atribución causal, alternar orden y controlar efectos de caché cuando sea viable.
6. **Hacer ablaciones de una variable.** Baseline sin extensiones; luego comparar cambios de prompt, interfaz filesystem, control de output, skill o MCP por separado. Si dos harnesses usan prompts/configuraciones distintos, el resultado inicial mide el sistema completo, no solo el bucle.
7. **Decidir por resultado útil.** Reportar tasa de éxito, coste total del lote dividido por tareas correctas, mediana/p95 de latencia e intervención humana. Mostrar número de tareas e incertidumbre; no optimizar tokens a costa de fallar más. Añadir por separado coste de desarrollar/operar el harness.

**Hipótesis a contrastar, no diagnóstico de Nahual:** prompts más largos; caché menos aprovechada; mayor esfuerzo de razonamiento; demasiadas lecturas o salidas; errores/reintentos; activación innecesaria de procedimientos; diferencias de modelo/proveedor; verificaciones más exigentes; pérdida de estado. Las trazas deben confirmar o descartar cada explicación.

**Criterio final de diseño:** mantener el núcleo estable y pequeño; aprovechar shell, filesystem y checks del proyecto; cargar conocimiento según necesidad; añadir capacidades cuando una carencia observada lo requiera. Un harness propio compensa si aporta control o capacidad necesaria con coste total aceptable, no simplemente por ser propio.

### Gaps

- No se conocen configuración efectiva, facturación, outputs, versión del modelo ni resultados verificables de Nahual frente al «harness normal».
- No puede estimarse el ahorro esperado de quitar MCP/skills ni afirmarse que existieran en la ejecución de Nahual.
- Esta investigación propone arquitectura y evaluación; no realizó cambios de implementación ni experimentos locales.
