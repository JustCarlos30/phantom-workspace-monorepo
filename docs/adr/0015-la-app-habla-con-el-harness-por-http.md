# ADR 0015: La app habla con el harness por su servidor MCP HTTP

- **Fecha:** 2026-12-07
- **Estado:** Aceptada (Carlos, 2026-12-07: «va dale»)
- **Relacionados:** ADR 0009 (la app nace aquí; resuelve la parte del harness de su §1), ADR 0010 (dueños de procesos)

## Contexto

La mesa tenía datos de demostración. Para conectarla al harness había dos caminos: importar el harness en el proceso main de Electron o hablarle al servidor `phantom mcp --http` que ya corre como servicio de systemd de usuario (127.0.0.1:47817, token Bearer).

Lo medido el 2026-12-07:

- Con el Node de Electron 45 (24.23) fallaban 58 de 990 pruebas del harness: `process.execPath` es el binario de Electron, no un Node.
- El main se compila a CommonJS y el harness es ESM y resuelve archivos con `import.meta.url`: empaquetarlo rompe sus rutas.
- El harness es síncrono (`node:sqlite`, `git` con `execFileSync`): `board` tarda ~176 ms con 10 000 corridas y congelaría la interfaz.
- Con varios escritores aparecía `database is locked` (git dentro de la transacción) y las lecturas de Knowledge tomaban el lock de escritura.

## Decisión

1. **La app no carga el harness.** El main es un cliente MCP por HTTP del servidor de la instancia. Lee la URL y el token de `<data>/mcp-http.json` y `<data>/mcp-http.token`; el token nunca llega al renderer.
2. **Primero solo lectura:** tareas (`tasks list`, `tasks show detail:"full"`) y actividad en vivo (`events/poll` con cursor). Las acciones (`cancel`, `amend`, `recover`) vendrán después por el mismo camino.
3. **El vocabulario de la UI es el del harness**: los 9 estados de tarea, las causas de `classifyBlock`, `goal`, `parentTaskId`, `tokensSpent`. Lo que el harness no tiene (sesiones, espacios, revisión, integración) se marca como estado local de la UI y no se inventa como dato del harness.
4. **La mesa solo habla con `MesaSource`**: conectar otra pieza es cambiar `renderer/data/`, no `Mesa.tsx`.
5. **El harness se ajustó para una lectora en vivo (0.10.0)**: `create()` sin git dentro del lock, reintento ante `SQLITE_BUSY`, `busy_timeout` también en `readOnly`, índice `events(task_id, seq)`, lecturas de Knowledge sin lock, `controller` en tareas vivas y `PHANTOM_NODE` en lugar de `process.execPath`.

## Consecuencias

- Si el servicio no corre, la app muestra «Harness apagado» y reintenta; no hay datos de respaldo.
- Una tarea cuyo controlador murió sigue `running` en el registro hasta `phantom recover`; la app lo muestra a partir de `controller`.
- Cambiar el servidor HTTP o la herramienta `tasks` afecta a la app: se documenta en [docs/arquitectura/conexion-app-harness.md](../arquitectura/conexion-app-harness.md).
- Sigue abierto (ADR 0009 §1): quién es dueño de las sesiones y terminales (host actual o host traído a este repo).
