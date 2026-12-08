---
sources: [apps/desktop/src/main/shell, apps/desktop/src/shared/shell.ts, apps/desktop/src/renderer/mesa/shell.tsx, apps/desktop/src/main/index.ts, apps/desktop/src/preload/index.ts, apps/desktop/scripts/package.mjs, apps/desktop/packaging, apps/desktop/test/shell.test.mjs, apps/desktop/e2e/shell.spec.mjs]
---
# Shell de escritorio: instancia única, menú, bandeja, avisos, permisos y paquete

<!-- 2026-12-07: `main/index.ts` y `preload/index.ts` ganaron los comentarios del lienzo, «Pegar aquí» y los controles de espacios (lienzo-seleccion-comentarios.md); lo que este documento explica no cambió. -->
<!-- 2026-12-07 (rendimiento): `main/index.ts` y `preload/index.ts` cambiaron el canal de la foto del host (`workspace:delta`); el shell no cambió. Detalle y mediciones en sesiones-host.md. -->

## Qué es

Lo que hace de la ventana una app de escritorio. Vive en `apps/desktop/src/main/shell/`; `main/index.ts` solo lo engancha (crea el shell, le pasa cada ventana y cada foto de avisos, y le deja decidir qué pasa al cerrar). Las decisiones están en el ADR 0018 (propuesta).

## Diagrama

