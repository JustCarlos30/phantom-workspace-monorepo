# Empaquetar e instalar Phantom Workspace (escritorio)

Nada de esto lo ejecuta el repo por su cuenta: cada paso es tuyo. Arquitectura: `docs/arquitectura/escritorio.md`. Decisiones: `docs/adr/0018-escritorio-bandeja-y-host-como-servicio.md`.

## 1. Generar el paquete

```sh
npm ci
npm run package -w phantom-desktop
```

Queda en `apps/desktop/dist/Phantom Workspace-linux-x64/` (unos 280 MB, ignorado por Git):

- `phantom-desktop`: el ejecutable.
- `BUILD.json`: versión, Electron, commit y si había cambios sin commit.
- `phantom-desktop.desktop`: entrada de escritorio con las rutas de ese paquete.

Opciones: `-- --skip-build` (reutiliza `out/`), `-- --platform darwin --arch arm64` (macOS, **sin probar**; para el icono hace falta `apps/desktop/build/icon.icns`).

## 2. Lanzarlo

```sh
apps/desktop/packaging/launch.sh              # el paquete si existe; si no, el build local
apps/desktop/packaging/launch.sh ~/mi-proyecto
```

Si ya está abierta, la segunda invocación enfoca la ventana y abre la carpeta. Cerrar la ventana la deja en la bandeja; «Salir» (menú, bandeja o Ctrl+Q) la cierra.

## 3. Ponerla en el lanzador (opcional)

```sh
apps/desktop/packaging/install-desktop.sh            # copia la entrada a ~/.local/share/applications
apps/desktop/packaging/install-desktop.sh --remove
```

La entrada apunta al paquete dentro del checkout: si mueves o borras el checkout, vuelve a generarlo e instalarla. No pisa la entrada de la app anterior (`phantom-workspace.desktop`).

## 4. El host como servicio de usuario (ADR 0018 §3, propuesta)

Sin host no hay proyecto ni sesiones, y la app no lo lanza. Para que el botón «Iniciar host» exista:

```sh
# Ver la unidad sin escribir nada:
apps/desktop/packaging/install-host-service.sh ~/Carlos_World/phantom-workspace --print
# Instalarla (añade --enable para que arranque al iniciar sesión):
apps/desktop/packaging/install-host-service.sh ~/Carlos_World/phantom-workspace
systemctl --user start phantom-workspace-host.service
# Quitarla (para el host y sus sesiones):
apps/desktop/packaging/install-host-service.sh --remove
```

- La unidad guarda el `PATH` de la terminal desde la que la instalas: el host lo necesita para encontrar `claude`, `codex` y `opencode`. Si cambias de gestor de versiones, reinstálala.
- Parar la unidad (`systemctl --user stop …`) cierra el host **y todas sus sesiones y terminales**.
- Si hoy el host corre como unidad transitoria con ese mismo nombre (`systemd-run --user`), el archivo instalado se usa a partir del siguiente arranque.
- Registro: `journalctl --user -u phantom-workspace-host.service -f`.

## Variables

| Variable | Para qué |
| --- | --- |
| `PHANTOM_DESKTOP_DATA` | Perfil de Electron aparte (otra instancia única). |
| `PHANTOM_DESKTOP_SHELL` | `off`: sin bandeja ni notificaciones, cerrar sale. `test`: se anotan en vez de mostrarse. |
| `PHANTOM_HOST_SOCKET`, `PHANTOM_WORKSPACE_HOME` | Socket del host (ver `docs/arquitectura/sesiones-host.md`). |
| `PHANTOM_WORKSPACE` | Carpeta inicial si la invocación no trae una. |
