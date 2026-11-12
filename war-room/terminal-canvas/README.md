# War Room — Workspace espacial / Phantom

**Estado: 0.1 implementada y empaquetada; validación personal pendiente.** Actualizado: 2026-11-11. Encargo original: 2026-11-10. [Uso de la app](../../../phantom-workspace/README.md) · [VERIFICATION y límites](../../../phantom-workspace/VERIFICATION.md).

```sh
/home/carlosj/Carlos_World/phantom-workspace/launch.sh
# Ejecutable Linux x64:
"/home/carlosj/Carlos_World/phantom-workspace/out/Phantom Workspace-linux-x64/phantom-workspace"
```

**NOW:** versión usable con core P0 y herramientas P1. Después de ambos fixes (foco y preferencia de shell), la suite completa comunicada por coordinador pasó **87 passed / 0 failed / 0 skipped** (59 backend/nativo/ASR + 28 renderer). Se reconstruyó el paquete (`builtAt: 2026-11-11T08:12:00.320Z`) y pasó E2E real **34/0**, incluidos cuatro checks FR02/03, en fixture `phantom-packaged-e2e-yKqZ9s`, `08:13:17.891Z`–`08:13:46.704Z` UTC. El viejo 32/2 y los intentos fallidos del harness son históricos, no bugs abiertos actuales.

El host respeta `settings.shell` si no se especifica shell por sesión; la opción explícita prevalece. PTY real verifica esa precedencia y metadata persistida de shell/cwd inicial. Los ajustes del harness comprueban cierre/persistencia/daemon aunque CDP se cierre antes de devolver evaluate, y esperan la UI hidratada de Trace Viewer. Assets UI/hash y geometría sin cambios desde revisión, según coordinador; SHIP sigue limitado a FR01/02/03.

**NEXT:** abrir un proyecto real, usar esta versión y reportar dónde cuesta crear, encontrar o retomar trabajo. Aceptación con Carlos, dogfood y presupuesto de carga siguen abiertos.

> **North star:** abrir una carpeta y recuperar todo su trabajo: sesiones, contexto, pendientes y herramientas, con claridad sobre qué ocurre y qué sigue.

## Entradas y autoridad

- [Informe de investigación](../../../reports/Terminal%20espacial%20sobre%20Phantom.md): argumento, competencia y citas.
- [PRODUCT.md](PRODUCT.md): verdad durable de producto, confirmaciones y decisiones abiertas, solo para esta raíz.
- [backlog.json](backlog.json): fuente canónica de **41 cards con cobertura y aceptación restante por ID**, sin un MD por card.
- Notas de entrada: [Deska](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/deska.md), [competencia](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/competencia.md), [Phantom/UX](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/phantom-ux.md), [workspace extensible](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/workspace-extensible.md).

Este War Room conserva planificación y seguimiento de entrega en disco. El **inbox de atención** existe en la app; no es esta carpeta. `planningOnly: true` y `runtimeTaskIds: []` siguen correctos: las 41 cards no están registradas como tareas nativas Phantom. La evidencia acredita implementación, no validación humana de todas las hipótesis. Investigación, objetivos, aceptación y dependencias originales permanecen como historia; `status` e `implementation` del JSON describen el presente.

## Confirmado frente a propuesto

| Autoridad | Qué podemos afirmar |
|---|---|
| Carlos, visión ampliada | Workspace espacial por carpeta con terminales, navegador interno, sesiones, contexto/cards/decisiones/skills Phantom, Git, sitios, voz, Docker, workflows, Playwright y playgrounds. |
| Carlos, fase | Encargo inicial de alcance/UX/competencia, seguido de autorización de implementación completa y delegación de decisiones pendientes. |
| Carlos, dolores | Tabs mezcladas, dificultad de retomar, poca visibilidad de agentes, tareas desconectadas, MD/skills dispersos y cierre/apagado que pierde estado. |
| Carlos, formato | App desktop confirmada; mobile overhead por ahora. |
| Contexto conocido | Linux x64 empaquetado y probado; Electron/React/DOM propio/node-pty/xterm/host Node elegidos bajo delegación. Sin benchmark Tauri comparativo. |
| Autoridad confirmada | Phantom conserva sus cards/tasks/runs, decisiones/memoria y skills. UI organiza refs, drafts/checklists y sesiones. |
| Entrega A | Carpeta, tres PTY reales, browser nativo enfocado/overview por captura y retorno disponibles. |
| Entrega B / P0 | Core, contexto/pendientes, dossier UI, Git, servicios y browser implementados; matrices parciales por card. |
| Entrega C / P1 | Autoría nativa, workflows, voz, Docker, Playwright, playground y control implementados; no modelos/cloud ni acciones Docker del usuario ejecutados en tests. |
| Abierto | Aceptación con Carlos, carga/presupuestos, micrófono español, dogfood, reboot físico y escenarios personales; no aprobación visual humana. |

