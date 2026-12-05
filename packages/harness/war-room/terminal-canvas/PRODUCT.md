# Product — Workspace espacial / Phantom

<!-- impeccable:product-schema 1 -->

Estado: **0.1 implementada y empaquetada; validación personal pendiente**. Actualizado: 2026-11-11; encargo original: 2026-11-10. Este registro conserva requisitos e intención del War Room. Implementación: [Phantom Workspace](../../../phantom-workspace/README.md); evidencia y límites: [VERIFICATION](../../../phantom-workspace/VERIFICATION.md). Nombre de trabajo, sin ejercicio de marca aprobado.

## Platform

web

Mapeo al esquema: UI web React dentro de host **desktop Electron**, no servicio web ni app móvil. Paquete Linux x64 probado en esta máquina; otras distribuciones/entornos no quedan acreditados por ese resultado. Mobile diferido.

## Stack

**Elegido bajo delegación de implementación:** Electron 45.3.0, React 19.3.1, DOM pan/zoom propio, node-pty/xterm y daemon Node independiente; estado propio versionado y Phantom 0.5 canónico. WebContentsView vivo enfocado; overview usa captura etiquetada, no transformación CSS del browser nativo. El paquete incluye Node v26.11.1, código Phantom y Chromium de Playwright. Spike y E2E reales Electron sostienen la elección; no hubo benchmark runtime Tauri ni comparación React Flow completa. Raíz implementada: `phantom-workspace`.

## Users

Carlos: usuario personal intensivo en teclado que alterna proyectos, shells, agentes y herramientas. Las terminales son una superficie principal y pueden existir sin agente/tarea/Git. Browser, sesión, contexto y herramientas son paneles de primera clase del workspace.

## Product Purpose

**Abrir una carpeta y recuperar todo su trabajo: sesiones, contexto, pendientes y herramientas, con claridad sobre qué ocurre y qué sigue.** La visión confirmada amplía «IDE enfocado a terminales» a un workspace espacial con browser interno, dossier de agente, cards/decisiones/skills Phantom, ramas pendientes de integrar, sitios/servicios, voz, Docker, workflows, Playwright y playgrounds. El orden de entrega es recomendación de planificación; estos deseos ya fueron expresados por Carlos. El beneficio del canvas frente al flujo actual queda por medir.

## Positioning

Hipótesis: un workspace personalizado con continuidad de sesión y propiedad fiel del contexto. Una misión agrupa conversación, terminales, refs y resultados aunque cambie PTY o intento. Figma-like vincula navegación/manipulación espacial; no fija marca ni multiplayer. La diferenciación se comprobará al retomar trabajo y distinguir fuentes/ownership, no contando paneles. Los nodos visuales no son automáticamente pipelines.

## Operating Context

Carlos confirma exceso de tabs, dificultad de retomar trabajo, agentes poco visibles, tareas desconectadas, MD/skills dispersos, terminales cerradas y estado perdido al apagar. Desktop está confirmado. Distro, compositor, hardware, shell/TUIs, carga habitual y políticas de retención quedan abiertos.

Phantom es canónico para cards/tasks/runs/evidencia, decisiones/memoria y skills. La UI posee organización visual, refs, bookmarks, notas de sesión y draft/checklist tipados. Crear un artefacto canónico devuelve ID fuente y promoción conserva referencia. Phantom CLI no aporta host PTY; su ejecución exige raíz Git/worktree válida. Abrir carpeta ordinaria y usar paneles no. Consultas pueden inicializar/reconciliar derivados: las pruebas usan fixtures aislados.

## Capabilities and Constraints

La visión siguiente tiene implementación 0.1 en P0 y P1; los bullets conservan intención y restricciones. Cobertura concreta y aceptación restante por card en [backlog](backlog.json); no todos los criterios originales están cerrados.

