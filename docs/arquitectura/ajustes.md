---
sources: [apps/desktop/src/shared/settings.ts, apps/desktop/src/shared/models.ts, apps/desktop/src/shared/models-file.ts, apps/desktop/src/main/preferences.ts, apps/desktop/src/main/settings.ts, apps/desktop/src/main/settings-ipc.ts, apps/desktop/src/main/models-config.ts, apps/desktop/src/renderer/data/settings.ts, apps/desktop/src/renderer/mesa/settings, packages/ui/src/patterns/settings/Settings.tsx, packages/ui/src/patterns/settings/model.ts, packages/ui/src/patterns/settings/models.ts, packages/ui/src/patterns/settings/ModelsSection.tsx, packages/ui/src/patterns/settings/parts.tsx, apps/desktop/test/models-file.test.mjs, apps/desktop/e2e/models.spec.mjs, packages/ui/src/patterns/mesa/commands.ts, packages/ui/src/patterns/mesa/CommandProvider.tsx, apps/desktop/test/settings.test.mjs, apps/desktop/e2e/settings.spec.mjs]
---
# Ajustes

<!-- 2026-12-07 (rendimiento): el valor del contexto de `CommandProvider` ya no cambia con cada objeto `handlers` (los lee al momento); cambia con los atajos y con qué comandos tienen manejador. Los ajustes y los atajos no cambiaron. Detalle y mediciones en sesiones-host.md. -->

## Qué es

La ventana de Ajustes (`G, A`) de la app. Cada ajuste se guarda con quien lo consume: lo que usa el host va al host por su socket, y lo que usa la app (ventana, teclado, avisos, voz) va al perfil de Electron. Lo que todavía no está conectado lo dice en su fila («No conectado») y no ofrece un control que no guarda. La decisión de reparto está propuesta en el ADR 0019.

## Diagrama

```mermaid
flowchart LR
  W[SettingsWindow<br/>packages/ui] -- values, facts, onSave, onAction --> H[useSettingsDesk<br/>renderer/mesa/settings]
  H -- settingsValues / settingsChange --> D[renderer/data/settings.ts]
  H -- "IPC settings:*" --> I[settings-ipc.ts<br/>main]
  I --> C[SettingsController<br/>main/settings.ts]
  C -- "HostRpc: state.get, system.info,<br/>settings.update, providers.*,<br/>merge.*, storage.*, host.shutdown" --> HOST[(Host<br/>socket local)]
  C --> P[Preferences<br/>main/preferences.ts]
  P -- "JSON atómico" --> F[(userData/preferences.json)]
  P -- "voice()" --> V[VoiceBridge<br/>main/voice.ts]
  P -- "interfaceScale → setZoomFactor" --> BW[BrowserWindow]
  H -- "tema y densidad" --> T[themeStore<br/>localStorage del perfil]
  H -- "shortcuts" --> CP[CommandProvider]
  H -- "IPC models:read / models:save" --> I
  I --> M[ModelsConfig<br/>main/models-config.ts]
  M -- "validateModelsFile + temporal/rename" --> MF[(phantom.models.json<br/>raíz del proyecto)]
  M -- "lee (mtime)" --> CAT[(~/.cache/opencode/models.json<br/>catálogo models.dev)]
  M -- "coordinator(), titleModel()" --> P
```

### Configurador de modelos

```mermaid
sequenceDiagram
  participant V as ModelsSection (ventana)
  participant R as useSettingsDesk
  participant M as ModelsConfig (main)
  participant F as phantom.models.json
  R->>M: models:read
  M->>F: lee texto, huella sha256, validateModelsFile
  M-->>R: documento, revision, catálogo, tope 140k, modelos de la app
  V->>V: edita el borrador; facts.models.validate da errores en línea
  Note over V: con errores, Guardar queda deshabilitado
  R->>M: models:save {document, revision}
  M->>M: valida otra vez; compara revision con el disco
  M->>F: escribe temporal (wx) y rename
  M-->>R: foto nueva, o {saved:false, issues, message}
```

## Dónde vive cada ajuste

