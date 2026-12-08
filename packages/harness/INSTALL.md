# Instalar Phantom en Claude Code, Codex y OpenCode

Phantom 0.6 es un **toolkit portable**: instala un MCP local y un bootstrap
nativo pequeño en cada cliente. Los tres consultan el mismo almacén de memoria,
índice, skills y tareas. La ejecución controlada de `phantom do` / `phantom run`
usa OpenCode o, con un modelo `claude-code/<modelo>`, Claude Code; una edición hecha directamente por Claude Code o Codex sigue los
permisos y el ciclo de su cliente.

## Instalar el paquete

Requisitos del toolkit: Node >=24 y Git. OpenCode (o el binario `claude` para modelos `claude-code/`) es necesario al ejecutar
tareas controladas, no para consultar el MCP desde los otros clientes.
La ejecución gestionada y su recuperación requieren Linux con `/proc` e
identidad de máquina (`/etc/machine-id`) accesibles.
Validación realizada en Linux; no acredita soporte general de otros sistemas.

El paquete vive en `packages/harness` del monorepo y el `package-lock.json` está
en la raíz. Desde la raíz del monorepo:

```sh
npm ci
npm run package -w phantom-harness
npm install -g --prefix "$HOME/.local" --ignore-scripts ./packages/harness/.phantom/packages/phantom-harness-0.12.0.tgz
"$HOME/.local/bin/phantom" --version
```

`npm run package` también se puede lanzar desde `packages/harness`, una vez
instaladas las dependencias en la raíz; el `.tgz` queda siempre en
`packages/harness/.phantom/packages/`.

El `.tgz` se puede copiar e instalar en otra máquina con
`npm install -g --prefix "$HOME/.local" --ignore-scripts RUTA.tgz`.
Incluye `$HOME/.local/bin` en PATH para usar `phantom` sin ruta absoluta.
Contiene el CLI, núcleo, integraciones, bootstrap y ejemplos; excluye almacenes,
evaluaciones y evidencia local. Esta distribución es por archivo local, no una
publicación en el registro npm.

También puedes configurar clientes directamente desde el checkout usando
`node packages/harness/bin/phantom.mjs` (o `npm run phantom --` desde la raíz)
en lugar de `phantom`. El registro apunta a la instalación
desde la que se ejecuta el comando.

## Activar en los clientes

Para el usuario, en los tres clientes:

```sh
phantom install --target all --user
phantom install-status --target all --user
```

Para uno solo:

```sh
phantom install --target claude --user
phantom install --target codex --user
phantom install --target opencode --user
```

Para un proyecto concreto:

```sh
phantom install --target all --project --workspace /ruta/al/repo
```

El ámbito predeterminado es `--project`, y el cliente predeterminado es `all`.
`--target claude,codex` permite elegir un subconjunto. `--dry-run` muestra los
archivos que se crearían o cambiarían sin escribirlos.

**Cierra y vuelve a abrir los clientes después de instalar o desinstalar.** Sus
procesos y catálogos de skills pueden conservar la configuración anterior.
Claude Code puede pedir habilitar un MCP registrado en `.mcp.json`; la
instalación conserva las decisiones de permisos del cliente.

### Qué se escribe

| Cliente | MCP de usuario | MCP de proyecto | Bootstrap |
|---|---|---|---|
| Claude Code | `~/.claude.json` | `.mcp.json` | `.claude/skills/phantom/SKILL.md` |
| Codex | `~/.codex/config.toml` | `.codex/config.toml` | `.agents/skills/phantom/SKILL.md` |
| OpenCode | `~/.config/opencode/opencode.json[c]` | `opencode.json[c]` | `.opencode/skills/phantom/SKILL.md` en proyecto; `~/.config/opencode/skills/phantom/` en usuario |

El bootstrap incluye una referencia de uso que se lee bajo demanda. Se respetan
`CLAUDE_CONFIG_DIR`, `CODEX_HOME` y `XDG_CONFIG_HOME`. Con `CLAUDE_CONFIG_DIR`, el
MCP de usuario de Claude se registra en `<CLAUDE_CONFIG_DIR>/.claude.json` y sus
skills en `<CLAUDE_CONFIG_DIR>/skills/`.