```mermaid
flowchart LR
  Attention[AttentionController] -- "AttentionSnapshot" --> Shell[shell/index.ts]
  Shell -- "arrivals + planNotice" --> Notice[Notificación del sistema]
  Shell -- "needCount + trayMenu" --> Tray[Bandeja e insignia]
  Notice -- "clic: itemId" --> Shell
  Tray -- "clic: itemId" --> Shell
  Shell -- "IPC shell:open-attention" --> Renderer[useShellNavigation → desk.onAlert]
  Second[Segunda invocación] -- "argv, cwd" --> Shell
  Shell -- "openFolder(ruta)" --> Workspace[WorkspaceController]
  Renderer -- "IPC shell:host-start" --> Shell
  Shell -- "systemctl --user start" --> Systemd[phantom-workspace-host.service]
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Ensamblaje | `main/shell/index.ts` | `startShell`: candado de instancia única, menú, bandeja, notificaciones, insignia, cerrar vs. salir y los IPC `shell:*`. Lo único que toca Electron. |
| Qué se avisa | `main/shell/notice.ts` | Puro. `needCount`/`needLabel` (cuenta de la bandeja), `arrivals` (qué pasó a necesitar a Carlos desde la foto anterior), `planNotice` (la notificación, según foco y preferencias), `shellPreferences` (de los avisos de Ajustes a `ShellPreferences`) y `watched` (fuera lo de las sesiones sin vigilar). |
| Menús | `main/shell/menu.ts` | Puro. Plantillas del menú de la app y del de la bandeja; las acciones llegan inyectadas. |
| Invocación | `main/shell/instance.ts` | Puro. `folderFromArgv`: la carpeta que trae una invocación (primera o segunda instancia). |
| Permisos | `main/shell/permissions.ts` | `permissionAllowed` (puro) y `guardPermissions`: solo micrófono y escritura al portapapeles, para el marco principal de una ventana propia. |
| Servicio del host | `main/shell/host-service.ts` | `hostService` (¿está instalada la unidad?) y `startHostService` (`systemctl --user start`). Nunca lanza el host. |
| Contrato IPC | `shared/shell.ts`, `preload/index.ts` (`phantom.shell`) | `info`, `onOpenAttention`, `takeOpenAttention`, `hostService`, `startHost`. |
| Renderer | `renderer/mesa/shell.tsx` | `useShellNavigation` (lleva la mesa al aviso elegido) y `useHostStart` (botón «Iniciar host» del aviso de host apagado). |
| Paquete | `scripts/package.mjs`, `packaging/` | Directorio desempaquetado, entrada de escritorio, lanzador, unidad de systemd del host y sus instaladores. Instructivo: `apps/desktop/packaging/README.md`. |

## Flujos

1. **Arranque.** `startShell` pide el candado antes de `ready`. Si ya hay otra instancia, esta sale sin crear nada (`desktop.primary === false`). La primera abre la carpeta de su invocación, o `PHANTOM_WORKSPACE`, o la carpeta actual.
2. **Segunda invocación.** `second-instance` trae `argv` y `cwd`: con carpeta existente se abre como proyecto; sin ella solo se muestra y enfoca la ventana.
3. **Cerrar y salir.** Con bandeja (o en macOS) cerrar la ventana la oculta. «Salir» del menú o de la bandeja y Ctrl+Q salen. Sin bandeja, cerrar la última ventana sale.
4. **Avisos.** Cada `AttentionSnapshot` pasa por `arrivals`: solo cuenta lo que interrumpe y cuya petición no se había avisado. `planNotice` no devuelve nada con la ventana visible y enfocada, en «no molestar» o con «aviso del sistema» apagado, y descarta lo que llega de una sesión sin vigilar (`notices.muted` del perfil, por id de nodo); uno → una notificación; varios → una que los resume. La bandeja y la insignia cuentan todos los avisos, también los de sesiones sin vigilar. Una notificación cuyo aviso se resolvió se retira.
5. **Clic en un aviso** (notificación o fila de la bandeja). El shell muestra la ventana y envía `shell:open-attention` con el id del aviso; si la ventana aún carga, lo guarda y el renderer lo recoge con `shell:take-open`. `useShellNavigation` llama al mismo `onAlert` de la isla: cambia de proyecto si hace falta y vuela a la sesión. Si el aviso no aparece en 10 s, el destino caduca.
6. **Permisos.** `guardPermissions` instala los manejadores de petición, comprobación y dispositivos en la sesión por defecto. `media` solo se concede si todos los tipos pedidos son `audio`.
7. **Iniciar host.** Con el host apagado, el renderer pregunta `shell:host-service`. Si la unidad está cargada, el aviso muestra «Iniciar host», que pide `systemctl --user start`. El error de systemd se enseña tal cual; la conexión llega por el reintento del socket (`HostRpc`).
8. **Paquete.** `npm run package -w phantom-desktop`: compila, vuelve a empaquetar el main con `zod` y el contrato puro del harness dentro (el paquete no lleva `node_modules`), y `@electron/packager` lo envuelve con el Electron instalado en `dist/Phantom Workspace-<plataforma>-<arch>/`. Escribe `BUILD.json` y, en Linux, `phantom-desktop.desktop` con las rutas de ese paquete.

## Límites y trampas

- **`PHANTOM_DESKTOP_SHELL`:** `off` apaga bandeja y notificaciones y hace que cerrar la última ventana salga; lo pone `e2e/fixture.mjs` para que la E2E no toque el escritorio de quien la corre. `test` las anota en `globalThis.__phantomShell` en vez de mostrarlas. Sin la variable, todo es real.
- **La versión solo es la de la app si Electron arranca con la carpeta** (`electron apps/desktop`) o empaquetado. Con la ruta del archivo (`electron out/main/index.js`, como lanzan las otras E2E) `app.getVersion()` devuelve la de Electron.
- **El paquete y el modo desarrollo comparten perfil** (`~/.config/phantom-desktop`) y, por tanto, el candado: con uno abierto, lanzar el otro solo enfoca el primero. Un `PHANTOM_DESKTOP_DATA` distinto los separa.
- **Bandeja en Linux:** el menú no se actualiza solo; se vuelve a construir cuando cambia la cuenta. En un escritorio sin bandeja visible la ventana oculta se recupera lanzando la app otra vez. El clic sobre el icono no llega en todos los escritorios: «Abrir Phantom Workspace» está en el menú.
- **La insignia** (`app.setBadgeCount`) solo existe en macOS y en lanzadores Unity; en el resto no hace nada.
- **Sin probar:** macOS entero (paquete, `.icns`, bandeja, permisos del sistema); que la notificación real se pinte y que su clic enfoque la ventana en Wayland (el compositor puede negarlo); el botón «Iniciar host» contra una unidad instalada. En la E2E el aviso se inyecta: el doble del proveedor no pide permisos.
- **AppImage:** no se genera (faltan `appimagetool` y `mksquashfs`).

## Cómo verificarlo

```sh
node --test apps/desktop/test/shell.test.mjs
PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npm run test:e2e
# La misma E2E contra el paquete:
npm run package -w phantom-desktop
cd apps/desktop && PHANTOM_E2E_APP="$PWD/dist/Phantom Workspace-linux-x64/phantom-desktop" PHANTOM_E2E_HOST_ROOT=/ruta/al/checkout-del-host npx playwright test e2e/shell.spec.mjs
```
