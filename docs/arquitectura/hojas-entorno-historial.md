---
sources: [apps/desktop/src/main/env.ts, apps/desktop/src/main/repo.ts, apps/desktop/src/shared/environment.ts, apps/desktop/src/shared/history.ts, apps/desktop/src/renderer/data/environment.ts, apps/desktop/src/renderer/data/history.ts, apps/desktop/src/renderer/mesa/sheets, packages/ui/src/patterns/environment, packages/ui/src/patterns/history, packages/ui/src/internal/sheet.css.ts, packages/ui/src/patterns/mesa/TopBar.tsx, apps/desktop/e2e/sheets.spec.mjs, apps/desktop/e2e/fake-docker.mjs, apps/desktop/test/env.test.mjs, apps/desktop/test/repo.test.mjs]
---
# Hojas de la barra superior: Entorno e Historial

<!-- 2026-12-07: `TopBar.tsx` ganaron los comentarios del lienzo, «Pegar aquí» y los controles de espacios (lienzo-seleccion-comentarios.md); lo que este documento explica no cambió. -->

## Qué es

Dos hojas que se abren sobre la mesa desde la barra superior (DESIGN.md, «Tres decisiones», 3): **Entorno** enseña los servicios Docker Compose de los proyectos que el host conoce y deja leer su registro, iniciarlos, detenerlos y reiniciarlos; **Historial** enseña los commits del repositorio del proyecto abierto (su rama y las de sus sesiones), con el detalle y el diff de cada uno, sin cambiar nada. La app no ejecuta Docker ni Git: todo se lo pide al host por su socket.

## Diagrama

