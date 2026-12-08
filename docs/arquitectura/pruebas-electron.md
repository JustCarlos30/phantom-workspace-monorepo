---
sources: [apps/desktop/playwright.config.ts, apps/desktop/package.json, apps/desktop/e2e, apps/desktop/test/host-rpc.test.mjs, apps/desktop/test/task-review.test.mjs, apps/desktop/test/workspace-source.test.mjs, package.json]
---
# Pruebas aisladas de Electron

## Qué es

Hay dos carriles: pruebas rápidas de contratos/integración con Node, y una E2E de la aplicación Electron compilada. La E2E usa el host actual y el harness reales en un entorno temporal; sustituye la frontera de IA para que el resultado sea determinista y no requiera credenciales de proveedor.

## Diagrama

```mermaid
flowchart LR
  Test[Playwright: un worker, cero retries] --> App[Electron real compilado]
  App -- "socket privado" --> Host[host real con datos temporales]
  App -- "HTTP puerto libre" --> MCP[MCP real]
  Host --> Provider[proveedor determinista]
  Provider -- "registro y ejecución nativos" --> Controller[harness y gate reales]
  Controller --> Repo[Git temporal y archivos reales]
  MCP --> DB[SQLite temporal]
```

## Piezas

| Pieza | Archivo | Qué verifica |
| --- | --- | --- |
| Configuración | `apps/desktop/playwright.config.ts` | Un smoke serial, timeout acotado, cero reintentos que puedan esconder fallos. |
| Entorno | `e2e/fixture.mjs` | Repositorios Git, HOME/XDG, perfil de Electron, socket, estado y ejecutables temporales; lista explícita de variables sin claves de proveedores. |
| Arranque | `e2e/launch.mjs` | El único `electron.launch` de la suite: app compilada, primera ventana con viewport fijo de 1440×900 (el tamaño con el que nace en producción), tema oscuro, movimiento reducido y errores del renderer recogidos. Todas las specs lo usan; ninguna lanza Electron por su cuenta. |
| Servicios | `e2e/fixture-service.mjs` | Arranca la implementación real del host y `serveToolkitHttp`, permite reiniciarlos y espera su cierre. |
| Frontera de IA | `e2e/provider.mjs` | Registra una tarea nativa y ejecuta el doble de Claude que pasa por el gate y realiza la edición real. No reemplaza Store, checks ni el veredicto de aceptación del controlador. |
| Recorrido | `e2e/workflow.spec.mjs` | Proyecto, sesión, pedido, tarea, ejecución, evidencia, revisión, reinicios y cierre persistente de sesión y app. |
| Coordinador | `e2e/coordinator.spec.mjs` | Conversación principal del proyecto, sesión creada por una orden de mesa, cierre con aprobación en la isla, compactación por uso de contexto y reinicio del host. El doble de `provider.mjs` responde como coordinador cuando el pedido trae `<mesa-estado>`. |
| Historial de la isla | `e2e/coordinator-history.spec.mjs`, `e2e/provider-coordinator.mjs` | El agente recibe en el turno siguiente el resultado de sus órdenes (una hecha, una fallida), el campo detiene un turno lento y, al reabrir la app, la isla trae el historial del hilo del host. |
| Sesión completa | `e2e/session.spec.mjs`, `e2e/session-provider.mjs` | Volver al modelo predeterminado, renombrar desde la fila, borrador que sobrevive al desmontaje del nodo, subagente con medidor de contexto y coste, cola (sacar para editar, enviar ya tras detener), conversación nueva y archivar/restaurar con reinicio del host. Fija el tamaño del lienzo por CDP (`Emulation.setDeviceMetricsOverride`): en un gestor de ventanas en mosaico la ventana real puede quedar tan estrecha que la barra tapa el nodo. |
| Rendimiento | `e2e/perf.spec.mjs`, `e2e/bench-canvas.mjs` | La spec cuenta construcciones de nodos (`cellStats`): un turno en una sesión no reconstruye el nodo de las otras; no mide tiempos. `bench-canvas.mjs` no es una spec: mide fotogramas con 50 o 200 sesiones sintéticas (`scripts/bench-host.mjs`) y se corre a mano; ver Mediciones en [sesiones-host.md](sesiones-host.md). |
| Objetos | `e2e/objects.spec.mjs` | Nota, imagen pegada, grupo y navegador (`<webview>` real contra un servidor local) guardados en el host; mover, cerrar/reabrir y reinicio de host y app. |
| Contexto y acciones | `e2e/task-context.spec.mjs` | Hoja de Contexto contra el harness aislado (memoria, historial, documento que queda viejo; corregir una memoria, chocar con una revisión que otra terminal cambió y retirarla) y una tarea cuyo controlador se mata: Detener → Recuperar → Verificar → Cancelar con confirmación. Crea sus datos con la CLI del harness y usa un `claude` que no responde. |
| Revisión | `e2e/review.spec.mjs`, `e2e/provider-review.mjs` | Una sesión creada desde el dock (nace con worktree y rama propios) edita archivos; revisar, descartar un trozo, pedir cambios, `review.open` del coordinador e integrar con el comando de pruebas. Todo sobre el repositorio temporal. |
||||||| parent of 0c744b4 (App y UI: la hoja de Contexto corrige y retira memoria con revisión esperada, motivo y confirmación)
| Contexto y acciones | `e2e/task-context.spec.mjs` | Hoja de Contexto contra el harness aislado (memoria, historial, documento que queda viejo) y una tarea cuyo controlador se mata: Detener → Recuperar → Verificar → Cancelar con confirmación. Crea sus datos con la CLI del harness y usa un `claude` que no responde. |
| Revisión | `e2e/review.spec.mjs`, `e2e/provider-review.mjs` | Sesión con worktree propio (creada por RPC como la app anterior) edita archivos; revisar, descartar un trozo, pedir cambios, `review.open` del coordinador e integrar con el comando de pruebas. Todo sobre el repositorio temporal. |
| Dictado al campo con foco | `e2e/dictation.spec.mjs` | Ctrl+Shift+M sin campo (motivo), en el campo de Phantom, en una nota con el foco ya en otra parte y en una terminal (texto literal, sin Enter); Esc cancela. Dobles: el micrófono falso de Chromium (`--use-fake-device-for-media-stream`, pasado por `launch`) y los dos canales IPC del motor (`voice:status`, `voice:transcribe`). |
| Paleta | `e2e/palette.spec.mjs` | El campo de Phantom sugiere una sesión, una nota y otro proyecto al escribir; elegir con el teclado va a la sesión sin que el coordinador reciba un turno; `/` sigue listando comandos; una sugerencia de proyecto cambia de proyecto. Sin modelo. |
| Shell de escritorio | `e2e/shell.spec.mjs` | Versión, menú nativo, permisos de Chromium, segunda invocación con carpeta, cerrar oculta y «Salir» sale, y aviso → notificación → clic → proyecto. Con `PHANTOM_E2E_APP` corre contra el ejecutable empaquetado. La bandeja y las notificaciones se anotan, no se muestran; el aviso se inyecta (`docs/arquitectura/escritorio.md`). |
| Hojas | `e2e/sheets.spec.mjs`, `e2e/fake-docker.mjs` | Entorno contra el host real con un `docker` de mentira en el PATH del fixture (sin demonio ni contenedores): lectura, registro, iniciar/detener, confirmación para otro proyecto, Docker caído y abrir en el lienzo. Historial contra el repositorio Git temporal: grafo, rama de sesión, detalle, diff y filtro. Fija el viewport a 1280×800: las hojas son de dos columnas. |
| Ajustes | `e2e/settings.spec.mjs` | Cada sección conectada guarda en el host o en el perfil; exportación con el diálogo del SO sustituido; reinicio de la app con lo guardado; importación y «detener todo» contra el host aislado. |
| Sesión con worktree | `e2e/session-worktree.spec.mjs`, `e2e/host-rpc.mjs` | Sesión creada desde el dock: copia, rama y PTY en el host; banda de instalación con un `npm` de mentira en el PATH del fixture (fallo, reintentar, éxito); una tarea registrada desde la copia se ve en la mesa; al cerrar, el host retira copia y rama. Y una terminal: nace en un hueco, se mueve y se redimensiona, con la caja leída del host. |
| Lienzo | `e2e/canvas.spec.mjs` | Selección con Mayús + clic y con marco, mover dos sesiones en bloque, pasarlas a otro espacio, menú contextual (nota y sesión en un punto, mover un nodo), borrar un espacio, comentarios (en el fondo y sobre una sesión, responder, enviar a una sesión, resolver) y cerrar cuatro cosas con confirmación; todo comprobado en el host. Ver [lienzo-seleccion-comentarios.md](lienzo-seleccion-comentarios.md). |
| Terminal | `e2e/terminal.spec.mjs` | Terminal creada desde el dock, `echo` en el PTY real del host, rama del worktree, tamaño de texto, reinicio de app (recupera pantalla) y de host (sesión nueva en el mismo nodo), diálogo de confianza contestado desde el nodo, y cerrar vista / terminar / quitar. Fija el área de la página por CDP (`Emulation.setDeviceMetricsOverride`): en un gestor de ventanas en mosaico la ventana puede medir 300 px y xterm no cabría. |
| Navegador de agentes | `e2e/agent-browser.spec.mjs` | Con `PHANTOM_DESKTOP_AGENT_BROWSER=on`: una terminal real del host y la CLI real del host (`scripts/workspace-browser.mjs`) con las variables de esa terminal abren una página local, la leen, la manejan y la capturan (cerca y lejos); tope de vistas vivas, rechazo de `file:` y de un token falso; sin el interruptor, la app no se registra. Sin modelo. |
| Pruebas rápidas | `test/*.test.mjs` | RPC, promesas, orden de fotos, parámetros, parser y acceso a evidencia sin abrir Electron. |

