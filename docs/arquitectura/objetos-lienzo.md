---
sources: [apps/desktop/src/shared/canvas-objects.ts, apps/desktop/src/shared/canvas-browser.ts, apps/desktop/src/main/canvas-objects.ts, apps/desktop/src/main/workspace.ts, apps/desktop/src/main/index.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/data/objects.ts, apps/desktop/src/renderer/data/source.ts, apps/desktop/src/renderer/mesa/objects, apps/desktop/e2e/objects.spec.mjs, apps/desktop/test/canvas-objects.test.mjs]
---
# Objetos del lienzo

<!-- 2026-12-07 (rendimiento): la foto llega a la ventana como `workspace:delta`; `deliveriesIn` recuerda su respuesta por lista de mensajes y el contexto de objetos solo cambia si cambia el nombre o el estado de una sesión (`sameOwners`), no con cada texto. Las escrituras y lo que se pinta no cambiaron. Detalle y mediciones en sesiones-host.md. -->

<!-- 2026-12-07: `main/workspace.ts`, `main/index.ts`, `preload/index.ts` y `data/source.ts` ganaron las acciones de tarea y el contexto (acciones-tarea.md, contexto.md); los objetos del lienzo no cambiaron. -->

## Qué es

Lo que vive en el lienzo sin ser sesión ni tarea: **nota**, **imagen**, **navegador** y **grupo**. La mesa los crea, mueve, redimensiona, edita, cierra y borra, y cuelga notas e imágenes de una sesión. Se guardan en el **host** como nodos del proyecto (los mismos `note`, `reference`, `browser` y `zone` que ya tenía), no en el harness ni en un archivo de la app. La demo (Storybook, navegador sin puente) usa un almacén en memoria con el mismo contrato.

## Diagrama

