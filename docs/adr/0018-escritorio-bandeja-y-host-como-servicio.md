# ADR 0018: App de escritorio: vive en la bandeja, y el host arranca como servicio de usuario

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos. Lo implementado en la rama `feat/escritorio` sigue esta propuesta; §3 (el servicio) no está instalado en ninguna máquina.
- **Relacionados:** ADR 0009 (opción A: la app habla con el host actual), ADR 0010 §2 (cada proceso tiene dueño; «el host muere con la app o corre como servicio de usuario»), ADR 0008 (niveles de aviso), ADR 0016 (avisos de todos los proyectos)

## Contexto

`apps/desktop` era una ventana de Electron sin empaquetar: versión 0.0.0, sin instancia única, menú, bandeja ni notificaciones; cerrar la última ventana salía; Chromium concedía cualquier permiso (micrófono, cámara, ubicación) porque no había manejador.

Además, **sin la app anterior abierta no hay host**. La app anterior lo lanzaba `detached` + `unref()` (`desktop/host-client.mjs`), que es justo la causa 2 del ADR 0010: un proceso sin dueño que sobrevive a quien lo creó. La app nueva no puede repetirlo (decisión vigente: no lanza un daemon detached).

Hallazgo del 2026-12-07 en la máquina de Carlos: el host ya corre como **unidad transitoria de usuario** `phantom-workspace-host.service` («Host compartido Phantom Workspace», `systemd-run --user`). El dueño ya es systemd; falta que la unidad sea permanente y que la app sepa pedirla.

## Decisión propuesta

### 1. Cerrar la ventana no es salir, si hay bandeja

- Con bandeja (o en macOS), cerrar la ventana la **oculta**: la app sigue leyendo avisos y notifica. «Salir» (menú, bandeja, Ctrl+Q) cierra la app y todo lo suyo.
- Sin bandeja (el escritorio no la da, o la E2E la apaga), cerrar la última ventana **sale**, como hasta ahora: no queda una app viva sin forma de verla.
- Una segunda invocación no abre otra app: enfoca la ventana de la primera y, si trae una carpeta, la abre como proyecto.
- Esto no contradice «todo muere con la app» (ADR 0010 §2): la app no deja nada vivo al salir; lo que cambia es que cerrar la ventana ya no es salir.

### 2. Qué notifica el sistema

- La bandeja y la insignia cuentan **todo** lo que espera a Carlos («N te necesitan»), en todos los proyectos.
- La notificación del sistema salta solo por lo que **interrumpe** (permiso, pregunta, bloqueo; nivel `interrupt` del ADR 0008) y solo si la ventana no está visible y enfocada. Lo que espera sin interrumpir (revisiones, tareas del feed) se cuenta pero no salta. Es lo mismo que hacía la app anterior: «solo se avisa de lo que requiere a la persona».
- Un aviso salta una vez; vuelve a saltar si la misma sesión pide otra cosa. Un corte del host no repite lo ya avisado.
- «No molestar» quita las notificaciones, no la cuenta. La preferencia (y el sonido) la da Ajustes por una función inyectable; mientras no esté conectado: avisa y suena.

### 3. El host es un servicio de usuario de systemd

- Unidad `phantom-workspace-host.service` (el nombre que ya usa la transitoria), instalada por Carlos con `apps/desktop/packaging/install-host-service.sh <checkout-del-host>`. Corre `node host/server.mjs --data %S/phantom-workspace` con el `PATH` de su sesión, `Restart=on-failure` y `KillMode=control-group`: parar la unidad cierra el host y todo lo que lanzó.
- La app **no lanza el host**. Si la unidad está instalada y el host no responde, el aviso de host apagado ofrece «Iniciar host», que ejecuta `systemctl --user start phantom-workspace-host.service`. El proceso es de systemd, no de la app. Sin unidad, el botón no existe.
- El botón no da nada por hecho: si systemd falla, se dice su mensaje; la conexión llega por el reintento normal del socket.
- macOS: sin preparar. El equivalente es un `LaunchAgent`; se decide cuando haya Mac donde probarlo.

### 4. Permisos de Chromium

La sesión de la ventana propia concede solo lo que la app usa: micrófono (dictado) y escribir en el portapapeles, y solo al marco principal. Todo lo demás se deniega, incluidos cámara, captura de pantalla, ubicación, avisos web y dispositivos. La partición del navegador del lienzo sigue denegándolo todo.

### 5. Empaquetado

`npm run package -w phantom-desktop` genera un directorio desempaquetado en `apps/desktop/dist/` con `@electron/packager`. No instala nada: la entrada de escritorio queda junto al paquete y la instala quien quiera (`packaging/install-desktop.sh`). El paquete conserva el nombre `phantom-desktop`, así que comparte perfil e instancia única con la app en desarrollo.

## Por qué no las otras opciones

- **Que la app lance el host (detached o hijo):** detached repite el problema del ADR 0010; como hijo, salir de la app mataría las sesiones de todos los clientes del host.
- **Activación por socket de systemd (`.socket`):** arrancaría el host al primer intento de conexión, sin botón. Exige que el host acepte el socket heredado (`LISTEN_FDS`); hoy crea el suyo. Es el paso siguiente natural si se toca el host.
- **`systemd-run` desde la app (unidad transitoria):** no deja proceso detached, pero la app tendría que conocer la ruta del host, su Node y su entorno. Con la unidad instalada, eso lo decide Carlos una vez.
- **AppImage:** hace falta `appimagetool`/`mksquashfs`, que no están en la máquina y no se instalan sin permiso. El directorio desempaquetado da lo mismo para un solo equipo.

## Consecuencias

- Una app en la bandeja sigue ocupando memoria con la ventana cerrada (medirlo con `research/experimentos/censo.mjs` antes de darlo por bueno).
- En un escritorio sin bandeja visible (Hyprland sin módulo `tray`), la ventana oculta se recupera volviendo a lanzar la app.
- `MemoryMax` no se pone en la unidad del host: su cgroup incluye todas las sesiones. Los topes por sesión son del ADR 0010 §2, pendiente en el host.

## Decisiones abiertas para Carlos

1. ¿Cerrar oculta (propuesta) o cerrar sale siempre? **Recomendación:** oculta; es lo que permite avisar sin la ventana.
2. ¿Notificar también las revisiones (`waits`)? **Recomendación:** no; ya cuentan en la bandeja.
3. ¿Instalar la unidad del host con `--enable` (arranca al iniciar sesión)? **Recomendación:** sí, cuando se retire la app anterior; mientras conviven, basta con el botón.