## Flujos

1. El fixture crea dos repositorios y una suma incorrecta, más un check protegido que exige el resultado correcto.
2. Arranca el host externo con su `createHost` real, datos privados y los sondeos ajenos al caso deshabilitados. El MCP usa un puerto libre y su propio token/directorio de descubrimiento.
3. `launch()` abre Electron con perfil independiente y fija el viewport. Sustituye la respuesta del selector de carpeta del SO; los manejadores IPC y los RPC no se simulan.
4. El usuario de prueba abre el proyecto y crea una sesión. Abre el menú de modelo sin mover el lienzo (el encuadre de la sesión nueva deja su pie por encima del centro de mandos, también con la conversación abierta; el catálogo es el de `chat.models` del host), elige `sonnet` y después el esfuerzo alto; ambos deben volver confirmados en el nodo. Luego envía el pedido. El proveedor determinista registra la tarea mediante la CLI; la UI la descubre por el feed real.
5. Desde la ficha se pide ejecutar. El controlador corre el baseline, autoriza la edición, comprueba el resultado y persiste la aceptación. La prueba exige `completed` y comprueba los bytes del archivo.
6. Abre ReviewSheet con el parche real. Reinicia host y MCP, observa desconexión y reconexión, y exige recuperar también una tarea creada durante el corte.
7. Cierra la conversación desde su fila y reinicia el host para comprobar que no reaparece. Cierra Electron y exige exit code 0; el teardown cierra los servicios y elimina el entorno temporal.