| Sección | Ajuste | Dueño | Cómo se guarda | Por qué ahí |
| --- | --- | --- | --- | --- |
| Agentes | Proveedores habilitados, motor por área | Host | `providers.configure {providers, defaults}` | El host lanza los CLI y valida la política. |
| Agentes | Relevo por cuota | Host | `settings.update {patch:{quotaRelay}}` | Lo ejecuta el host. El host sustituye el objeto entero: el main reenvía el `order` guardado, solo con los destinos que el host admite (`HOST_RELAY_TARGETS`: codex, opencode). La app enseña también a Claude como destino (`RELAY_TARGETS`). |
| Modelos | Escalera por carril, judge y judge barato, planificador, modelos declarados (alias, tier, precio) | Proyecto | `models:save` → `phantom.models.json` en la raíz Git del proyecto abierto | Es lo que lee el harness al crear contratos. El main valida con las reglas del harness y escribe atómico; lo que la sección no edita (`prices`, `escalation`, `profiles`) viaja intacto. |
| Modelos | Motor de la isla de Phantom, modelo ligero de títulos con OpenCode | Perfil (main) | `preferences.json` → `models` | Son de la app. Nulo = predeterminado: isla con Claude Haiku si está `claude` en el PATH (si no, OpenCode con el modelo ligero); títulos con el planificador del archivo si es de OpenRouter, o `openrouter/google/gemini-3.1-flash-lite`. |
| Modelos | Tope de contexto (140k) | Lectura | `CONTEXT_CAP` | Decisión de Carlos; se enseña, no se edita. |
| Agentes | Permisos al crear una sesión (del proyecto abierto) | Host, por proyecto | `workspace:session-defaults` → `workspace.update {sessionDefaults}` | Es un dato del proyecto: lo lee y lo guarda el puente del proyecto (`WorkspaceController`), no `settings:save`. «Lo decide el host» lo quita (`null`). |
| Agentes | Shell | Host | `settings.update {patch:{shell}}` | Las terminales son del host. |
| Git | Integrar sola al terminar, pruebas antes de integrar | Host, por proyecto | `merge.configure {workspaceId, enabled?, checks?}` | La integración la hace el host en el repo. `checks` vacío viaja como `null` (vuelve al comando detectado). |
| Apariencia | Tema, densidad | Perfil (renderer) | `themeStore` → `localStorage` | Ya vivía ahí; se aplica antes de pintar. |
| Apariencia | Tamaño de la interfaz | Perfil (main) | `preferences.json` → `setZoomFactor` | Es de la ventana de Electron. |
| Atajos | Reasignados | Perfil (main) | `preferences.json` → `CommandProvider shortcuts` | El teclado es de la app. |
| Avisos | Sonido, aviso del sistema, no molestar, sesiones sin vigilar | Perfil (main) | `preferences.json`; `Preferences.notices()` | Los avisos del sistema los emite el main (`main/shell`). |
| Voz | Idioma, vocabulario | Perfil (main) | `preferences.json` → `VoiceBridge` | El motor local es del main, no del host. |
| Datos | Exportar, importar, carpeta | Host | `storage.export`, `storage.import`, `system.info.dataDir` | Los datos son del host. La fecha del último respaldo va al perfil. |
| Avanzado | Versión, diagnóstico | Lectura | `app.getVersion()`, `process.versions`, `system.info`, estado del harness | No se guarda. |
| Avanzado | Detener todo y salir | Host + app | `host.shutdown` y `app.quit()` | Pide confirmación en la ventana. |
| Teléfono, Conexiones | — | No conectadas | — | Fuera de alcance: la sección explica que siguen en la app anterior. |