Se prefiere el `opencode.jsonc` existente y se conserva el archivo ya gestionado
en instalaciones posteriores. Si hay otra definición `phantom` en una fuente
alternativa, se informa el conflicto en vez de esconderlo por precedencia.

Las entradas usan rutas absolutas a Node y al CLI para funcionar también desde
clientes gráficos con otro PATH. Son registros locales: comparte el paquete
y ejecuta el instalador en cada máquina. Si mueves una instalación gestionada,
reinstala desde su nueva ubicación; los registros ajenos no se sobrescriben.

### MCP compartido por HTTP

Por defecto (`--transport stdio`) cada sesión de cliente lanza su propio
`phantom mcp`. Con HTTP, Claude Code y OpenCode se conectan a **un solo servidor
por instancia** (un directorio `--data`):

```sh
phantom mcp-service install            # servicio systemd de usuario; o, a mano: phantom mcp --http
phantom install --target all --user --transport http
phantom install-status --target all --user
```

- Solo con `--user`: el token iría en la configuración del proyecto, que suele
  versionarse. `--project` con HTTP se rechaza.
- Codex sigue en stdio. Con `--target all` se registra por stdio; `--target codex`
  con HTTP se rechaza.
- El servidor escucha solo en loopback (`127.0.0.1`, `::1` o `localhost`), puerto
  **47817** por defecto (`--port N` en `install`, `mcp --http` y `mcp-service`;
  debe ser el mismo en los tres).
- Exige un token Bearer guardado en `<data>/mcp-http.token` (modo 0600). Se crea
  una sola vez y lo comparten servidor y clientes. `--dry-run` no lo crea.
- El servidor en marcha anota URL, puerto y PID en `<data>/mcp-http.json`.
- `install` sin `--transport http` vuelve a registrar stdio.

Qué se escribe, en el mismo archivo de MCP de usuario de la tabla anterior:

| Cliente | Entrada `phantom` |
|---|---|
| Claude Code | `{ "type": "http", "url": "http://127.0.0.1:47817/mcp?client=claude", "headers": { "Authorization": "Bearer …" } }` |
| OpenCode | `{ "type": "remote", "url": "http://127.0.0.1:47817/mcp?client=opencode", "headers": { "Authorization": "Bearer …" }, "enabled": true }` |

`install-status` informa `transport: "http"` y si el servidor responde
(`server.reachable`); sin servidor activo el cliente no queda healthy.

`phantom mcp-service install|uninstall|status [--port N] [--dry-run]` gestiona
la unidad `phantom-mcp-<hash>.service` en `~/.config/systemd/user/` (respeta
`XDG_CONFIG_HOME`). Arranca `phantom --data <data> mcp --http`, con
`Restart=on-failure` y `MemoryMax=768M`. No toca una unidad que no generó
Phantom. `status` indica si está instalada, activa y alcanzable. Solo Linux con
systemd de usuario; en otros sistemas, `phantom mcp --http` a mano.

## Usarlo

- **Claude Code:** `/phantom` o una petición explícita de trabajo con Phantom.
- **Codex:** `$phantom` o el nombre de la skill.
- **OpenCode:** carga la skill `phantom` por nombre.

El servidor MCP se llama `phantom` y expone trece herramientas (`tools/list`):