```mermaid
flowchart LR
  TopBar["TopBar\n(comandos top-bar)"] -- "environment.open / history.open" --> Mesa
  Mesa --> EnvPanel["EnvironmentPanel\n→ EnvironmentSheet"]
  Mesa --> HistPanel["HistoryPanel\n→ HistorySheet"]
  EnvPanel -- "MesaSource.environment" --> Pre["preload\nenv.* / repo.*"]
  HistPanel -- "MesaSource.history" --> Pre
  Pre -- "IPC env:* / repo:*" --> Main["main/index.ts"]
  Main --> Env["EnvBridge\nmain/env.ts"]
  Main --> Repo["RepoBridge\nmain/repo.ts"]
  Env -- "docker.list / docker.logs /\ndocker.action / services.list" --> Link["HostRpc\n(coordinatorLink)"]
  Repo -- "repo.graph / repo.commit / repo.diff" --> Link
  Link -- "socket local, JSON por líneas" --> Host["host actual"]
  Host -- "docker compose …" --> Docker[(Docker)]
  Host -- "git log / show / diff" --> Git[(Git)]
  EnvPanel -- "objects.create('browser', título, url)" --> Canvas["lienzo"]
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Comandos y entrada | `packages/ui/src/patterns/mesa/commands.ts`, `TopBar.tsx` | `environment.open` («G, E») e `history.open` («G, H»), superficie `top-bar`. La barra pinta un botón por cada comando de esa superficie **que tenga manejador**. |
| Hoja Entorno | `packages/ui/src/patterns/environment` | `EnvironmentSheet` y su modelo puro: estado de Docker → punto y palabra, qué se puede pedir según el estado, orden de los proyectos, `needsConfirm`. |
| Hoja Historial | `packages/ui/src/patterns/history` | `HistorySheet` y su modelo puro: refs (`parseRef`), ramas, filtro por rama (`commitsOf`), carriles del grafo (`layoutGraph`, `mainlineOf`). El diff lo pinta `DiffFile` de la revisión, en solo lectura. |
| Armazón | `packages/ui/src/internal/sheet.css.ts` | Velo, hoja opaca, columna de navegación y cabecera, comunes a las dos. |
| Contenedores | `apps/desktop/src/renderer/mesa/sheets` | `EnvironmentPanel` y `HistoryPanel`: cuándo se lee (al abrir, tras una acción, con «Actualizar», al pedir más commits) y descartar lecturas que llegan tarde. |
| Fuentes | `renderer/data/environment.ts`, `renderer/data/history.ts` | `EnvironmentSource` y `HistorySource` sobre el preload; `toEnvSnapshot` marca el proyecto abierto y deduce el estado de cada servicio. |
| Documentos | `shared/environment.ts`, `shared/history.ts` | Lo que cruza el IPC, ya validado. |
| Puente Entorno | `main/env.ts` | `EnvBridge`: valida con zod, filtra direcciones que no son http(s), limpia textos, recuerda qué proyectos y servicios listó el host y exige confirmación para otro proyecto. |
| Puente Historial | `main/repo.ts` | `RepoBridge`: valida oid y rutas, limpia textos, `parseDiff` (texto de Git → trozos) y `resolveProjectFile` para «Abrir en el editor». |
| IPC | `main/index.ts`, `preload/index.ts` | Canales `env:list`, `env:logs`, `env:action`, `repo:graph`, `repo:commit`, `repo:diff`, `repo:open-file`; solo frames propios. |

## Flujos

**Abrir Entorno**

1. El botón de la barra (o «G, E») ejecuta `environment.open`; la mesa monta `EnvironmentPanel`, que llama a `source.read()`.
2. `EnvBridge.list()` pide en paralelo `docker.list {scope:'sites'}` (todos los proyectos del host) y, si hay proyecto abierto, `services.list {workspaceId, probe:true}` (sus puertos). Espera hasta 60 s.
3. Si `services.list` falla, los servicios se enseñan igual y la nota de puertos dice el motivo. Si falla `docker.list`, la hoja enseña el error y «Reintentar».
4. Un proyecto que el host no pudo consultar (Docker apagado, contenedores ajenos) llega con su `error` y se pinta como aviso; uno sin `compose.yaml` lo dice.

**Iniciar, detener o reiniciar**

1. Si el proyecto no es el abierto, la hoja pide confirmación (`ConfirmDialog`); cancelar no llama a nada.
2. `source.act` envía `env:action` con `confirmed = !project.current`. `EnvBridge.action` comprueba que el host listó ese proyecto y ese servicio, que la acción es `start`, `stop` o `restart`, y que, si el proyecto no es el que el main tiene abierto **ahora**, viene confirmado.
3. Pide `docker.action` una sola vez (espera 130 s; el host corta Docker a los 120 s). Haya ido bien o mal, el contenedor relee el entorno: lo que se ve es lo que dice el host, no lo que se pidió.
4. Si el host rechaza, la hoja enseña su motivo arriba.

**Abrir la dirección de un servicio**: «Abrir en el lienzo» cierra la hoja y crea un nodo navegador con esa dirección (`objects.create('browser', servicio, url)`); «Abrir en tu navegador» usa `workspace:open-external`. Solo se ofrecen si la fuente tiene objetos de lienzo.

**Historial**

1. `history.open` monta `HistoryPanel`, que pide `repo.graph` (400 commits; «Leer más commits» sube de 400 en 400 hasta 2000, el tope del host).
2. La hoja reparte los commits en carriles y elige el más reciente. Al elegir un commit pide `repo.commit`; si trae hasta 3 archivos, pide también sus `repo.diff`; si trae más, cada diff se pide al desplegar su archivo.
3. Las ramas `phantom/terminal-<id>` se nombran con el título de la sesión `<id>` si sigue abierta; si no, «Sesión cerrada».
4. «Abrir en el editor» (menú de cada archivo) resuelve la ruta dentro de la carpeta del proyecto y la abre con `shell.openPath`: es el archivo de hoy, no el del commit.

## Límites y trampas

- **Sin fuente no hay entrada.** En la demo (sin preload) `MesaSource.environment` e `history` no existen, la mesa no registra los manejadores y la barra no pinta los botones. Nada simula éxito.
- **No se actualiza sola.** No hay eventos de Docker ni de Git: se lee al abrir, tras cada acción y con «Actualizar». Leer todos los proyectos lanza varios comandos de Docker por proyecto en el host.
- **El host solo deduce URL** de puertos que Compose declara `app_protocol: http(s)` o cuyo destino es 80 o 443. Un servicio en marcha sin eso sale como «Sin dirección web publicada».
- **Estado de Docker tal cual.** `running`, parado (`exited`, `created`, `dead`) y `not created` tienen palabra propia; cualquier otro (o varios contenedores con estados distintos) se enseña como lo da Docker, en amarillo, con las tres acciones.
- **`start` es `compose up -d`**: crea el contenedor si no existe (y descarga la imagen si falta, dentro de los 120 s del host).
- **Resultado ambiguo.** Si el socket se corta durante una acción, `HostRpc` rechaza sin repetir; el contenedor relee y enseña el estado real.
- **`DiffFile` fuera de la revisión** necesita el ámbito `diffScope` (`patterns/review/Review.css.ts`): define el ancho de la columna de números. Sin él, las líneas se descuadran.
- **Una mezcla se compara con su primer padre** (así lo hace el host), y el diff se recorta a 768 KB.
- **El filtro por rama** es «lo que alcanza la punta dentro de lo leído»: con más de 400 commits, una rama antigua puede verse incompleta hasta leer más. «Leer más commits» solo se ofrece con «Todas las ramas».
- **El grafo recorta a 10 carriles**; la línea del proyecto (HEAD y sus primeros padres) va siempre en el carril 0 y es la única con color.
- **Las hojas son de dos columnas** y cuentan con el ancho mínimo de la ventana (800 px). En una ventana más estrecha (el gestor de ventanas de la E2E) la columna derecha se queda sin sitio.
- **Teclado.** El velo lleva `data-keys="sheet"`: los atajos de la mesa callan mientras una hoja está abierta. Esc y el clic fuera cierran.

## Cómo verificarlo

- `node --test apps/desktop/test/env.test.mjs apps/desktop/test/repo.test.mjs`: puentes con host falso (doble y socket real), confirmación, validación, parser de diff, carriles.
- `PHANTOM_E2E_HOST_ROOT=<checkout del host> npm run test:e2e -- sheets.spec.mjs`: las dos hojas en Electron contra el host real; Docker es un doble (`e2e/fake-docker.mjs`), Git es real sobre un repositorio temporal.
- Storybook: `Patterns/Environment/Sheet` y `Patterns/History/Sheet` (estados y `play`), `Patterns/Mesa/TopBar` → `Sheets`.