```mermaid
flowchart LR
  Hook["useCanvasObjects<br/>(mesa/objects)"] -- "CanvasObjectsSource:<br/>create, addImage, update, remove, readImage" --> Src["data/workspace.ts"]
  Hook -. "demo" .-> Mem["data/objects.ts<br/>(memoria)"]
  Src -- "IPC workspace:object-*" --> Main["main/workspace.ts"]
  Main -- "valida y traduce" --> Map["main/canvas-objects.ts"]
  Main -- "RPC node.create / node.update /<br/>node.remove / reference.add / reference.list" --> Host[(host)]
  Host -- "state.changed → foto con objects" --> Main
  Main -- "IPC workspace:delta" --> Src
  Src -- "MesaSink.objects" --> Mesa["Mesa.tsx"] --> Hook
  Hook -- "send(sesión, entrega con marca)" --> Src
  View["ObjectView"] -- "<webview> partición propia" --> Web((web))
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Documento | `shared/canvas-objects.ts` | `CanvasObjectDocument` por clase, `CanvasObjectPatch`, `applyObjectPatch` (rechaza campos de otra clase; sube `version` al cambiar contenido) y `webUrl` (solo http/https). |
| Frontera con el host | `main/canvas-objects.ts` | Esquemas zod estrictos de lo que envía el renderer; `fromHostNode`, `hostCreate`, `hostImage`, `hostUpdate`; `readImageFile` acotado. |
| Escrituras | `main/workspace.ts` | `createObject`, `addImage`, `updateObject`, `removeObject`, `readImage`: en serie, comprobando que la sesión dueña existe, y publicando la foto antes de contestar. |
| IPC y navegador | `main/index.ts`, `preload/index.ts`, `shared/canvas-browser.ts` | Canales `workspace:object-*` y `workspace:open-external`; endurecimiento del `<webview>`. |
| Contrato y demo | `renderer/data/source.ts`, `renderer/data/objects.ts` | `CanvasObjectsSource` (`storage: 'host' \| 'memory'`, `liveBrowser`) y el almacén en memoria. |
| Modelo de vista | `mesa/objects/model.ts` | Puro: qué se pinta por espacio, barra, sitio de lo nuevo, miembros de un grupo, y el estado de cada entrega leído de la conversación. |
| Lógica y pintura | `mesa/objects/useCanvasObjects.tsx`, `ObjectView.tsx` | Estado optimista, crear/pegar/soltar, arrastre y tamaño, entregas, Deshacer; el marco de cada nodo y la página viva. `Mesa.tsx` solo cablea. |
| Navegador con dirección | `mesa/objects/useCanvasObjects.tsx` | `create('browser', título, url)`: la hoja Entorno abre la dirección de un servicio como navegador del lienzo ([hojas-entorno-historial.md](hojas-entorno-historial.md)). Sin `url`, nace en blanco como antes. |

## Flujos

1. **Crear.** El dock y los comandos `canvas.note`, `canvas.browser` y `canvas.group` llaman a `create`. El objeto nace en el centro de la vista sin pisar otros (o junto a su sesión), el host devuelve su id y la mesa vuela a él; la nota nace editando. `canvas.terminal` no tiene manejador: sin PTY, el dock no lo ofrece.
2. **Cambiar.** Arrastrar la cabecera mueve (un grupo desplegado se lleva los objetos y las sesiones que encierra; las sesiones las guarda `moveSessions` del layout); con el nodo enfocado, las flechas lo mueven 8 px (48 con Mayús); el asa de la esquina redimensiona. El cambio se ve al instante y viaja como patch; si el host lo rechaza, se deshace y se muestra el error.
3. **Cerrar y borrar.** «Cerrar» pone `hidden`: sale del lienzo, sigue en la barra como «(cerrado)» y elegirlo lo reabre. «Borrar» llama a `node.remove` y deja un aviso con Deshacer, que lo recrea (con id nuevo).
4. **Imagen.** Pegar en el lienzo, soltar un archivo o pegar en el campo de una sesión envía los bytes; el host los guarda en su carpeta de referencias (`reference.add`) y un `node.update` añade origen, tamaño natural y dueña. Para pintarla, el main lee el archivo cuya ruta da `reference.list`.
5. **Colgar de una sesión.** Con `@` en el campo de la sesión, soltando el objeto sobre ella o desde su menú se guarda `owner` y `via`. Un efecto escribe en la sesión `deliveryMessage(...)`, que lleva la marca `[phantom:adjunto <id> v<n>]`. El estado (pendiente, enviándose, recibida, cambió) se deduce de encontrar esa marca en los mensajes o en la cola del host; al verla se anota `delivered` en el objeto.
6. **Navegador.** Nace en blanco; al dar una dirección web se monta un `<webview>` solo con el nodo cerca y a la vista. Título, dirección e historial salen de la página; la dirección final se guarda.
7. **Grupo.** Es un marco: sus miembros son las sesiones y objetos cuyo centro cae dentro, calculados de las cajas, no de una lista guardada.

## Límites y trampas

- **Permisos.** Copiar del lienzo necesita `clipboard-sanitized-write`, que el manejador de permisos de la ventana propia concede; leer del portapapeles por la API asíncrona no está concedido (`docs/arquitectura/escritorio.md`).
- **`node.update` sustituye `data` entero.** `hostUpdate` parte del `data` que ya tenía el nodo para no borrar campos ajenos. `reference.add` no admite campos extra: por eso la imagen necesita un segundo `node.update`.
- **El host conserva solo los últimos 400 mensajes de un chat.** Por eso la entrega confirmada se anota en el objeto (`delivered`); sin eso se repetiría al reabrir.
- **Editar una nota colgada entrega la versión nueva**, lo que inicia un turno del agente (o entra en su cola). Una nota vacía no se entrega.
- **Coordenadas.** Con el host, las cajas son las del plano del host sin conversión (`plane: true`; pueden ser negativas), las mismas de las sesiones y de la app anterior: ver [layout-mesa.md](layout-mesa.md). Solo en la demo (sin layout guardado) siguen en la zona de nodos libres, recortadas a ≥ 0, y un grupo no arrastra sesiones. Los objetos que esta mesa guardó antes del 2026-12-07 se crearon en coordenadas de zona: conservan su posición entre sí, pero no respecto a las sesiones.
- **Navegador.** `will-attach-webview` exige http(s) y la partición `persist:phantom-lienzo`, y fuerza sandbox, aislamiento y sin preload ni Node; se niegan permisos, descargas, ventanas nuevas (van al navegador del sistema) y navegación a esquemas no web. No hay foto de la página cuando está lejos, ni «dormir».
- **Vistas de agente.** Un nodo `browser` con `agentTerminal` y `agentKey` es la página que abrió una sesión: el documento lleva `owner` y `agent`, y con el navegador de agentes encendido su página no vive en el nodo sino en una capa aparte ([navegador-agentes.md](navegador-agentes.md)). El renderer no puede cambiar `owner` de un navegador.
- **Comentarios** (2026-12-07): los hilos de `comment.*` del host se pintan en una capa de la mesa, no dentro del objeto (`threads` del nodo sigue vacío): ver [lienzo-seleccion-comentarios.md](lienzo-seleccion-comentarios.md). Ahí están también crear un objeto en un punto (`create(…, at)`), mover y cerrar varios (`move`, `dismiss`) y «Pegar aquí» (`pasteAt`).
- **No conectado:** comparar vistas (no hay servicios de vista previa por sesión: `CompareNode` no se monta), «Preguntar» sobre un objeto, ver una imagen a tamaño real y la terminal (sin PTY). Los hilos van vacíos; las acciones sin conectar no simulan éxito.
- **Espacios.** El objeto guarda `spaceId` y se filtra por el espacio activo (`useLayout`). Sin `spaceId`, o con el de un espacio que ya no existe, es del principal. Se pasa a otro espacio desde su menú contextual o la barra de la selección (`nodes-space`).

## Cómo verificarlo

```sh
node --test apps/desktop/test/canvas-objects.test.mjs
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm exec -w phantom-desktop -- playwright test objects.spec.mjs
```

La E2E (tras `npm run build -w phantom-desktop`) crea nota, imagen pegada, grupo y navegador contra el host real, comprueba las preferencias del `<webview>`, mueve la nota, reinicia host y app y exige que todo siga ahí. Colgar de una sesión, redimensionar y Deshacer solo tienen prueba de modelo.