La ampliación de Carlos prevalece sobre los recortes terminal-only anteriores. Terminal es una superficie principal; browser, sesión/contexto y herramientas tienen paneles de primera clase. Alcance deseado y prioridad de entrega son dimensiones distintas. No se vuelve a preguntar si quiere capacidades ya expresadas. El folder `terminal-canvas` conserva enlaces estables; la etiqueta de producto sigue provisional.

## Qué deja la competencia

| Referente | Conclusión útil | Fuente primaria más fuerte / límite |
|---|---|---|
| Deska / Pasho | Referencia directa: carpeta + canvas + terminales/browser/agentes; Inbox separa atención de revisión. | [Introducción](https://deska.dev/docs), [browser](https://deska.dev/docs/browser-widgets), [threads/estados](https://deska.dev/docs/agent-threads#attention-states). Kanban configurable no verificado. |
| GitHub Deska | Releases no es código completo; no planear fork del runtime. MIT de ejemplos no licencia la app. | [Árbol con solo README](https://api.github.com/repos/0xPasho/deska-releases/git/trees/main?recursive=1), [MIT de ejemplos](https://github.com/0xPasho/deska-panels-examples/blob/7a6e7c744536160aae17d63c9d1521d4f169ea10/LICENSE), [términos](https://deska.dev/terms#ip). |
| Paradev / Superset | Baseline de tareas/kanban/worktrees/agentes, con tabs/splits y orientación Git. | [Tasks fijado](https://github.com/ParadevAI/Paradev/blob/56025a8d73d0ad5e248c940942c0da54f864ebac/apps/docs/content/docs/tasks.mdx), [daemon y restauración fría](https://github.com/ParadevAI/Paradev/blob/56025a8d73d0ad5e248c940942c0da54f864ebac/apps/marketing/content/blog/terminal-daemon-deep-dive.mdx). Linux experimental según README consultado. |
| cmux | Copiar precisión de atención e identidad de superficie, no dependencia de macOS. | [README fijado](https://github.com/manaflow-ai/cmux/blob/d64ce2adf8cf14cd644825f657b83416f42cb837/README.md), [local-tmux y límites](https://github.com/manaflow-ai/cmux/blob/d64ce2adf8cf14cd644825f657b83416f42cb837/docs/local-tmux.md). GUI macOS. |
| Wave | Buen baseline Linux de herramientas heterogéneas; mosaico no es canvas libre. | [README fijado](https://github.com/wavetermdev/waveterm/blob/9f1c9670d407be3b93cf090319a63ef30bf54d0e/README.md), [durable SSH](https://github.com/wavetermdev/waveterm/blob/9f1c9670d407be3b93cf090319a63ef30bf54d0e/docs/docs/durable-sessions.mdx). Durabilidad remota no acredita PTY local durable. |
| Haystack | Referente histórico de memoria espacial, no terminal de agentes acreditado. | [README](https://github.com/haystackeditor/haystack-editor/blob/3f235f43c423c1ea942668bdcf6713599b9a9936/README.md), [restauración #16](https://github.com/haystackeditor/haystack-editor/issues/16). Mantenimiento/distribución actual no acreditados; PolyForm Strict. |

No se ejecutaron ni inspeccionaron visualmente estas apps. Issues/releases aportan casos, no frecuencia, comparativa de calidad o benchmarks. No documentar una capacidad no prueba su ausencia. Consultas del expediente complementario: 2026-11-11 UTC; fecha preservada, distinta al encargo del 10. Más matices y fuentes en el [informe](../../../reports/Terminal%20espacial%20sobre%20Phantom.md).

**Oportunidad:** comprobar si la propiedad fiel del contexto y la continuidad de sesión entre herramientas reducen reconstrucción de trabajo frente al baseline de Carlos. Personalización sobre Phantom con fuentes/identidades precisas es la hipótesis diferencial; cantidad de paneles sola no lo es. No acredita mercado vacío ni productividad cuantificada.

## Registro de dolores y trazabilidad

`Carlos` = testimonio del encargo actual; `primary source` = señal externa localizada; `design hypothesis` = riesgo propuesto por validar. No convertir hipótesis en dolores observados.

| ID / evidencia | Dolor | Outcome | Capacidad MVP | Cards principales |
|---|---|---|---|---|
| PP-01 / Carlos | Demasiadas tabs/terminales mezcladas | Identificar proyecto y sesión | Registro por carpeta, grupos, lista/paleta | TC-007, TC-008, TC-009, TC-010 |
| PP-02 / Carlos | Cuesta retomar | Volver al punto de trabajo | Cámara/foco persistidos, tarea + shelf | TC-011, TC-014, TC-016, TC-017, TC-025 |
| PP-03 / Carlos | Agentes sin visibilidad útil | Intervenir con motivo conocido | Inbox con procedencia y estado desconocido | TC-018, TC-020, TC-021 |
| PP-04 / Carlos | Tareas desconectadas | Saber propósito/vínculos | Pendiente tipado/ref canónica ↔ sesión/contexto | TC-002, TC-016, TC-021, TC-034 |
| PP-05 / Carlos | MD/skills por todas partes | Encontrar fuente pertinente | Shelf curada, búsqueda/import acotados | TC-017, TC-022 |
| PP-06 / Carlos | Cierre/apagado pierde continuidad | Distinguir vivo/restaurado y recuperar | Host/lifecycle, resync, cold restore | TC-004, TC-012, TC-013, TC-014 |
| PP-07 / Carlos | Cards/contexto Phantom dispersos | Inspeccionar intento y evidencia correctos | Referencias y read adapter/inspector | TC-019, TC-020, TC-021 |
| PP-08 / design hypothesis | Canvas roba input o legibilidad | Terminal fiel y accesible | Contrato foco, gate UX/UI, 1:1, teclado/TUI | TC-003, TC-029, TC-005, TC-010, TC-015 |
| PP-09 / primary source | Vista/estado restaurado engaña | Identidad, conexión y gaps visibles | IDs/generaciones, frescura y tests de fallo | TC-002, TC-013, TC-026 |

PP-09 se sustenta en casos individuales: [wrapper cambia al reanudar Paradev](https://github.com/ParadevAI/Paradev/issues/9319), [Attached sin interacción Wave](https://github.com/wavetermdev/waveterm/issues/3439), [restore con zoom Haystack](https://github.com/haystackeditor/haystack-editor/issues/16). PP-08 se deriva de la [API terminal](https://xtermjs.org/docs/api/terminal/classes/terminal/) y [aislamiento de eventos canvas](https://reactflow.dev/learn/customization/utility-classes), no de una sesión observada de Carlos.

## Visión confirmada: necesidades y entregas propuestas

Los NR son **confirmed_request**: alta confianza en la intención por cita directa del nuevo mensaje, sin afirmar prevalencia de dolor ni factibilidad implementada. `needs` y `requirementIds` en JSON conservan trazabilidad; los PP originales siguen intactos. A/B/C son incrementos recomendados.

| Need | Frase de Carlos / intención confirmada | Incremento propuesto | Cards |
|---|---|---|---|
| NR-01 | «Skills y/o decisiones o Cards […] directamente el harness» | B consulta; C creación/revisión nativa | TC-016, TC-034, TC-036 |
| NR-02 | «ordenar una misma sesion de un agente todo» | B dossier por misión/sesión | TC-035 |
| NR-03 | «saber cuando ahi ramas por mergear» | B radar read-side | TC-033 |
| NR-04 | «tener un navegador dentro del Canvas» | A preview interno; B robustez | TC-030, TC-031 |
| NR-05 | «lista de sitios que tengo expuestos en esa carpeta» | A pin; B mapa con ownership | TC-032 |
| NR-06 | «tomar la voz para poder crear cosas» | C push-to-talk e intención editable | TC-039 |
| NR-07 | «workflows […] listas de pendientes y/o las cards pendientes» | B lista/refs; C templates | TC-016, TC-034, TC-037 |
| NR-08 | «estos plugins que vivan dentro Docker» | B labels Compose; C inspect/logs → controles | TC-032, TC-038 |
| NR-09 | «poder ver el playwright» | C browser live y trace separados | TC-040 |
| NR-10 | «Workspace […] playgrounds» | C experimento de runtime explícito | TC-041 |
| NR-11 | «todo viva dentro […] estos plugins» | A/B contrato de paneles first-party | TC-002, TC-009, TC-029, TC-031 |

Interpretación propuesta de plugins: módulos first-party con contrato común; no requiere marketplace ni que todo backend corra en Docker. El [pase adicional](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/workspace-extensible.md) sustenta las restricciones técnicas; las prioridades son de esta síntesis.

## Alcance y estado de entrega

Los cortes A/B/C y gates siguientes conservan **intención de diseño y aceptación**. Ya hay código y paquete en ambos P0/P1: su secuencia histórica no significa ausencia actual de implementación. Dossier/proveedor sigue parcial: misiones, notas, refs y próxima acción existen, no importación automática de transcript/providerSession. Estado detallado por ID en JSON.

### A — primera preview vertical

**Disponible:** carpeta → tres terminales nombradas → URL localhost fijada en browser interno → cambiar y volver. PTY/canvas/browser Electron reales y empaquetados probados. No espera aceptación diaria TC-025/026/027. Spikes comparativos Tauri y React Flow no realizados completos; elección delegada sostenida en prueba Electron, sin fingir benchmark comparativo.

### B / P0 — core de uso diario

- Dirección delegada TC-029 implementada «Atlas de estudio», con tokens/componentes propios; no sustituye elección visual humana. Reviewer SHIP limitado a score FR01/02/03; cinco imágenes actuales validadas por coordinador, sin claim UI amplio.
- Abrir carpeta sin Git/agente/tarea; identidad estable, ruta discriminante, missing/denied/relocalización visibles.
- Crear y nombrar tres shells PTY; grupos, mover/resize, overview y trabajo legible 1:1; proyecto visible aunque cambie cwd.
- Lista/paleta/teclado y punto de retorno por proyecto; terminal no depende de posición para ser localizable.
- Persistir layout/contexto/historial acotado; cerrar/reabrir UI con host vivo; recuperación fría honesta tras reboot; nunca replay automático de comandos.
- Browser navegable interno con contexto/storage/lifecycle propios, URL fijada y errores visibles; prueba de clipping/zoom nativo determina integración real en canvas.
- Una lista descubrible de pendientes: refs Phantom, drafts/checklists locales tipados y siguiente acción; sin clones de estado canónico. MD por referencia; memoria/decisiones/skills Phantom por ID/revisión/versión/hash.
- Dossier de misión/sesión con identidades conocidas, bookmarks/notas/contexto/outputs; stdout no se presume transcript estructurado.
- Radar branch/worktree/base/dirty/ahead-behind y checks/PR conocidos; no mergeado ≠ listo para integrar. Mapa de servicios pinned/owned/Compose verificados con URL/health/fuente distintos.
- Inbox con motivo/fuente/hora; desconexión/no observado distintos de bloqueo ejecutivo.
- Phantom de consulta: contrato, task/run, checks y evidencia con namespace/frescura; sin nuevas transiciones de aceptación.
- Paquete desktop Linux validado, ajustes de shell/storage/background, export/import sin ejecución, backup/retención y diagnóstico.
- Pruebas de fidelidad terminal, recuperación, carga y dogfood como gates de entrega, no un extra posterior.

### C / P1 — herramientas y creación

- **TC-036:** cards nativas, revisión de memoria/decisiones y publicación versionada de skills; resolver gap de edición de contrato mediante API canónica o reemplazo explícito relacionado.
- **TC-037:** templates de workflows; **TC-039:** push-to-talk → transcript editable → intención ligada al workspace.
- **TC-038:** Docker inspect/logs primero y luego controles explícitos; **TC-040:** Playwright live/trace; **TC-041:** playground de runtime/cwd/lifetime explícitos.
- **TC-024:** ejecución Phantom con controlador, cancelación y recuperación reales. **TC-028:** evaluar board de refs/agregación; no es otro sistema de cards.

Tamaños/orden conservan la planificación original. P1 tiene código entregado aunque sus dependencias históricas incluyan dogfood pendiente; eso no cierra aceptación completa. Autoría avanzada usa formularios JSON nativos: card por reemplazo explícito, decisión con revisión esperada y skill versión nueva.

### Diferido

Ecosistema externo de plugins/distribución, mobile, cloud/multiplayer, flota remota e IDE/LSP completo. Board rico/agregación pendiente de necesidad real (TC-028). Browser, voz, Docker y playgrounds sí tienen implementación actual. Nombre de trabajo sin ejercicio de marca; dirección visual delegada existente.

## Contrato UX propuesto

### Principios operativos

1. Organizar por carpeta y misión; preservar identidad/contexto al cambiar herramienta.
2. Escribir nunca panea. Cuerpo terminal recibe input; cabecera/asa manipula frame. Seleccionar texto no arrastra objeto.
3. Space/Escape/Ctrl+C pertenecen a la PTY enfocada. Escape no es salida global; hay acción/atajo remapeable para salir del foco. Copiar/pegar tienen semántica explícita.
4. Zoom de cámara no cambia cols/rows. Resize lógico sí sincroniza host/emulador; overview resumido y trabajo nítido 1:1 tienen retorno.
5. Estado siempre con autoridad y origen; desconocido es válido. Silencio no significa bloqueado.
6. Todo item se encuentra por lista/teclado aunque esté fuera de cámara. Foco input y selección espacial son distintos.

### Flujos que deben probarse

| Flujo | Resultado observable | Cards |
|---|---|---|
| Primera carpeta | Abre sin wizard Phantom/Git; ruta e identidad claras | TC-007 |
| Tres terminales | Crear/nombrar shell de trabajo, servidor/logs y TUI | TC-008 |
| Agrupar y operar | Arrastrar asa, overview, entrar 1:1 y volver sin robo de input | TC-009, TC-015 |
| Vincular propósito/contexto | Tarea ↔ terminales y MD/skill referenciados | TC-016, TC-017 |
| Buscar | Lista/paleta encuentra/enfoca item fuera de pantalla | TC-010 |
| Atender agente | Motivo con fuente, salto exacto, volver al lugar anterior | TC-018 |
| Cambiar proyecto y volver | A→B→A conserva cámara/foco/vínculos | TC-011 |
| Cerrar/reabrir UI | Mismas sesiones con host vivo, sin doble spawn | TC-012, TC-013 |
| Reboot/apagado | Contexto/historial vuelve; procesos muertos, relaunch explícito | TC-014 |
| Resultado Phantom | Contrato/checks/evidencia del run correcto, fuente/frescura visibles | TC-020, TC-021 |
| Abrir sitio interno | Pin/mapa → browser correcto; navegar/retornar sin confundir zoom de página y cámara | TC-030, TC-031, TC-032 |
| Retomar misión | Dossier → PTY/provider/ref/run conocido; siguiente acción y outputs con fuente | TC-035 |
| Revisar integración | Rama/worktree/base/OIDs, dirty y evidencia conocida; estado desconocido visible | TC-033 |
| Encontrar contexto/pendiente | Card/decisión/skill/workflow con fuente/tipo/estado; abrir referencia | TC-016, TC-034 |

Composición implementada: **navegación proyecto/sesión → canvas de paneles → contexto/atención bajo demanda**, con registro/lista transversal. Terminal y browser/herramientas reciben foco de trabajo. TC-029 conserva aceptación original de comparar composiciones con Carlos, no ejecutada como elección humana: decisiones delegadas para construir. TC-025 evalúa lo implementado. La [procedencia](../../../phantom-workspace/.impeccable/review/direction-provenance.md) registra mismatch guía/CLI de metadata, no defecto app.

### Continuidad sin promesas falsas

| Evento | Comportamiento implementado / límite de evidencia |
|---|---|
| Cambiar proyecto / ocultar panel | PTY sigue en host; item localizable y retorno persistido. |
| Cerrar UI / renderer crash | Host independiente conserva PTY; reattach caliente al mismo PID/sesión probado en paquete. |
| Quit host / host crash | Sin garantía de continuidad; marcar terminada/perdida. No abrir shell automáticamente. |
| Reboot / logout / power-off | Procesos mueren. Cold restore implementado con shell nuevo explícito; evidencia actual es crash de daemon sintético, no reboot del PC. |
| Transporte perdido | Input detenido hasta handshake; gaps/staleness visibles; no replay de input incierto. |
| Resume de proveedor | Solo conversación soportada con ID/config verificados; distinto de proceso vivo y recovery Phantom. |
| Restaurar browser | Recuperar descriptor/contexto según política; no prometer página/formulario vivo ni reenviar formularios. |

### Trampas terminales y prueba de calidad

TC-015 cubre right-click, selección/copy/paste, IME/Unicode/acentos/emoji, bash/shell real, vim/less, TUI mouse, agente CLI, alternate screen, scroll y resize. Offscreen sigue drenando output a buffers acotados; liberar render no mata PTY. Gaps y truncado son visibles, no se promete transcript completo. El reattach debe reconstruir pantalla/cursor, no aparentar continuidad con últimas líneas.

Carga inicial: tres PTY + browser. Stress propuesto: **12 PTY/100 items y dos previews**, output offscreen, polling Git/contexto/servicios y 10 minutos de traza, revisable en TC-006. Registrar hardware/distro/compositor/GPU/resolución/versiones/workload. Metas **no medidas**: input p95 ≤100 ms, retorno caliente ≤2 s, Ctrl+C ≤1 s; presupuesto PTY/webviews/global se deriva del spike. Input cruzado, doble spawn, asociación errónea, privilegios web→host y pérdida silenciosa bloquean entrega.

## Dominio mínimo y frontera de integración

| Entidad | Identidad / autoridad |
|---|---|
| FolderWorkspace | UUID estable, alias, ruta solicitada/canónica y estado; Git opcional. |
| CanvasItem / Group / ReturnPoint | Geometría/vista y retorno del producto; no ownership ejecutivo. |
| PTYSession | UUID + host epoch/generación, shell/config origen, workspaceId; cwd observado aparte. PID diagnóstico, no clave durable. |
| PlanningTask / PendingRef | Solo draft/checklist local tipado o referencia fuente; ninguna card Phantom clonada. |
| ContextRef | Documento externo por ruta; memoria/decisión Phantom por ID/revisión; skill por ámbito/versión/hash. |
| AttentionEvent | Fuente, entidad, secuencia/hora, motivo y read pointer UI; no estado ejecutivo. |
| PhantomTaskRef / RunRef | Namespace almacén + taskId + runId; estado/evidencia propiedad Phantom. |
| SessionDossier / Mission | ID UI y refs PTY/provider/task/run/worktree conocidas; notas/bookmarks/next action/outputs con fuente. |
| BrowserPanel / BrowserContext | Panel ID, contexto/storage, navegación y lifecycle propios; separado de cámara/PTY. |
| BranchObservation | Raíz/worktree, HEAD/base OIDs, estado fuente/hora; no autoridad de merge. |
| ServiceRef | Pin o owner/generación o Compose context/project/rutas verificados; bind/URL/health/origen separados. |
| ModuleDescriptor | type/moduleId/schemaVersion/workspaceId; mount/focus/resize/visibility/persist/restore/dispose, comandos/capacidades/atención declarados. |
| WorkflowRef / Playground | Ref/versión/inputs o runtime/cwd/owner/lifetime/output/artifact provenance; restaurar no ejecuta. |

**Autoridad única:** Phantom conserva cards/tasks/runs, decisiones/memoria y skills. UI guarda geometría, referencias, drafts/checklists y dossier; un ID canónico devuelto reemplaza copia mutable. Separar estado editorial, vida/conexión PTY, atención conocida/desconocida y task/run/evidence Phantom. Leer alerta, mover tarjeta o `exit 0` no acepta. LatestRun no sustituye histórico fijado. Shell output no acredita transcript; resumen indica fuente y desconocidos.

Phantom CLI no es host de terminales. La nota revisa `list/show/events` para consulta; no existe watcher/cursor acreditado. MCP tiene límites de resolución/ventana y no equivale a un controlador ejecutivo. Store inicializa DB/WAL incluso al consultar: evaluar sobre fixtures aislados, no SQLite vivo. Véanse [nota de frontera](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/phantom-ux.md), [dispatcher](../../bin/phantom.mjs), [Store](../../src/store.mjs) y [recuperación](../../RECOVERY.md).

La ejecución Phantom exige raíz Git/worktree válida; carpeta ordinaria sigue funcionando como mesa terminal. P1 stop requiere controlador propietario y abort/semántica real: `cancel` pendiente no mata un run activo. Recover reconcilia; verify ejecuta checks; nuevo run no es reattach. Lease no bloquea edición desde shells externos: mostrar raíz activa y conflictos reales.

Memoria/decisiones usan revisión esperada; skills nueva versión. **Card usa reemplazo explícito relacionado:** conserva original/evidencia, sin fingir edit público del contrato. Store.saveTask/SQL no son API editorial. [Memoria](../../src/knowledge.mjs) y [skills](../../src/skills.mjs) respaldan la frontera.

### Gates específicos de nuevas herramientas

- **Browser/canvas:** [WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) usa bounds nativos; [Tauri webviews](https://v2.tauri.app/reference/javascript/api/namespacewebview/) tiene restricciones child/unstable y por plataforma. TC-030 prueba clipping/HiDPI/z-order/menús/foco/IME/zoom/persistencia. Overview puede mostrar tarjeta/captura con browser vivo enfocado como salida incremental; no fingir recorte CSS. Web remota sin autoridad host/PTY: [frontera Electron](https://www.electronjs.org/docs/latest/tutorial/security).
- **Git/servicios:** base elegida ≠ upstream por defecto; registrar OIDs/fecha y unknown. [Git status](https://git-scm.com/docs/git-status), [worktree](https://git-scm.com/docs/git-worktree). Servicio atribuido exige pin/lineage del host o [labels Compose](https://github.com/docker/compose/blob/main/pkg/api/labels.go) verificados. [Engine API](https://docs.docker.com/reference/api/engine/version/v1.51.yaml) distingue EXPOSE, bindings y published ports. Health y pertenencia son afirmaciones separadas; refresh no hace kill ni takeover.
- **Playwright:** [BrowserType](https://playwright.dev/docs/api/class-browsertype) distingue launch/connect y CDP Chromium de fidelidad menor. [Trace Viewer](https://playwright.dev/docs/trace-viewer) reproduce evidencia registrada, no página viva. Browser embebido no garantiza compatibilidad completa; run visible puede empezar en ventana separada rotulada.
- **Voz/workflows/playgrounds:** captura/transcripción/revisión editable y destino fijado; ASR local preparado con faster-whisper 1.2.1 base CPU/int8 y PyAV 16.1.0 ([opción cloud documentada históricamente](https://platform.openai.com/docs/guides/speech-to-text)). WAV/WebM sintéticos reales, no micrófono: «review the project» → «remove the product» fue sustitución ASR, no precisión perfecta. Español de Carlos no validado. Descubrir skill/workflow no ejecuta. Playground declara runtime/cwd/owner/lifetime/artefactos; no sandbox universal ni relaunch al restaurar.

## Demo y criterio de salida

**Preview A:** carpeta A → tres terminales → localhost fijado → browser interno → B→A; teclado/espacialidad y lifecycle declarado. Puede probarse al cerrar TC-031, antes del resto del core.

**Demo diaria B:** preview + dossier por misión → pendiente/ref card + MD/decisión/skill/workflow fuente → lista/paleta/atención → radar rama/base/checks → sitio atribuido con health/fuente → cierre/reopen/reconexión → reboot recuperando contexto sin replay → evidencia del intento Phantom correcto. URL y ref son restaurables aunque sus runtimes no lo sean.

**Gate diario P0:** criterios originales de fidelidad, contexto, dossier, atribución, teclado, carga y utilidad siguen aplicando. Paquete y pruebas automatizadas existen; no toda aceptación completa. TC-025 (Carlos) y TC-027 (cinco jornadas) pendientes; TC-026 parcial: backpressure/fallos/carga baja probados, no 10 min/12 PTY/100 nodos/dos previews ni p95/CPU/RSS. Crash del daemon sintético no es reboot físico. 0.1 usable, no producción multijornada demostrada.

## Roadmap y cantidades

Cantidades derivadas del JSON validado. `verified` acredita la capacidad concreta citada, **no todos los acceptanceCriteria**; `implemented` entrega código/decisión; `partial` conserva huecos explícitos; `pending-validation` es gate humano; `deferred` requiere validar necesidad. Ninguna card se marca completed.

| Hito | Cards | P0 | P1 | Verified | Implemented | Partial | Pending-validation | Deferred |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| M0 evidencia/diseño/spikes | 8 | 8 | 0 | 0 | 3 | 5 | 0 | 0 |
| M1 preview/core | 10 | 10 | 0 | 7 | 0 | 3 | 0 | 0 |
| M2 workspace | 11 | 11 | 0 | 7 | 0 | 4 | 0 | 0 |
| M3 entrega | 4 | 4 | 0 | 1 | 0 | 1 | 2 | 0 |
| M4 herramientas | 8 | 0 | 8 | 3 | 1 | 3 | 0 | 1 |
| **Total** | **41** | **33** | **8** | **18** | **4** | **16** | **2** | **1** |

P0: 15 verified, 3 implemented, 13 partial, 2 pending-validation. P1: 3 verified, 1 implemented, 3 partial, 1 deferred. Las 41 tienen mapa de evidencia y aceptación restante. No equivale a 22 cards totalmente aceptadas.

Tamaños S/M/L son estimaciones relativas, no calendario. M4 P1 no bloquea ningún P0. A es un corte temprano dentro de M1, B completa el core hasta M3 y C entrega M4 por incrementos; no hay obligación de esperar todos los hitos para probar A.

## Índice de todas las cards

Cada ID se localiza en el array `cards` de [backlog.json](backlog.json); objetivo, entregables, aceptación, dependencias y riesgos viven allí.

| ID | Hito / prioridad | Trabajo | Dependencias |
|---|---|---|---|
| TC-001 | M0 / P0 | Caso representativo y baseline — parcial, sin episodio humano | — |
| TC-002 | M0 / P0 | Identidades y autoridades | 001 |
| TC-003 | M0 / P0 | Contrato interacción/continuidad | 001 |
| TC-029 | M0 / P0 | Flujo/prototipo y elección de dirección UX/UI previa a UI productiva | 003 |
| TC-004 | M0 / P0 | Spike desktop host/PTy/persistencia | 002, 003 |
| TC-005 | M0 / P0 | Spike canvas y accesibilidad | 003, 004 |
| TC-030 | M0 / P0 | Spike browser nativo/canvas | 003, 004 |
| TC-006 | M0 / P0 | Elegir stack/canvas/browser y raíz futura | 004, 005, 030 |
| TC-007 | M1 / P0 | Registro/onboarding por carpeta | 002, 006, 029 |
| TC-008 | M1 / P0 | Host y tres shells PTY | 006, 007 |
| TC-009 | M1 / P0 | Canvas, registro de paneles, overview/foco | 005, 008, 029 |
| TC-010 | M1 / P0 | Lista/paleta/teclado | 009 |
| TC-011 | M1 / P0 | Persistencia y retorno | 007, 009 |
| TC-031 | M1 / P0 | Browser interno y preview A | 006, 009, 011, 030 |
| TC-012 | M1 / P0 | Lifecycle UI/host/sesión | 008, 011 |
| TC-013 | M1 / P0 | Resync/output offscreen/cuotas | 012 |
| TC-014 | M1 / P0 | Reboot y resume explícito | 011, 012 |
| TC-015 | M1 / P0 | Validación terminal/TUI/IME | 009, 013 |
| TC-016 | M2 / P0 | Pendientes tipados, drafts/checklists/refs | 011 |
| TC-017 | M2 / P0 | Shelf MD/skills e índice acotado | 007, 011, 016 |
| TC-018 | M2 / P0 | Atención con origen/retorno | 010, 013, 016 |
| TC-019 | M2 / P0 | Frontera Phantom y fixtures | 002, 006 |
| TC-020 | M2 / P0 | Adaptador consulta/frescura | 019 |
| TC-021 | M2 / P0 | Inspector contrato/run/evidencia | 016, 020 |
| TC-032 | M2 / P0 | Mapa de URLs/servicios atribuidos | 008, 011, 031, 029 |
| TC-033 | M2 / P0 | Radar de ramas/worktrees/integración | 007, 011, 029 |
| TC-034 | M2 / P0 | Hub canónico y workflow refs | 016, 017, 020, 029 |
| TC-035 | M2 / P0 | Dossier de misión/sesión | 011, 016, 020, 029 |
| TC-022 | M2 / P0 | Ajustes/storage/export/frontera local | 011, 013, 017, 031 |
| TC-023 | M3 / P0 | Packaging y operación Linux | 006, 012, 022 |
| TC-025 | M3 / P0 | Usabilidad/recuperación del core ampliado | 010, 014, 015, 017, 018, 021, 023, 031, 032, 033, 034, 035 |
| TC-026 | M3 / P0 | Stress/fallos mixtos y límites | 013, 015, 022, 023, 032, 033, 034, 035 |
| TC-027 | M3 / P0 | Dogfood y entrega P0 | 025, 026 |
| TC-024 | M4 / P1 | Acciones Phantom controladas | 021, 027, 036 |
| TC-028 | M4 / P1 | Evaluar board de refs/agregación | 016, 018, 025 |
| TC-036 | M4 / P1 | Autoría nativa y gap edición de cards | 034, 027, 029 |
| TC-037 | M4 / P1 | Templates de workflow versionados | 034, 036, 029 |
| TC-038 | M4 / P1 | Docker inspect/logs → controles | 032, 027, 029 |
| TC-039 | M4 / P1 | Push-to-talk e intención editable | 034, 036, 029 |
| TC-040 | M4 / P1 | Playwright live/trace | 030, 031, 035, 027, 029 |
| TC-041 | M4 / P1 | Playground de runtime explícito | 022, 031, 035, 027, 029 |

El índice conserva títulos/dependencias del plan original; estado actual por ID en JSON. El DAG no tiene ciclos y no se ha reescrito para borrar aceptación pendiente. Código P0/P1 existe aunque dependa históricamente de gates humanos aún abiertos. IDs de planificación, no IDs runtime Phantom.

## Registro de decisiones y preguntas abiertas

| ID | Estado / autoridad | Decisión o pregunta | Resolución |
|---|---|---|---|
| D-01 | Confirmada / Carlos | Workspace espacial personal por carpeta, desktop; terminal/browser/contexto/herramientas first-class; mobile después | Preservar en PRODUCT |
| D-02 | Confirmada / Carlos | Alcance inicial, después implementación completa autorizada | App 0.1 entregada; aceptación personal pendiente |
| D-03 | Recomendada / síntesis | A preview temprana; B P0 contexto/sesión/Git/servicios/browser; C herramientas P1 | TC-031/025; deseos NR ya confirmados |
| D-04 | Abierta | Linux exacto, baseline, carga y apps reales | TC-001 |
| D-05 | Implementada/probada | Cerrar UI conserva host; quit termina; crash marca lost | Reattach al mismo PID; reboot físico pendiente |
| D-06 | Elegida bajo delegación | Electron/React/DOM propio/node-pty/xterm/Node; browser vivo enfocado, overview captura | E2E real; no benchmark Tauri/React Flow comparativo |
| D-07 | Implementada bajo delegación | Atlas de estudio, tokens/componentes propios | TC-029 parcial: no elección visual humana; reviewer SHIP solo FR01/02/03 |
| D-08 | Implementada | Estado XDG, export/import explícitos e historial opt-in | TC-022; política/restore personal por validar |
| D-09 | Abierta | Board sobre refs versus lista/inbox; identidad Deska si importa el recuerdo | TC-028; no bloquea preview |
| D-10 | Implementada/parcial | Reemplazo explícito de card; decisión revisionada/skill versionada; controlador owned | TC-036 probado; TC-024 sin modelo real/cloud |
| D-11 | Resuelta | Raíz de implementación `phantom-workspace` | Este folder sigue siendo War Room, no appdata |
| D-12 | Implementada | Base elegida, sin fetch/merge automático; servicios pin/PTY/Compose con fuente | Validar repos/servicios personales |
| D-13 | Implementada/parcial | ASR local base CPU/int8 y revisión editable; proveedor opcional en host | WAV/WebM sintéticos, sin micrófono español real |
| D-14 | Implementada/probada | Chromium Playwright propio visible + trace interno; playground Node inicial | Ventana live propia, no promesa de CDP universal; Python/shell del host |

## NEXT — primera acción ejecutable

**Abrir un proyecto real con el launcher, usar la 0.1 y reportar dolor.** Crear tres terminales y browser, fijar contexto, dejar próxima acción y retomar tras cerrar/reabrir. Registrar confusión/pérdida/latencia con pasos concretos. TC-025/027 permanecen pendientes de Carlos; TC-026 conserva carga larga no medida. No iniciar otra entrevista de requisitos ni declarar cerrado el gate diario por pasar automatización. [Guía de uso](../../../phantom-workspace/README.md) y [verificación reproducible](../../../phantom-workspace/VERIFICATION.md).