| Herramienta | Para qué sirve |
|---|---|
| `context` | Memoria pertinente y fuentes del índice, acotadas por pregunta y ruta. |
| `source` | Leer una cita si conserva su hash. |
| `skills_resolve` | Buscar metadatos por acción o texto (hasta 20). Con `list: true` enumera las skills vigentes sin acción ni consulta, paginadas con `limit` (1–100, 20 por defecto) y `offset`; la respuesta trae `total`, `offset` y `truncated`. |
| `skills_load` | Cargar una versión exacta del procedimiento. |
| `skills_resource` | Leer un recurso de ese paquete. |
| `tasks` | Consultar tareas/eventos o el comando CLI y motor con `operation: "runtime"`. `list` pagina con `limit`/`offset`; `show` con `detail: "full"` devuelve el mismo documento que `phantom show` (para apps); en tareas vivas, `controller` dice si su controlador sigue (`alive`) o se perdió (`gone`, `reused`…) y hace falta `phantom recover`. |
| `memory_add` | Declarar memoria del operador (los facts requieren evidencia). |
| `memory_edit` | Corregir memoria con revisión esperada y razón explícita. |
| `memory_retire` | Retirar memoria con revisión esperada y razón explícita. |
| `memory_query` | Consultar memorias visibles, su vigencia e historial. |
| `conventions_register` | Registrar explícitamente una versión inmutable de una base. |
| `conventions_integrate` | Adaptar/adoptar por proyecto con revisión esperada e historial. |
| `conventions_query` | Consultar catálogo, referencia exacta, decisiones efectivas e historial. |

Esta tabla es el catálogo de **herramientas** (`tools/list`, `tools/call`). La
actividad durable de tareas **no es una herramienta**: se ofrece como evento MCP
`phantom.task.activity` con métodos propios (`events/list`, `events/poll`,
`events/stream`), separados de `tools/*`. Un cliente que solo usa herramientas
sigue viendo las trece de arriba y `tasks(operation: "events")` conserva su
ventana de lectura. Contrato, límites y ejemplo: [EVENTS.md](EVENTS.md).

Los prefijos de herramientas varían: Claude/Codex suelen mostrar
`mcp__phantom__context`; OpenCode, `phantom_context`. Las respuestas de skills
incluyen el mapeo de los nombres canónicos de Phantom al cliente.

Una instalación de proyecto fija el workspace. Una instalación de usuario
requiere que las consultas indiquen `workspace` con la raíz Git absoluta. No
se supone que el proceso MCP arranque en el directorio correcto del chat.

### Estado compartido

Todos los registros generados apuntan al mismo directorio `--data`, por defecto
`${XDG_STATE_HOME:-~/.local/state}/phantom`. También se admite `PHANTOM_HOME` al
instalar. Conserva ese mismo `--data` para instalar, consultar o retirar la
integración si elegiste uno personalizado.

`PHANTOM_NODE` fija el binario de Node con el que el harness lanza sus procesos
(guardián, MCP stdio, servicio). Sin ella se usa el Node que lo ejecuta; si el harness
se carga dentro de Electron, se busca `node` en el `PATH`, porque el ejecutable de
Electron no es un Node.

No se copian memorias ni cuerpos de skills a cada cliente. Se mantiene una
biblioteca central por almacén, con ámbitos generales y de proyecto. El MCP
portable devuelve cuerpos cuando se solicitan; la deduplicación de su contexto
corresponde al cliente, porque una conexión MCP puede atender varios chats.
La ejecución gestionada de Phantom conserva su deduplicación y evidencia por
intento, descritas en [SKILLS.md](SKILLS.md).

### Tareas controladas

El bootstrap utiliza los comandos existentes `create`, `do`, `inspect`, `run`,
`show` y `events`. `tasks(operation: "runtime")` devuelve el argv del CLI
instalado y `managedEngines: ["claude-code", "opencode"]` (`managedEngine: "opencode"` se conserva por compatibilidad). Esto permite usarlo incluso si el
cliente gráfico no tiene `phantom` en PATH.

El MCP portable ofrece consultas y escrituras declarativas explícitas de
convencions; estas últimas no ejecutan comprobaciones. La CLI proporciona los
flujos de publicación, ejecución controlada y verificación. Los efectos nativos de cada
cliente no se presentan como una ejecución verificada de Phantom.

Las cards con `coordination` ejecutan hijos aislados mediante ese mismo motor,
con presupuesto agregado y aceptación del conjunto. `tasks(operation: "show")`
muestra sus hijos y estados. Consulta [COORDINATION.md](COORDINATION.md) para el
plan, dependencias y límites de esta fase.

## Actualizar, comprobar y desinstalar