No conectados dentro de secciones conectadas (su fila lo dice): tiempo límite del harness, skills, base y raíz de worktrees, limpieza, tamaño de texto, proyectos, asentar/escalar/resumen/historial de avisos, autonomía, motor/pausa/sensibilidad/correcciones/audio nativo/ruta de modelos de voz, y el resto de Avanzado.

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Tipos | `apps/desktop/src/shared/settings.ts` | `DesktopPreferences`, `SettingsSnapshot`, `SettingsChange`, `ProvidersSnapshot`, resultados de exportar/importar. |
| Preferencias | `apps/desktop/src/main/preferences.ts` | `Preferences`: lee, valida (zod), guarda atómico (temporal + `rename`) y en serie, y avisa a quien se suscribe. `notices()` y `voice()` son la lectura para el resto del main. |
| Controlador | `apps/desktop/src/main/settings.ts` | `SettingsController`, sin Electron: `read()`, `providers(force)`, `save()`, `exportDocument()`, `importDocument()`, `shutdownHost()`. `settingsChangeSchema` es estricto: el IPC no admite parches arbitrarios al host. |
| IPC | `apps/desktop/src/main/settings-ipc.ts` | `registerSettings()`: canales `settings:*`, diálogos de archivo, zoom de la ventana, carpetas. Devuelve `{preferences, controller, attach(win)}`. |
| Puente | `apps/desktop/src/preload/index.ts` | `window.phantom.settings` y `window.phantom.models`. |
| Esquema de modelos | `apps/desktop/src/shared/models-file.ts` | Zod de `phantom.models.json` y `validateModelsFile`: repite las reglas de `parseModelPlan` del harness (alias declarados, variantes de Claude, escalera no vacía, mismo cliente y tier que no baja, `start` dentro de la escalera, cascada solo en directo/coordinado y con tier ≤ al judge, `auto` solo en directo, `retryChildren` solo en coordinado, rangos de escalado). Avisa (no bloquea) de un judge más débil que el peldaño más fuerte. La regla de ids (`modelClient`) es la de `executionRoute` del harness (`engine-rules.mjs`) y una prueba compara las dos; no importa el harness porque el main solo importa contratos puros. |
| Configurador | `apps/desktop/src/main/models-config.ts` | `ModelsConfig`: `read()` (archivo, huella, catálogo, tope, modelos de la app), `save()` (valida, rechaza si el archivo cambió fuera, escribe temporal + `rename`), `coordinator()` y `titleModel()` para el resto del main. `openRouterCatalog` filtra obsoletos y Claude/Codex por OpenCode y saca ventana, precio, imágenes y variantes (`reasoning_options` de tipo `effort`). |
| Sección Modelos | `packages/ui/src/patterns/settings/ModelsSection.tsx`, `models.ts` | Buscador de modelos (declarados y catálogo, con ventana, precio, si razona e imágenes); elegir uno del catálogo lo declara con tier sugerido y precio. Errores junto a su fila; `modelErrors` deshabilita Guardar. |
| Traducción | `apps/desktop/src/renderer/data/settings.ts` | Puro: `settingsValues` (foto → valores de la ventana), `settingsFacts` (qué está conectado y por qué no), `settingsChange` (borrador → solo lo que cambió), `engineOptions`. |
| Hook | `apps/desktop/src/renderer/mesa/settings/useSettingsDesk.ts` | Estado de la ventana para `Mesa.tsx`: abre, lee, detecta proveedores aparte, guarda y ejecuta acciones. Sin puente usa la demo. |
| Ventana | `packages/ui/src/patterns/settings` | `facts.live` y `facts.sections` deciden qué se ofrece; `message` e `isBusy` van al pie. |
| Atajos | `packages/ui/src/patterns/mesa/commands.ts`, `CommandProvider.tsx` | `validShortcutOverrides` (descarta desconocidos y choques), `setShortcutOverrides`, `commandOf` con el atajo vigente. |

## Flujos

1. **Arranque.** El main crea `Preferences` y aplica el tamaño de la interfaz en `did-finish-load`. El renderer pide `settings:preferences` y pasa los atajos válidos a `CommandProvider`.
2. **Abrir.** `settings:read` junta `state.get`, `system.info` y `merge.status` del host con las preferencias, el estado real de la voz (`voice.status()`) y del harness. Si el host no contesta, la foto trae `host: {ok:false, reason}`: lo del perfil sigue disponible y lo del host dice por qué no.
3. **Proveedores.** `settings:providers` va aparte porque `providers.list` lanza los CLI y tarda. Los catálogos (`providers.models`) solo se piden de los habilitados y encontrados; un catálogo que falla queda en `problems` y se enseña.
4. **Guardar.** El renderer manda solo lo que cambió. Los permisos predeterminados del proyecto (`sessionDefaultsChange`) van aparte, por `workspace.setSessionDefaults`; su valor se lee de la foto del proyecto (`extras.defaultPermissionMode`) al abrir la ventana y tras guardar, y un rechazo sale en el mismo pie. El main lo valida y guarda cada parte con su dueño, por separado: un rechazo del host no impide guardar lo demás. Devuelve la foto nueva y la lista de errores; el pie los muestra y la ventana queda con lo que de verdad se guardó. Tema y densidad van directo a `themeStore`.
5. **Exportar / importar.** El main abre el diálogo del sistema. Exportar escribe el documento de `storage.export` con permisos `0600`. Importar valida que sea un objeto JSON, llama a `storage.import` y vuelve a abrir el proyecto.
6. **Modelos.** Al abrir, `models:read` en paralelo con la foto. La sección parte del documento leído; elegir un modelo del catálogo lo añade a `models` (`declareModel`). Al guardar, el archivo va por `models:save` con la `revision` leída y los modelos de la app por `preferences.models`. El coordinador lee su motor al empezar o reiniciar su hilo ([coordinador.md](coordinador.md)) y los títulos al nombrar una sesión ([sesiones-host.md](sesiones-host.md)).
7. **Detener todo.** Tras la confirmación, `host.shutdown` y `app.quit()`.

