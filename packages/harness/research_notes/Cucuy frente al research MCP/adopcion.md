# Cucuy frente al research MCP: adopción, hooks y adaptadores

## 1. ¿Qué falló de forma demostrable y qué sigue siendo hipótesis?

### Takeaway

**Hay desajustes demostrados entre descubrimiento MCP, instrucciones, documentación e instalación; no hay evidencia suficiente para atribuirles la preferencia general de los agentes por leer directamente.** Además, ausencia de llamadas MCP no equivale a ausencia de uso del índice o memoria: los hooks invocan el CLI. La adopción del transporte y el valor del contexto deben medirse por separado. [Contrato](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools.go#L86); [hooks índice](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L187); [hooks memoria](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L214).

**Alcance y corte:** auditoría del árbol local el 04-11-2026, exclusivamente adopción MCP, hooks, adaptadores, documentación, tests y evidencia local de uso. HEAD observado: `6e4c23d0cf82ea0bf10f6099c1000a397a943391`; había cambios previos en hooks/adaptadores/tests y servidor. Las referencias describen el árbol leído, no un release ni necesariamente lo ejecutado por una sesión histórica. No se instalaron componentes, ejecutaron installers ni abrieron historiales personales; las pruebas nuevas usan fixtures temporales. Se siguió la lectura inicial requerida de [researcher.md](file:///home/carlosj/.claude/skills/synced/8981ff1b-b04a-455b-98de-b8ea8e18e50f_a5da4487-9864-44a8-8acc-6967424a96c3/deep-research/references/researcher.md). El contexto comparativo es el [informe previo](file:///home/carlosj/harness-engineer/reports/MCP%20de%20memoria%20e%20indexaci%C3%B3n.md), especialmente §§1, 3 y 5, y sus notas de [arquitectura](file:///home/carlosj/harness-engineer/research_notes/MCP%20de%20memoria%20e%20indexaci%C3%B3n/arquitectura.md) y [evidencia](file:///home/carlosj/harness-engineer/research_notes/MCP%20de%20memoria%20e%20indexaci%C3%B3n/evidencia.md).

### Cited Findings

#### A. Descubrimiento y configuración: defectos comprobados, impacto histórico sin atribuir

| Hallazgo | Evidencia y alcance | Consecuencia que sí se puede sostener |
|---|---|---|
| La superficie visible cambió a verbos | `Register` publica `search`, `outline`, `refs`, `count`; con Memory suma `memory_add/get/search/update`. Los nombres antiguos se registran ocultos. El middleware los quita de `tools/list`, conservando los handlers para llamadas por nombre. [Registro](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools.go#L86), [filtro SDK](file:///home/carlosj/Projects/cucuy/mcp/internal/mcp/protocol.go#L151). | Compatibilidad de **invocación** de aliases no garantiza compatibilidad de **descubrimiento**, ToolSearch o filtros del cliente. |
| La guía Codex filtra nombres que ya no anuncia el servidor | El ejemplo `enabled_tools` contiene diez nombres antiguos; sólo `memory_search` y `memory_get` coinciden con la lista visible en stable. No incluye los cuatro verbos de código ni las escrituras de memoria. La guía afirma que ese filtro es obligatorio. [Guía](file:///home/carlosj/Projects/cucuy/mcp/README.md#L109), [test del contrato](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L400). | Si el cliente filtra lo descubierto por esa allowlist, quedan **cero tools de código y dos de memoria**. La discordancia de nombres es probada; no se ejecutó ese cliente con esa configuración ni se verificó la afirmación universal «obligatorio». |
| Installer y guía divergen en flags | Codex genera `args = []`; OpenCode genera `command: [mcpBin]`. El main parte de `featuresArg = ""`; vacío es legacy y Memory=false. `Run` registra las features recibidas. La guía manual sí usa `--features=stable`. [Installer Codex](file:///home/carlosj/Projects/cucuy/bin/install.mjs#L233), [OpenCode](file:///home/carlosj/Projects/cucuy/bin/install.mjs#L128), [main](file:///home/carlosj/Projects/cucuy/mcp/cmd/cucuy/main.go#L21), [features](file:///home/carlosj/Projects/cucuy/mcp/internal/server/features.go#L39), [Run](file:///home/carlosj/Projects/cucuy/mcp/internal/server/run.go#L49). | Con el ejecutable sin flags adicionales del wrapper, el arranque generado anuncia **cuatro tools**, no ocho, y ninguna de memoria. No se inspeccionó el wrapper instalado: podría añadir flags. |
| La instalación Claude no registra por sí sola el MCP | La rama principal enlaza skills/agentes y registra hooks/settings; el alta MCP aparece como comando manual en la guía. [Installer](file:///home/carlosj/Projects/cucuy/bin/install.mjs#L31), [alta manual](file:///home/carlosj/Projects/cucuy/mcp/README.md#L101). | Instalar hooks no demuestra que el servidor esté conectado. Un hook puede usar CLI aunque el alta MCP falte. |
| Las instrucciones del servidor siguen nombrando aliases ocultos | Recomiendan `architecture_overview/list_directory/query_codebase/get_file_summary`, `memory_context` e `impact/find_callers/find_references`. [Instructions](file:///home/carlosj/Projects/cucuy/mcp/internal/server/server.go#L80). | La orientación inicial y los nombres descubribles no forman un contrato coherente. No demuestra que el modelo haya visto o seguido esas instrucciones. |
| El cartographer también pide descubrir aliases ocultos | Ordena cargarlos con ToolSearch y prohíbe Grep/Glob; la guía Claude conserva además el prefijo `mcp__titi__*` pese al alta con nombre cucuy. [Agente](file:///home/carlosj/Projects/cucuy/agents/cartographer.md#L16), [guía](file:///home/carlosj/Projects/cucuy/mcp/README.md#L101). | Hay un camino documentado que pide descubrir herramientas no anunciadas. Su handler existente no asegura que ToolSearch pueda encontrarlas. |

**`alwaysLoad`: señal válida, promesa excesiva.** Los descriptores nuevos piden `_meta["anthropic/alwaysLoad"]=true`, y un test comprueba que sale por el SDK. Eso prueba emisión del metadato, no que todos los clientes lo honren. La documentación viva de Claude Code sí documenta esta extensión, pero indica que el usuario puede anularla con `alwaysLoad:false` a nivel servidor, y que el metadato de tool no hace esperar al arranque. No se verificó soporte equivalente en Codex/OpenCode ni versiones instaladas. Por eso «las ocho llegan sin ToolSearch» en el README necesita condiciones: features activadas, servidor descubierto/conectado, cliente compatible y sin override de deferral. No es una garantía universal de MCP. [Implementación](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/verbs.go#L15), [assertions](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L404), [README](file:///home/carlosj/Projects/cucuy/README.md#L8), [Claude: per-tool alwaysLoad](https://code.claude.com/docs/en/mcp#per-tool-alwaysload), [override y arranque](https://code.claude.com/docs/en/mcp#exempt-a-server-from-deferral). La fuente web se consultó sólo para este contrato de cliente; es documentación viva, no prueba de la instalación local.

#### B. Hooks: qué enrutan de verdad

1. **El índice sí se usa sin MCP.** PreToolUse puede ejecutar `cucuy-mcp search` y responder en un deny con hasta ocho hits; una lectura grande puede recibir `outline` por CLI. SessionStart/UserPromptSubmit deciden reindexar, y los cambios disparan reconciliación. `refs .` consulta estado/frescura, no es una búsqueda útil del agente por sí misma. No debe contarse igual mantenimiento y recuperación entregada al modelo. [Decisiones](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L187), [estado y CLI](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L246).
2. **El freno grep no obliga a una llamada MCP.** Con índice fresco y hits, el hook ya devuelve resultados por CLI y niega una vez; repetir la misma consulta normalizada pasa. Sin hits, stale o fallo de consulta, deja pasar con una línea. Fuera del repo, sobre formatos no-code, `.cucuy/` o filtrando salida hay exenciones. Una consulta con sólo signos puede no generar palabras y pasar. Los parsers de shell son heurísticos, no un mediador exhaustivo del filesystem. [Exenciones/parser](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L19), [normalización](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L149), [gate](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L222).
3. **La ventana libre dura diez minutos por marca de sesión.** PostToolUse de tools MCP de código, incluidos aliases, marca uso; `memory_*` no. El código no comprueba éxito/isError antes de marcar, y tampoco marca por reconocer un `Bash cucuy-mcp search`. La marca depende de `session_id`, sin repo/agent en el nombre; un adaptador que comparte la sesión principal con hijos puede compartir ventana. La afectación concurrente real queda pendiente. Los conteos grep siguen negándose aun con ventana abierta. [Constantes](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L8), [PostToolUse](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L199), [persistencia](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L259), [identidad OpenCode](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L150).
4. **La lectura directa es parte del flujo previsto.** El gate permite lecturas acotadas, archivos cortos, tests y volver a pedir un archivo detenido una vez; recibir un outline también recuerda el archivo. El mensaje manda después a `Read offset/limit`. Por tanto, «leyó directo» puede ser cumplimiento, no rechazo del índice. [Lecturas](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L209), [mensaje](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L143), [tests](file:///home/carlosj/Projects/cucuy/test/indice.test.mjs#L121).
5. **La memoria default es mucho más estrecha que el README.** SessionStart trae títulos gotcha/decision; SubagentStart sólo instrucciones de reporte. `UserPromptSubmit` retorna sin recuperar. Por paso, la principal obtiene sólo gotchas anclados exactamente al archivo editado por Write/Edit/MultiEdit, con cuerpo ≤300 caracteres y deduplicación por sesión. Read, Bash, outline y resultados MCP no reciben notas por defecto desde ese canal, aunque existan ramas para procesarlos: `noNotes` inhibe la consulta. `CUCUY_RECUERDA=1` restaura consultas por paso; `CUCUY_RECUERDA_SUB=1` habilita ese canal para hijos. Convenciones aceptadas y reglas `bloquea:` son canales distintos que siguen activos. [Flujo](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L224), [no-op](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L241), [política efectiva](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L292), [filtro gotcha](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L109), [test explícito](file:///home/carlosj/Projects/cucuy/test/memoria.test.mjs#L236). El README sigue prometiendo cuerpos antes de lecturas, comandos y archivos encontrados por MCP: esa descripción no corresponde al default actual. [README](file:///home/carlosj/Projects/cucuy/README.md#L10).
6. **El CLI también entrega memoria sin llamadas MCP.** SessionStart invoca `memory overview`; el canal elegible de edición invoca `memory context`. El aviso tras `fix:` pide crear un gotcha, no demuestra que se haya creado. No se captura una conversación completa por conectar MCP. [Inicio/edición](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L224), [context CLI](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L297), [fix](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L242).

#### C. Fail-open y silencios: disponibilidad conservada, diagnóstico ambiguo

- Si `refs .` no puede devolver estado, el hook índice retorna sin aviso. Una consulta search fallida se traduce a null y se presenta con el mismo mensaje que cero hits/stale; reindex ignora el status del subproceso. Su catch final traga errores. Esto preserva el trabajo, pero no permite distinguir salud, falta de cobertura y mala recuperación observando sólo herramientas directas. [Índice](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L246), [runner](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L288), [salida](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L303).
- El wrapper `run.mjs` sí tiene telemetría de tiempos, efectos y errores no capturados; no es correcto afirmar «todo fallo es invisible». Pero un catch interno o retorno válido sin output no llega como excepción al wrapper. Se registran tiempos incluso sin decisión cuando existe el script; una fila de tiempo no certifica recuperación exitosa. [Telemetría](file:///home/carlosj/Projects/cucuy/hooks/run.mjs#L558), [captura de excepciones](file:///home/carlosj/Projects/cucuy/hooks/run.mjs#L577), [catch memoria](file:///home/carlosj/Projects/cucuy/hooks/memoria.mjs#L307).
- Los hooks relativos ejecutados por `run.mjs` toman snapshot de **HEAD** salvo `CUCUY_HOOKS=tree`. Auditar/probar el árbol sucio no prueba el comportamiento del snapshot ejecutado; además el plugin OpenCode puede cargar código del árbol y lanzar hooks snapshot. Para un piloto se necesitan ambas identidades. No se inspeccionó ni alteró el directorio personal de snapshots. [Selección](file:///home/carlosj/Projects/cucuy/hooks/run.mjs#L488), [dispatch](file:///home/carlosj/Projects/cucuy/hooks/run.mjs#L535).

### Inferences

**Causas mecánicas demostradas:** contrato de descubrimiento/documentación desalineado; instalación generada que no solicita Memory salvo intervención del wrapper; instrucciones y agente cartographer que remiten a aliases ocultos; promesa documental de inyección de memoria más amplia que el default; fallos internos confundibles con falta de resultados. Son mecanismos suficientes para producir rutas sin tools o sin contexto en las condiciones descritas. No son una atribución causal de sesiones históricas sin su configuración y secuencia de eventos.

**Hipótesis aún abiertas:** el modelo prefirió herramientas familiares; ToolSearch no descubrió el alias; el índice tardó o devolvió resultados poco relevantes; el agente usó una llamada superficial para abrir diez minutos; los denies añadieron fricción sin ahorro; la memoria útil era decision/guideline o de directorio y no gotcha del archivo; diferencias de latencia o traducción hicieron preferible Read. Cada hipótesis requiere observar un episodio, no inferir intención desde un conteo. Los mecanismos candidatos están documentados arriba; no se estimó su frecuencia.

### Gaps

- No se inspeccionaron configuraciones, versiones, wrappers, estado de confianza de hooks ni catálogos efectivos de clientes personales. No puede afirmarse cuál de los defectos estaba activo en las sesiones reportadas.
- No se identificó una traza explícita de benchmark para análisis en la búsqueda acotada de nombres de archivos y referencias del README. No se recorrieron `.claude` ni historiales personales para reconstruirla. No se afirma que no existan trazas en otra ubicación.
- No hay denominadores locales verificables de oportunidades de búsqueda, fallos de MCP, reintentos ni continuaciones resueltas para calcular adopción o valor real.

## 2. ¿Qué cubren los adaptadores, las pruebas y los benchmarks existentes?

### Takeaway

**Hay cobertura útil de contrato MCP y traducción de hooks; no equivale a adopción end-to-end en clientes reales.** Las cifras de uso del README son evidencia documental interna, no una comparación causal ni una prueba de ahorro. Esta auditoría añadió verificación focal sin repetir los cinco tests de índice indicados como ya aprobados.

### Cited Findings

#### Adaptadores por cliente

| Cliente | Capacidad demostrada en fuente/tests | Límite para adopción |
|---|---|---|
| Claude Code | Hooks registrados con nombres nativos, wrapper y matchers de índice/memoria; `_meta` emitido por servidor. [Manifest](file:///home/carlosj/Projects/cucuy/hooks.json#L8), [installer](file:///home/carlosj/Projects/cucuy/bin/install.mjs#L49). | El registro de hooks no prueba alta MCP ni carga inicial efectiva. `alwaysLoad` es capacidad documentada del cliente con overrides; no se abrió una sesión real. |
| Codex | Traduce shell/exec, apply_patch por archivo, spawn_agent y nombres MCP; convierte ask a deny y elimina campos no aceptados; fail-open. Installer preserva configuración ajena y extiende matchers. [Adapter](file:///home/carlosj/Projects/cucuy/hooks/codex.mjs#L21), [matcher](file:///home/carlosj/Projects/cucuy/bin/install.mjs#L147), [tests](file:///home/carlosj/Projects/cucuy/test/codex.test.mjs#L20). | Tests de adapter usan runner falso; instalar config no prueba entrega al modelo. `combine` localiza textos a nomenclatura OpenCode y Codex reutiliza ese combine: posible mensaje `cucuy_search` frente al nombre real expuesto, a verificar por cliente. Ask se convierte a deny sin un estado de aprobación equivalente al plugin OpenCode en este módulo. La guía exige confiar hooks con `/hooks`; aquí no se hizo. [combine](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L58), [conversión](file:///home/carlosj/Projects/cucuy/hooks/codex.mjs#L49), [guía](file:///home/carlosj/Projects/cucuy/README.md#L58). |
| OpenCode | Plugin traduce nombres/args, before→PreToolUse, after→PostToolUse; contexto de inicio al system y contexto before/after al resultado de tool. Deny lanza HookDenied; ask tiene aprobación ligada a un prompt afirmativo. [Conversión](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L15), [eventos](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L279), [ejecución](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L309). | Contexto before se añade después de ejecutar la tool: no sirve para influir retroactivamente en esa acción. El plugin deja pasar excepciones no HookDenied; runHook también fail-open. El README declara adaptador congelado y ausencia de modelo por llamada task; no confundir ese routing con valor MCP. [Fail-open](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L84), [plugin](file:///home/carlosj/Projects/cucuy/hooks/opencode.mjs#L359), [README](file:///home/carlosj/Projects/cucuy/README.md#L26). |

#### Verificación ejecutada en esta auditoría

**Resultado: 4 tests Go y 8 tests Node aprobados, cero fallos.** Son pruebas de fixtures/contratos, no corridas de agentes. Comandos ejecutados desde el repo indicado:

```sh
# cwd: /home/carlosj/Projects/cucuy/mcp
GOTOOLCHAIN=local GOPROXY=off GOSUMDB=off \
GOCACHE=/tmp/opencode/cucuy-adoption-go-cache \
rtk go test -tags sqlite_fts5 ./internal/tools \
  -run '^(TestToolSurfaceByFeatures|TestVerbToolsVisibleAndAliasesHidden|TestAliasesMatchVerbs|TestMemorySearchWithFilesEqualsContext)$' \
  -count=1 -v

# cwd: /home/carlosj/Projects/cucuy
audit_tmp=$(mktemp -d /tmp/opencode/cucuy-adoption-tests-XXXXXX)
TMPDIR="$audit_tmp" CUCUY_LEDGER=0 CUCUY_TELEMETRIA=0 CUCUY_HOOKS=tree \
node --test \
  --test-name-pattern='step memory by role:|start list:|^Codex tools|^ask →|^updatedInput:|^Stop block|^OpenCode tool names|^combine reads' \
  test/memoria.test.mjs test/codex.test.mjs test/opencode.test.mjs
```

- Go verifica cuatro tools con features vacías, ocho con Memory, aliases ocultos pero invocables, metadato alwaysLoad y equivalencia `memory_search(files)`/`memory_context`. Usa cliente SDK en memoria, índice y vault temporales, sin depender del cliente personal. [Fixture y features](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L45), [contrato/aliases](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L400).
- Node verifica títulos de inicio y gotchas por edición/default versus legacy, más seis tests de traducción/output de Codex/OpenCode. El test de default afirma explícitamente silencio para Read, outline, sed y cat; esto es cobertura nueva respecto de los cinco tests de índice ya reportados. [Memoria](file:///home/carlosj/Projects/cucuy/test/memoria.test.mjs#L165), [default](file:///home/carlosj/Projects/cucuy/test/memoria.test.mjs#L236), [Codex](file:///home/carlosj/Projects/cucuy/test/codex.test.mjs#L20), [OpenCode](file:///home/carlosj/Projects/cucuy/test/opencode.test.mjs#L13).
- Los cinco tests de índice que el usuario informó aprobados se conservan como antecedente, **no como ejecución propia ni se repitieron**: `SessionStart:`, `PostToolUse: only code`, `search with hits:`, `search: punctuation`, `search never blocks`. Su fuente cubre guía de inicio, marca MCP, respuesta CLI con deny, repetición/extracción de palabras y fail-open. [Tests](file:///home/carlosj/Projects/cucuy/test/indice.test.mjs#L14).

#### Cobertura existente que no demuestra integración completa

- El test de proceso de índice hace `return` si no encuentra `cucuy-mcp version`, sin marcar skip explícito: un test verde puede no haber probado el proceso real. Revisa apertura de ventana inmediata, no el límite temporal exacto de diez minutos. [Test de proceso](file:///home/carlosj/Projects/cucuy/test/indice.test.mjs#L192).
- Los tests de instalación Codex prueban archivos generados/idempotencia con un binario placeholder; no que ese arranque anuncie las herramientas que promete la documentación ni que el modelo las vea. La evidencia local revisada no cierra el circuito installer→arranque→tools/list→filtro→contexto efectivo. [Installer test](file:///home/carlosj/Projects/cucuy/test/codex.test.mjs#L104), [surface test](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L138).

#### Evidencia de uso y límites del KPI

El README MCP reporta **96 shell frente a 2 MCP** en extracción analítica y **0 shell frente a 16 MCP** en discovery de implementación. También reconoce lectura verbatim por Read/sed, pero su roadmap dice que `find_references` no se usó en ninguno de los benchmarks mientras la tabla lo presenta en el conjunto ganador. No se aportan allí tamaños de muestra, prompts completos, orden, modelos, éxito comparable ni coste total. Las explicaciones «porque abstraía»/«porque implementaba» son interpretaciones del autor, no causalidad identificada. No se trataron estas cifras como trazas auditadas. [Benchmarks documentados](file:///home/carlosj/Projects/cucuy/mcp/README.md#L36), [roadmap](file:///home/carlosj/Projects/cucuy/mcp/README.md#L238).

El ledger mejora sobre contar sólo MCP: suma `reads.answered` desde denies de búsqueda/lectura. Aun así:

- `INDEX_READ` reconoce nombres MCP, no las consultas CLI explícitas dentro de Bash; el mantenimiento interno tampoco queda representado como uso del agente. Una sesión puede usar capacidades sin sumar `reads.index`. [Parser](file:///home/carlosj/Projects/cucuy/hooks/ledger.mjs#L15).
- `countAnswered` cuenta motivos que empiezan con «lectura completa», incluso cuando el outline falló y el mensaje sólo recomienda pedirlo; el gate de lectura externa también usa ese prefijo. Por tanto, `answered` no garantiza respuesta del índice con evidencia. [Conteo](file:///home/carlosj/Projects/cucuy/hooks/ledger.mjs#L16), [mensajes fallback/externo](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L139).
- El porcentaje es `(index + min(answered,direct))/(index+direct)`: mezcla intentos, respuestas y lecturas. Denies y reintentos pueden inflarlo; una lectura útil después de un outline aumenta direct sin indicar fracaso. No mide ahorro ni calidad. [Fórmula](file:///home/carlosj/Projects/cucuy/hooks/ledger.mjs#L416), [advertencia propia](file:///home/carlosj/Projects/cucuy/README.md#L8).
- `cambió/otra/repitió/paró` identifica la siguiente acción por nombre/args, no si se resolvió el problema. Repetir está expresamente permitido tras un deny que ya entregó hits: «repitió» puede ser una salida correcta. [Efectos](file:///home/carlosj/Projects/cucuy/hooks/run.mjs#L58), [mensaje grep](file:///home/carlosj/Projects/cucuy/hooks/indice.mjs#L160).

### Inferences

**Qué no falló frente a la investigación previa:** Cucuy sí implementa integración del host (no espera magia del protocolo), CLI reutilizable, recuperación acotada, orientación hacia rangos, canales selectivos de memoria, aliases invocables y mecanismos de telemetría/fallback. Esto encaja con separar índice, memoria y acceso MCP. Las pruebas de contrato verifican piezas importantes. [Research: integración](file:///home/carlosj/harness-engineer/research_notes/MCP%20de%20memoria%20e%20indexaci%C3%B3n/arquitectura.md#L25), [research: recuperación selectiva](file:///home/carlosj/harness-engineer/research_notes/MCP%20de%20memoria%20e%20indexaci%C3%B3n/evidencia.md#L72).

**Qué sí falló en el cierre de adopción:** no se mantuvo un contrato único entre nombres anunciados, ejemplos de instalación y reglas de agentes; se confundió una petición de carga del servidor con garantía del cliente; la documentación no refleja la reducción de memoria default; el KPI de routing no permite decidir valor. Es exactamente la distinción de la investigación: conectar/recuperar no demuestra continuidad útil ni menor coste. [Informe previo §§1,3,5](file:///home/carlosj/harness-engineer/reports/MCP%20de%20memoria%20e%20indexaci%C3%B3n.md).

### Gaps

- No se ejecutó suite completa, instalación ni sesiones reales de clientes. No hay afirmación de paridad entre harnesses.
- Pendientes focales: filtro real Codex con aliases ocultos, alwaysLoad efectivo por cliente/versionado, límite temporal de ventana, marcas ante errores MCP, interacción entre hijos y ventana compartida, latencia y categorías de fallos internos, texto de guía MCP visible después de traducción Codex.
- No se evaluó calidad intrínseca del índice ni arquitectura/almacenamiento de memoria fuera de lo necesario para este alcance. Tampoco routing de modelos, delegación o límites de tokens como productos independientes.

## 3. ¿Qué pruebas y métricas necesita un piloto pequeño?

### Takeaway

**Primero verificar el acceso efectivo; después comparar utilidad con un baseline competente.** Propuesta no ejecutada: un chequeo de contrato en fixtures por cliente, seguido de tres continuaciones × tres brazos = nueve ejecuciones en un cliente principal. No mezclar correcciones de integración, routing de modelos y valor del índice en el mismo contraste. Esto adapta el piloto del [informe previo §5](file:///home/carlosj/harness-engineer/reports/MCP%20de%20memoria%20e%20indexaci%C3%B3n.md#L68).

### Cited Findings

La investigación previa propone archivos/grep/handoff frente a índice y luego índice+memoria, mismas fuentes, snapshots/modelos/presupuestos, coste de mantenimiento y calidad funcional. Con tres casos recomienda resultados individuales y rangos, sin p95 ni superioridad estadística. Los tests de Cucuy permiten hoy verificar partes del acceso, pero no el catálogo que llega realmente al modelo. [Diseño previo](file:///home/carlosj/harness-engineer/reports/MCP%20de%20memoria%20e%20indexaci%C3%B3n.md#L70), [test MCP](file:///home/carlosj/Projects/cucuy/mcp/internal/tools/tools_test.go#L404), [tests adaptadores](file:///home/carlosj/Projects/cucuy/test/codex.test.mjs#L20).

### Inferences

#### Etapa 0: pruebas de acceso propuestas, sin tocar la instalación personal

Usar configuraciones y repos temporales explícitos, capturar sólo el episodio de prueba. No ejecutar instaladores reales para diagnosticar el estado del usuario. Registrar cliente/versionado, hash del binario/wrapper, flags efectivos, SHA/snapshot de hooks y catálogo visible al modelo.

| Prueba | Criterio de aceptación y dato a guardar |
|---|---|
| Catálogo real por cliente objetivo | Comparar `tools/list` crudo, filtros aplicados y nombres efectivamente ofrecidos al modelo; contrastar exactamente los ocho nombres con stable y los cuatro con legacy. No aceptar «servidor conectado» como resultado suficiente. |
| Carga inicial | Verificar si `search` está disponible en el primer turno, si se requirió ToolSearch y si había override alwaysLoad; no usar el metadato emitido como sustituto de observación del cliente. |
| Una consulta y una recuperación de memoria | Invocar verbos visibles y confirmar contenido/cita entregada al modelo; probar alias por llamada sólo como compatibilidad, no como discovery. |
| Hooks y CLI sin MCP | Un grep con hits produce consulta CLI y evidencia en el deny; una edición elegible recibe gotcha por CLI; Read default y UserPromptSubmit no producen esa memoria. Debe quedar claro que cero MCP puede coexistir con recuperación real. |
| Fallos controlados | Simular binario ausente, timeout, JSON inválido, índice stale y cero hits en fixtures; registrar categoría distinguible y continuidad del trabajo. Separar output vacío esperado de fallo silencioso. |
| Ventana/reintentos | Verificar antes/después de 600 s con reloj controlado, memory_* sin apertura, error de tool de código, repetición de búsqueda y aislamiento sesión/hijo. Los conteos deben seguir su política propia. |

No son cambios implementados ni tests nuevos añadidos. Son las verificaciones pendientes que discriminarían las hipótesis de §1.

#### Etapa 1: nueve continuaciones para valor, modelo y routing constantes

Elegir tres tareas breves antes de ver resultados: (1) localizar/continuar una implementación, incluyendo una búsqueda literal que grep resuelva bien; (2) una decisión o intento fallido que sólo consta en notas/handoff originales; (3) una corrección/recuerdo obsoleto. Mantener el mismo modelo, harness, snapshot, permisos, aceptación y presupuesto. Mantener también la misma política de delegación/model routing; un cambio de modelo es otro tratamiento.

- **A — baseline competente:** archivos, grep, Git y handoff útil con acceso a originales autorizados.
- **B — A + índice:** recuperación sobre esos mismos originales, sin memoria derivada adicional.
- **C — B + memoria:** recuerdos preparados desde las mismas fuentes antes de conocer la continuación; incluir coste de preparación y el mismo presupuesto combinado de recuperación.

No dar a C información inaccesible a A/B. Si se usa CLI o se devuelve evidencia desde un hook en B/C, cuenta como uso de la capacidad aunque no haya llamada MCP. Para el contraste de valor, congelar la política de gates entre B/C y describirla; no atribuir al índice una mejora causada únicamente por forzar una ruta o cambiar delegación. Intercalar orden y aislar sesiones. Tras el diagnóstico inicial, transferir sólo una continuación a un segundo cliente como prueba de compatibilidad, no como nueva estimación general de efecto.

#### Métricas: embudo de acceso, conducta y resultados por separado

| Dimensión | Métrica y denominador |
|---|---|
| Exposición | Nombres correctos visibles / nombres esperados; sesiones con acceso válido / sesiones intentadas; primer turno con tool disponible. |
| Routing voluntario | Oportunidades elegibles resueltas con MCP elegido por el agente / oportunidades elegibles anotadas. Mantener aparte CLI explícito, hook-CLI y lookup de mantenimiento. |
| Recuperación útil real | Necesidades con evidencia correcta entregada por cualquier canal / necesidades etiquetadas; distinguir metadatos, snippets útiles, cero hits, stale, error y respuesta truncada. Deduplicar consulta/archivo/episodio. |
| Fricción del gate | Denies, reintentos y salidas permitidas por episodio; tiempo hasta evidencia útil; coste adicional de una negación; siguiente acción y resultado, sin equiparar «cambió» a éxito. |
| Memoria | Recuerdos pertinentes entregados / recuerdos pertinentes necesarios; uso correcto observado en acción; falsos/obsoletos utilizados; decisión respetada antes de actuar, no sólo citada al final. Separar títulos de inicio, gotcha de edición, card y consulta explícita. |
| Resultado primario | Aceptación funcional y respeto de restricciones por separado, tiempo hasta aceptación y minutos humanos. Mostrar cada caso A/B/C y victorias/empates/derrotas pareadas. |
| Coste completo | Entrada, caché, salida/razonamiento según proveedor, consultas, indexación/reindexación, preparación/mantenimiento de memoria y reparación humana. Coste por aceptada = todo el gasto, incluidos fallos, dividido por aceptadas; con cero informar gasto y cero éxitos. |
| Salud/latencia | Por episodio: disponibilidad, categoría de fallo y tiempo total de hooks/consulta/reindexación. En nueve corridas informar valores/rango; no publicar p95 ni generalizaciones causales. |

**Decisión preacordada propuesta:** no interpretar bajo uso hasta verificar exposición. Con acceso correcto, conservar B si reduce trabajo de localización/tiempo o coste sin empeorar aceptación; añadir C si resuelve una dependencia histórica que B no resolvió desde las mismas fuentes sin introducir errores relevantes. Si sólo sube el porcentaje de herramientas o denies, no hay valor demostrado. Si Read gana en una tarea pequeña o verbatim, conservar ese camino como resultado válido. Si el caso discordante depende de integración, etiquetarlo y revisar ese caso después de corregir el contrato; no mezclar sus dos versiones como réplicas independientes.

### Gaps

- Este piloto no se ejecutó. Faltan los tres casos, presupuesto real y umbral de ahorro relevante acordado con el usuario; no se inventan porcentajes de mejora.
- Tres continuaciones pueden descubrir defectos importantes, no estimar adopción poblacional, p95 estable ni utilidad longitudinal de memoria.
- **Síntesis:** lo probado apunta a deuda de integración/documentación y límites de medición. La hipótesis «los agentes rechazaron el MCP porque no valía» y su opuesta «todo fue falta de instrucciones» siguen abiertas. El siguiente paso informativo es demostrar qué contexto estuvo disponible, por qué canal llegó y si cambió correctamente la continuación.