- **Preview A disponible:** carpeta, tres PTY reales, browser interno, organización y retorno; puede usarse ya.
- **Core B / P0 implementado:** registro, overview/foco, lista/paleta, layout/historial, browser, contexto y pendientes tipados, dossier UI, Git, servicios, atención y shelf. Dossier/proveedor y algunas matrices de aceptación siguen parciales; carga y dogfood pendientes para declarar fiabilidad diaria.
- **Herramientas C / P1 implementadas:** autoría nativa, workflows versionados, voz, Docker inspect/logs/controles scoped, Playwright live/trace, playground y controlador Phantom. Las pruebas no ejecutaron modelos/cloud ni acciones sobre contenedores del usuario. Board rico diferido a validación de necesidad.
- Dossier conserva IDs conocidos PTY/host-generación/proveedor/task/run/worktree, bookmarks, siguiente acción y outputs. Stdout no se transforma automáticamente en transcript; resúmenes declaran fuente y desconocidos.
- Radar muestra branch/worktree/base, OIDs, dirty/ahead-behind y checks/PR si conocidos. No mergeado no equivale a listo para merge; no implica merge automático ni fetch silencioso.
- Mapa de servicios distingue pin explícito, owner de sesión y labels Compose verificadas; puerto escuchando/EXPOSE no prueban pertenencia. Bind, URL publicada, protocolo, health y fuente son campos distintos; refresh no toma ni mata puertos.
- Browser tiene navegación/lifecycle/storage propios. Preview manual, sesión Playwright viva y Trace Viewer grabado son capacidades diferentes. Contenido web no confiable queda fuera de autoridad host/PTY.
- Voz: captura explícita → transcript editable → intención/destino → acción explícita. ASR local preparado con faster-whisper 1.2.1 base CPU/int8 y PyAV 16.1.0; WAV/WebM sintéticos reales transcritos, con sustitución «review the project» → «remove the product». No micrófono real ni calidad española validados; no se reenvía voz como shell.
- Workflows disponibles son refs guardadas/procedimientos conocidos; descubrir no ejecuta. Playgrounds declaran runtime/cwd/owner/lifetime/output/artifact provenance; descriptor restaurado no relanza ni promete sandbox universal.
- Separar estado editorial, vida/conexión PTY, atención de agente y estado canónico task/run/evidence Phantom. Ni exit 0, ni una alerta leída, ni arrastrar una tarjeta acreditan aceptación.
- Cerrar UI conserva PTYs: reattach al mismo PID/sesión probado. Salida explícita del host produce exited; crash sintético del daemon produce lost, con historial/layout sin shell automático. No se reinició el PC: reboot físico pendiente. Resume de proveedor solo con capacidad/identidad verificadas; no se repiten comandos.
- Identidad de proyecto visible aunque cambie el cwd del shell. Cwd actual solo se afirma con fuente observable; no se adivina del título. Carpetas con igual basename, ausentes o relocalizadas no se mezclan ni producen fallback a HOME.
- Preferencia de shell corregida y probada con PTY real: `terminal.create` usa `settings.shell` al omitir shell explícito; una opción por sesión prevalece. Descriptor persistido conserva shell real y cwd inicial (`shell`/`cwd`), sin inferir cwd posterior.
- Importar una descripción de workspace no ejecuta shells/comandos. Documentos/skills no se copian masivamente ni se convierten por defecto en reglas Phantom; conservan origen y vigencia.
- Módulos first-party comparten contrato de mount/focus/resize/visibility/persist/restore, comandos/capacidades declarados y atención fuente. Plugin externo/distribución quedan futuros; Docker es una opción de runtime por módulo.
- Edición nativa usa formularios JSON y APIs fuente: memoria con revisión esperada, skills por nueva versión y card mediante **reemplazo explícito relacionado**, conservando original/evidencia; sin mutar Store/SQLite directamente.
- Futuros: ecosistema externo de plugins, mobile, colaboración/cloud, flota remota e IDE/LSP completo. Nuevos motores/proveedores y supervivencia arbitraria de procesos al apagado no forman parte del core propuesto.