### Desplegar convencions sobre la instalación local existente

Desde `packages/harness` en el checkout fuente, el paso controlado autorizado es:

```sh
node scripts/deploy-conventions.mjs --apply --prefix .local --data .local/state/phantom
```

En ejecución controlada, **Phantom ejecuta este comando como check de despliegue**
después de pruebas, regresión y empaquetado. `--apply` es obligatorio. `prefix`
y `data` son relativos a HOME, no al checkout; este despliegue solo admite los
dos destinos anteriores. Nunca usa el prefijo npm predeterminado (`/usr` en el
entorno autorizado), sudo ni `spec.git`. Requiere una instalación existente
normal de `phantom-harness`, su enlace bin esperado y los tres clientes healthy.

El script ejecuta `npm pack` con los hooks normales y `parsePackResult`, guarda
el tarball en `.phantom/packages` y copia el paquete instalado completo a
`.phantom/deploy-conventions/<intento>/package-backup` antes de sustituirlo.
Comprueba el hash del árbol copiado y conserva el destino del enlace bin.
Instala ese tarball con `npm install -g --prefix HOME/.local --ignore-scripts`,
sin cambiar dependencias del checkout. Rechaza rutas enlazadas o instalaciones
inesperadas antes de escribir. Un fallo informa del recibo y del backup; este
último permite una restauración manual del paquete previo y su enlace con los
clientes cerrados. No se realiza rollback automático de datos.

La verificación usa subprocesses del **CLI instalado**, protocolo stdio
`initialize`, `tools/list`, `tools/call`, trece herramientas y anotaciones de
escritura; también comprueba el argv de `tasks(operation: "runtime")`. Un catálogo
y repositorio temporales prueban registro, integración, consulta, revisión
conflictiva, historial y persistencia tras cerrar/reabrir. Esas fixtures no se
registran en el catálogo del usuario.

Después registra únicamente [examples/convencions.json](examples/convencions.json),
`convencions@0.1.0`, en `~/.local/state/phantom/conventions.sqlite` por el MCP
instalado. El mismo contenido es idempotente; contenido diferente en esa versión
falla sin sobrescribirlo. Registrar no integra la base en repositorios reales.
Un segundo proceso consulta la referencia exacta y el catálogo para acreditar
persistencia. `install-status` comprueba los clientes antes y después y el script
contrasta sus comandos registrados con el CLI y data previstos; no reescribe
`opencode.json`, `.claude.json` ni `config.toml`, ni el estado de skills/memory/tasks.

El recibo JSON durable en `.phantom/deploy-conventions/<intento>/receipt.json`
incluye rutas, hashes del tarball, archivos instalados, backup y referencia,
resultados reales y errores. Los procesos y RPC tienen timeout y cierre acotado.
La disponibilidad acreditada es la de subprocesses nuevos: **los MCP ya abiertos
conservan las herramientas anteriores y requieren reconexión/reinicio del
cliente**. El script no termina ni recarga esta sesión ni acredita conexión de
clientes en vivo. El controlador informa el resultado de sus checks.

### Actualización general del paquete

```sh
# Desde la raíz del monorepo, usando siempre un prefijo de usuario explícito:
npm run package -w phantom-harness
npm install -g --prefix "$HOME/.local" --ignore-scripts ./packages/harness/.phantom/packages/phantom-harness-0.12.0.tgz
"$HOME/.local/bin/phantom" install-status --target all --user --data "$HOME/.local/state/phantom"

# Solo cuando se necesita crear/cambiar registros de los clientes:
"$HOME/.local/bin/phantom" install --target all --user --data "$HOME/.local/state/phantom"

# Conexión efectiva desde los clientes:
claude mcp get phantom
codex mcp get phantom --json
opencode mcp list

# Retirar las integraciones antes de quitar el ejecutable:
phantom uninstall --target all --user
npm uninstall -g --prefix "$HOME/.local" phantom-harness
```

`install-status` verifica el registro, los archivos gestionados y la presencia
del ejecutable; no sustituye la comprobación de conexión del cliente. `codex
mcp get` muestra configuración; el app-server puede comprobar conexión y tools.

