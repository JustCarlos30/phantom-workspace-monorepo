# ADR 0010: Rendimiento y dueños de procesos

- **Fecha:** 2026-12-05
- **Estado:** Aceptada (Carlos: §1 el 2026-12-05; el resto el 2026-12-07).
  - **Hecho:** §1, la interfaz en este repo con Electron (`908b410`); §2 en el harness, dueños, topes y barrido de procesos (`58cb28b`); §3, MCP compartido por HTTP (`858a4a3`), que la app ya usa (ADR 0015).
  - **Pendiente:** §2 en el host de `phantom-workspace`, §4 a §9.

## Contexto

Phantom Workspace es un ADE para Linux, y pronto para Mac. Sus procesos «rompen todo»: se acumulan, nadie los cierra y nada les pone tope.

**Censo del 2026-12-05, 07:15** (`node research/experimentos/censo.mjs`), app de hoy: 79 procesos y 5 GB de 23 GB.

| Qué | Procesos | Memoria | Por qué |
| --- | --- | --- | --- |
| Sesiones `claude` | 6 | 1,6 GB | Unos 280 MB cada una; 2 se podían cerrar sin perder nada |
| Servidores MCP | 19 | 1 GB | Cada `claude` levanta 2 o 3 propios, de 45 a 90 MB |
| Ventanas de Electron | 12 | 1 GB | Una ventana con sus procesos de GPU y render |
| Host | 1 | 560–670 MB | Chats en memoria y JSON reescritos enteros |
| Terminales bash | 33–38 | 200 MB | Algunas con 1,5 días vivas sin uso |
| Voz | 1 | 200 MB | Precargada al enfocar la ventana, viva 30 min |

El 2026-12-04 (ADR 0009 de `phantom-workspace-2`, ya borrado) fueron 104 procesos y 9,5 GB, con 35 MCP y 8 contenedores huérfanos.

### Causas, leídas en el código de `phantom-workspace`

1. **MCP repetidos por sesión.** El shim `scripts/agent-shims/claude` añade `--mcp-config` sin `--strict-mcp-config`, así que cada sesión levanta `phantom-mcp.mjs`, `chat-approval-mcp.mjs` y además el MCP del harness de la configuración del usuario. Los chats hacen lo mismo por turno (`host/chats.mjs:162-198`). Cada hook (`PreToolUse`, `PostToolUse`…) lanza un `node` por llamada a herramienta. `phantom-mcp.mjs:232` sondea cada 2 s.
2. **Nada muere con su dueño.**
   - El host nace `detached` + `unref()` (`desktop/host-client.mjs:40`) y sobrevive a Electron.
   - Cerrar una terminal no mata su grupo de procesos: recorre `/proc/*/stat` buscando descendientes (`host/terminals.mjs:352-388`, `process-inspect.mjs:50`).
   - Docker: los servicios `persistent` solo se desligan de la terminal y nunca se paran; al apagar el host no se limpia nada (`integrations/env.mjs:153-175`).
   - No hay barrido de procesos huérfanos al arrancar: las sesiones vivas pasan a `lost` (`terminals.mjs:111`).
   - Cada espacio sin archivar tiene su `phantom mcp --workspace` vivo, de unos 50 MB (`server.mjs:149-163`).
3. **Difusión a todos.** Cada lote de `terminal.output` (cada 16 ms) va a todos los clientes. El main de Electron valida el JSON de cada uno y lo reenvía al renderer, lo mire alguien o no (`desktop/main.mjs:96-113`).
4. **Sondeo por tarjeta.** Las terminales sin foco piden `terminal.tail` cada 350 ms y con latido de 5 s (`tailPoller.js`). Cada petición relee el buffer y `/proc` en el host.
5. **Persistencia por reescritura.**
   - `chats.json` (2,9 MB) se reescribe cada 2 s y todos los hilos viven en memoria (`chats.mjs:33,513`).
   - `terminals.json` (648 KB) se reescribe entero.
   - Cada PTY tiene un xterm headless y snapshots de hasta 256 KB (`store.mjs:12`).
   - `state.json` (876 KB) se vuelve a pedir entero tras cada `state.changed` (`useWorkspace.js:118-124`).
6. **Renderer.**
   - La cámara del lienzo vive en `useState` (`useCanvasCamera.js`), y arrastrar o hacer pan hace un commit de React por frame (`Canvas.jsx:700-717`).
   - Hay unos 5 relojes de 1 s y sondeos de 5 y 20 s.