## Límites y trampas

- **Importar exige cerrar las sesiones y terminales abiertas.** El host rechaza `storage.import` con cualquier PTY vivo, y cada sesión nueva tiene la shell de su copia de trabajo ([sesion-worktree.md](sesion-worktree.md)). La ventana lo dice con ese motivo y qué hacer; no cierra nada por su cuenta.
- **Importar tiene tope.** Una línea de petición al host admite 2 MB: un respaldo mayor (con historial de terminales) falla con el mensaje del host. Exportar admite hasta 16 MB.
- **«Integrar sola» instala una guarda de Git** en el repo del proyecto (lo hace el host al recibir `enabled: true`).
- **El host valida la política.** Deshabilitar un proveedor que es el motor de un área se rechaza; la app enseña el motivo y no mueve el motor por su cuenta.
- **Atajos que chocan.** Dos reasignados que chocan entre sí se descartan los dos, y se repite la comprobación: al caer uno, su comando vuelve al atajo del registro. Intercambiar dos atajos sí vale.
- **Archivo dañado.** `preferences.json` inválido se aparta como `preferences.json.invalido`, la app arranca con los valores por defecto y la ventana lo dice.
- **Idioma de voz.** El de Ajustes manda sobre `PHANTOM_VOICE_LANG`; sin elegir («automático») vale la variable y, sin ella, `es`. El vocabulario llega a whisper como `--prompt`.
- **Avisos.** Sonido, aviso del sistema y «no molestar» los lee el shell de escritorio en cada aviso (`preferences` de `startShell`, con `Preferences.notices()`, que ya resuelve la caducidad): ver [escritorio.md](escritorio.md). Las sesiones sin vigilar (`muted`) filtran: `shellPreferences` las pasa al shell, que no notifica lo que llega de ellas, y la mesa no las enseña en «Te esperan» (`useSessionDesk().muted`). Se dejan de vigilar desde el menú «Más» de la sesión («Dejar de vigilar», `settings:watch-session`) y se vuelven a vigilar ahí o en Ajustes → Avisos. La bandeja las sigue contando. Un aviso que llegó con la sesión en pausa no salta al volver a vigilarla.
- **Ids de OpenRouter.** El harness ejecuta `openrouter/<autor>/<modelo>[:etiqueta]` por OpenCode, también los de Anthropic u OpenAI (se facturan por API). Claude o Codex con proveedor directo se rechazan: usarían la suscripción fuera de su cliente.
- **Cambios fuera de la app.** Si el archivo cambió en disco desde que se abrió Ajustes, `models:save` no escribe y pide volver a abrir; no mezcla.
- **Sin catálogo de OpenCode** (`~/.cache/opencode/models.json`, o `$XDG_CACHE_HOME`) solo se ofrecen los alias de Claude Code y la sección dice cómo descargarlo.
- **Tema y densidad** no están en `preferences.json`: borrar el perfil los pierde igual, pero el main no los conoce.

## Cómo verificarlo

- `node --test apps/desktop/test/settings.test.mjs`: preferencias, controlador con un host de mentira, traducción del renderer, atajos y voz.
- `node --test apps/desktop/test/models-file.test.mjs`: acepta el archivo del repo y el ejemplo del harness, rechaza los casos que el harness rechaza, catálogo y guardado atómico.
- `PHANTOM_E2E_HOST_ROOT=<host> npx playwright test models.spec.mjs`: crea el archivo desde la ventana, un judge barato más fuerte bloquea el guardado y lo válido se escribe.
- `PHANTOM_E2E_HOST_ROOT=<host> npx playwright test settings.spec.mjs` (en `apps/desktop`, tras `npm run build`): cambia ajustes de cada sección conectada contra un host y un perfil aislados, exporta, reinicia la app, comprueba que siguen ahí, importa y detiene el host aislado.