La instalación conserva preferencias, permisos, servidores ajenos y comentarios
JSONC/TOML. Sus componentes se registran en `installations.json`, con hashes y
propiedad por cliente/ámbito. Los archivos compartidos por enlaces se conservan
mientras otra instalación los utiliza. Retirar una integración no borra datos
de memoria, skills ni tareas.

Si un archivo propio o la entrada MCP fueron editados, el instalador informa el
conflicto y conserva el contenido. No reclama archivos ajenos, aunque un
bootstrap idéntico existente puede reutilizarse sin adquirir su propiedad.
En Codex, las tablas `[mcp_servers.NOMBRE]` se amplían sin reformatear el resto;
una forma TOML compacta que no pueda extenderse se rechaza sin modificarla.

Los cambios se preparan antes de escribir y se comprueba que los archivos no
hayan cambiado durante la operación. Un bloqueo en `installations.lock`
identifica una instalación sin resolver: revisa el proceso indicado y sus
cambios antes de retirar manualmente un lock huérfano.

### Arranque gestionado de OpenCode

El paquete fija `@opencode-ai/plugin` 1.19.0 y prepara un perfil efímero con un
enlace a esa dependencia instalada. `XDG_CONFIG_HOME` y `OPENCODE_CONFIG_DIR`
apuntan al mismo perfil aislado; el plugin de Phantom confirma su carga antes
de crear la sesión. Así el arranque no espera una instalación npm por intento.
Las credenciales habituales de proveedores siguen disponibles; la configuración
del cliente no se incorpora al ejecutor. La prueba de empaquetado también hace
una edición verificada desde el `.tgz` instalado con el registro npm inaccesible.

El descubrimiento MCP moderno (`server/discover`) devuelve `supportedVersions`,
`ttlMs: 0`, `cacheScope: private` y la identidad en
`_meta["io.modelcontextprotocol/serverInfo"]`. No incluye `protocolVersion`, que
pertenece al resultado del handshake `initialize`. Esta separación permite la
conexión de Codex 0.174 y conserva los clientes con handshake 2025.

## Pruebas de mantenimiento

Desde `packages/harness` (o con `-w phantom-harness` desde la raíz):

```sh
npm test
npm run test:toolkit-clients
npm run test:package
```

Los tests de clientes usan perfiles aislados. Claude Code se verifica con una
API local determinista; Codex mediante su app-server, sin ejecutar un turno de
modelo; OpenCode mediante sus comandos reales de MCP y descubrimiento de skills.
Los tests de empaquetado instalan el `.tgz` en un prefijo temporal y comprueban
el ejecutable extraído y sus recursos, no un enlace al checkout.

### Validación realizada (histórica)

Registro de la versión 0.5.0, anterior al monorepo y al transporte HTTP; no se ha
repetido con 0.6.0. La versión 0.5.0 se validó el 2026-11-10 con Node 26.11.1, npm 12.2.0,
Claude Code 2.1.319, Codex CLI 0.162.1 y OpenCode 1.19.0. Pasaron **116 pruebas
del núcleo** y **38 de integración**, sin omisiones en este entorno. Incluyen
recuperación tras SIGKILL, verificación sin modelo, guardianes de procesos,
fuentes de contexto verificadas y las integraciones anteriores.

- Claude Code descubrió la skill instalada y recuperó memoria mediante el MCP,
  con una API de inferencia local de prueba y configuración de usuario aislada.
- Codex cargó la configuración, descubrió la skill y llamó al MCP desde su
  app-server, sin realizar inferencia.
- OpenCode confirmó conexión del MCP y descubrimiento del bootstrap nativo.
- Un `.tgz` real se instaló en un prefijo temporal; su ejecutable, configuración,
  MCP, recursos y desinstalación funcionaron desde la copia extraída.

La comprobación de los clientes utilizó perfiles de usuario aislados. Los dos
ámbitos de instalación, los conflictos, comentarios y archivos compartidos se
cubrieron con las pruebas del instalador.