7. **Voz residente.** Un faster-whisper en Python, precalentado al montar, al enfocar y en `visibilitychange` (`useVoiceRecorder.js:66-77`), con 30 min de vida ociosa (`voice-stream.mjs:14`).
8. **Pruebas.** `node --test --test-concurrency=2` con 239 archivos en 16 núcleos y sin tope global. En el harness se cortan a los 300 s (ADR 0009, incidente).

## Decisión

### 1. La interfaz nace aquí

La interfaz nueva se construye en este repo, con los componentes y patrones del Storybook como línea de diseño. Habla con el host de hoy (opción A del ADR 0009), que se recorta y arregla por piezas. Escritorio: Electron, para Linux y Mac.

### 2. Cada proceso tiene dueño, y el sistema lo hace cumplir

La cadena es proyecto → worktree → terminal o sesión → procesos y servicios.

- **Linux:** cada terminal, sesión, prueba o check corre en su propio scope de systemd (`systemd-run --user --scope`) con `MemoryMax` y `CPUWeight`. Cerrar es matar el cgroup entero. Un agente desbocado no tumba el escritorio.
- **Mac, y base común:** grupo de procesos propio (`setsid`) y `kill(-pgid)`, primero `TERM` y luego `KILL`.
- **El host** muere con la app o corre como servicio de usuario. Al arrancar barre lo que lleva su marca (`PHANTOM_WORKSPACE_HOME` y la etiqueta Docker).
- **Docker** se apaga cuando no queda ninguna terminal del proyecto. Una vista no mirada se duerme.

### 3. Un MCP para todos

- Las herramientas de Phantom se sirven una vez, por HTTP desde el host, y las sesiones se conectan con `--strict-mcp-config`.
- Los hooks hablan con el host sin lanzar un `node` por llamada.
- Meta: 0 servidores MCP por sesión.

### 4. Sesiones dormidas

Una sesión cuya tarea cerró y que no tiene nada sin commit ni sin integrar suelta su proceso. `claude --resume` la despierta al abrirla. Meta: 0 MB dormida.

### 5. Cada cliente recibe lo que mira

- El renderer habla con el host directo (MessagePort o socket), sin pasar por el main.
- Se suscribe solo a las terminales visibles.
- El host empuja el resumen de las tarjetas; nadie sondea.
- `/proc` se lee una vez por tick, compartido.

### 6. Persistencia incremental

SQLite, o log de solo añadir, para chats, terminales y eventos. Los hilos se cargan bajo demanda. Los cambios de estado llegan como diferencias, no como un `state.json` entero.

### 7. Renderer con el motor de `ENGINE.md`

- Cámara fuera de React, 0 commits durante un gesto, culling y un solo lienzo montado (`packages/ui/src/patterns/canvas/ENGINE.md`).
- Un solo reloj compartido en lugar de intervalos por componente.
- Terminales fuera de pantalla sin pintar.

### 8. Voz bajo demanda

Se carga al pulsar para dictar y se suelta a los pocos minutos. Se decide midiendo la latencia del primer dictado.

### 9. Pruebas aisladas y en paralelo

Carpetas temporales, puerto 0 y la concurrencia que da la máquina. Las lentas van aparte. Meta: `npm test` en 90 s.

## Presupuesto

Cada cambio se mide antes y después con `research/experimentos/censo.mjs`.

| Qué | Hoy | Meta |
| --- | --- | --- |
| Servidores MCP | 19, uno o más por sesión | Los del host, ninguno por sesión |
| Sesión dormida | 280 MB más sus MCP | 0 MB |
| Host | 560–670 MB | 250 MB |
| Voz sin dictar | 200 MB, 30 min | Menos de 50 MB |
| Lienzo | Commit de React por frame | 60 fps con 500 nodos y 0 commits por gesto |
| `npm test` | 300 s o más | 90 s |
| Huérfanos tras cerrar todo | 1 contenedor y 2 sesiones cerrables (hoy) | 0 |

## Orden

1. Dueños de procesos (§2) y MCP compartido (§3), en el host de `phantom-workspace`: es lo que rompe la máquina.
2. Sesiones dormidas (§4).
3. Eventos por suscripción (§5) y persistencia incremental (§6), a la vez que la interfaz nueva empieza a hablar con el host.
4. Interfaz nueva desde aquí (§1 y §7), pieza a pieza.
5. Voz bajo demanda (§8). Las pruebas (§9) pueden ir en cualquier momento, porque son la causa de los bloqueos de verificación.