## Límites y trampas

- El fixture pone `PHANTOM_DESKTOP_SHELL=off`: la app bajo prueba no crea bandeja ni notificaciones en el escritorio de quien corre la suite, y cerrar su última ventana sale. Solo `shell.spec.mjs` lo cambia a `test`.
- El tamaño de la ventana lo decide el gestor de ventanas, no la app: en Hyprland (mosaico) se midieron de 303×341 a 1261×1416 px según cuántas ventanas hubiera (2026-12-07), y cambia en mitad de la prueba cuando otra aparece o se cierra. `BrowserWindow.setSize` se ignora. Por eso `launch()` fija el viewport con `page.setViewportSize` (emulación de métricas por CDP): el renderer ve 1440×900 y el ratón, el teclado y las capturas de Playwright usan esas coordenadas, mida lo que mida la ventana. Producción no cambia: no hay código de prueba en la app. Con el zoom de Ajustes el renderer mide ese viewport dividido por el factor; `launch()` lo comprueba en píxeles de dispositivo.
- No fijar el viewport con una sesión CDP propia (`newCDPSession` + `Emulation.setDeviceMetricsOverride`): una `page.screenshot()` que coincide con un cambio de tamaño de la ventana lo deja sin efecto (medido: perdido en la captura 21 de 25). La emulación de `setViewportSize` vive en la sesión de Playwright y aguantó capturas con ventanas apareciendo cada 1,5 s.
- A 1440×900 una sesión recién creada se enfoca a 125 % (825 px de alto) y no cabe entre la barra superior y el centro de mandos: el `Canvas` la deja con el borde inferior sobre el centro de mandos (`occludeBottom`, medido por `mesa/useOcclusion.ts`) y la cabecera sale por arriba, bajo la barra superior. `workflow.spec.mjs` pulsa modelo y esfuerzo sin mover el lienzo; si vuelve a necesitar un rodeo, el defecto regresó. Lo que no cabe sale por arriba: la cabecera de la sesión (su menú de acciones y su ✕) queda bajo la barra superior; `session.spec.mjs` baja el lienzo con la rueda antes de abrir ese menú.
- Los dobles del modelo deciden por lo escrito tras un bloque `<mesa-estado turno=…>` real. El preámbulo del coordinador nombra `<mesa-estado>` y todas las órdenes («abre la revisión…»), y el mensaje que reinicia el hilo tras compactar lo lleva sin bloque: un doble que busque en todo el pedido lo confunde con una petición.
- Requiere Linux, Node del monorepo, Electron y una sesión gráfica o Xvfb. En CI debe proporcionarse el checkout compatible del host mediante `PHANTOM_E2E_HOST_ROOT`; si falta, el test falla explícitamente, no se omite.
- El smoke lanza Electron con `--no-sandbox` para el entorno de automatización. No acredita el sandbox del SO. La configuración de producción del renderer conserva `sandbox`, `contextIsolation` y `nodeIntegration: false`.
- La IA es un doble y el diálogo del SO devuelve una selección determinista. No se acredita calidad de respuesta de un modelo real ni automatización del diálogo nativo de cada escritorio.
- El zoom semántico cambia los controles disponibles: se acerca a una tarea antes de abrirla y se usa el menú de la fila para cerrar una sesión. La prueba no usa clicks forzados ni llama a métodos privados para saltarse la UI.
- El host registra e integra con la identidad de Git del usuario. El entorno aislado no hereda ninguna: `review.spec.mjs` escribe un `.gitconfig` en su HOME temporal; sin él, `branch.commit` falla.
- Esta E2E no se ejecuta en cada `verify`: es una prueba dirigida de la vertical del escritorio. Tampoco certifica una selección automática completa de pruebas por cambio.

## Cómo verificarlo

```sh
npm run verify
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e
```

`test:e2e` construye primero la app y ejecuta el smoke. Para depurar solo el test sobre un build vigente:

```sh
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm exec -w phantom-desktop -- playwright test
```