## Product Principles

1. Organizar trabajo por proyecto y misión con identidad y recuperación fieles.
2. Escribir en una terminal nunca navega ni arrastra el lienzo.
3. Contexto cercano por referencia; una sola autoridad para cada estado.
4. Mostrar qué se sabe, de dónde proviene y qué no se pudo observar.
5. Mantener salida por lista/teclado y restauración localizable en todo momento.

Principios del brief aplicados a la dirección delegada «Atlas de estudio». La UI existe, pero no hay aprobación visual humana de Carlos. Reviewer SHIP limitado a score FR01/02/03; no acredita revisión amplia de toda la UI. Archify no es autoridad. La discrepancia guía/CLI consta en [procedencia](../../../phantom-workspace/.impeccable/review/direction-provenance.md), no es defecto app.

## Open Decisions

- Abrir un proyecto real, usar la versión y reportar dolor; TC-001/025 conservan baseline y aceptación humana pendientes sin repetir entrevista de deseos.
- Validar dirección/teclado, recuperación y utilidad con Carlos; observar micrófono español y sus shells/TUIs.
- Medir el presupuesto propuesto 10 min/12 PTY/100 nodos/dos previews y acordar dogfood de cinco jornadas (TC-026/027); no realizados.
- Probar reboot real y backup/restore personal; revisar retención sensible al usar la app.
- Evaluar board solo si lista/paleta/inbox no bastan. Tauri/React Flow comparativos siguen sin ensayar, no bloquean abrir la 0.1.

El backlog conserva **41 IDs: 33 P0 y ocho P1**, con objetivos/aceptación/deps originales y evidencia de implementación por card. El DAG refleja la secuencia histórica; no significa que código P1 ya entregado espere ahora a dogfood. `planningOnly: true` y `runtimeTaskIds: []` siguen vigentes: no son tareas nativas registradas. No se marca completada aceptación por tener código o tests.

## Evidence on Hand

Las citas textuales y últimas respuestas de Carlos en el encargo actual son la autoridad de requisitos. Las notas son evidencia de fuentes, no aprobación de sus hipótesis históricas:

- [Deska](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/deska.md).
- [Competencia](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/competencia.md).
- [Phantom y UX](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/phantom-ux.md).
- [Workspace extensible: nuevo brief y evidencia técnica](../../../research_notes/Terminal%20espacial%20sobre%20Phantom/workspace-extensible.md).
- [Informe sintetizado](../../../reports/Terminal%20espacial%20sobre%20Phantom.md).
- [War Room](README.md) y [backlog canónico](backlog.json).

Evidencia actual: después de fixes de foco rAF → useLayoutEffect y preferencia de shell, suite completa comunicada por coordinador **87/0/0** (59 backend/nativo/ASR + 28 renderer). Paquete reconstruido **2026-11-11T08:12:00.320Z**; E2E posterior **34/0**, incluidos cuatro checks FR02/03, fixture `phantom-packaged-e2e-yKqZ9s`, `2026-11-11T08:13:17.891Z`–`08:13:46.704Z`. Cinco enlaces de capturas vigentes pasan validación automatizada; assets UI/hash y geometría sin cambios desde revisión según coordinador, SHIP aún limitado a FR01/02/03. RC01 resuelto mediante recaptura válida. El viejo 32/2 e intentos fallidos de sincronización del harness (CDP al cerrar y UI hidratada de Trace Viewer) son históricos, no bugs abiertos de la app. Véase [VERIFICATION](../../../phantom-workspace/VERIFICATION.md).

La investigación de competencia permanece como snapshot histórico: consultas 2026-11-11 UTC frente al encargo 2026-11-10. No acredita ejecutar apps competidoras ni benchmarks comparativos. La app propia sí está implementada y probada dentro del alcance descrito.
