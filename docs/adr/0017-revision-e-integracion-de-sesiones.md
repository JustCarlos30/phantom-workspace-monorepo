# ADR 0017: Revisión e integración de sesiones: Git es del host

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos en los puntos 2 y 4. Lo implementado en la rama `feat/revision-integracion` la sigue.
- **Relacionados:** ADR 0009 (opción A: la app habla con el host actual), ADR 0016 (coordinador: orden `review.open`)

## Contexto

La hoja de revisión estaba montada pero sin datos reales. El host actual ya tiene lectura de cambios (`repo.changes`, `repo.diff`), acciones sobre ramas (`branch.commit`, `branch.integrate`) y una cola de incorporaciones (`merge.*`). Detalle de cómo funciona hoy: [revision-sesiones.md](../arquitectura/revision-sesiones.md).

## Decisiones

1. **La app no ejecuta Git ni toca archivos del proyecto.** Cada decisión de la revisión se traduce al RPC público del host, que es el dueño de worktrees y ramas (ADR 0009, opción A). Hecho.

2. **Integrar usa la cola del host solo si el proyecto ya la tiene activa; si no, `branch.integrate`.** Leyendo el host: la cola nace apagada, activarla instala hooks en el `.git` del proyecto y restringe a cada terminal a su rama, y sin «integrar sola» ni sesión orquestadora nadie la vacía. Activarla desde un botón «Incorporar» cambiaría el repositorio de Carlos sin pedírselo. `branch.integrate` comparte el cerrojo de la cola (una integración a la vez), corre las pruebas del proyecto, deshace el merge si fallan y lo aborta si hay conflicto; nunca fuerza. Hecho así; **pendiente de confirmar** que es lo que se quiere por defecto.

3. **Descartar se hace con `repo.file.read` + `repo.file.write`.** El host no tiene orden para descartar. Deshacer el trozo sobre el contenido actual y guardarlo con el hash leído mantiene la garantía del host (rechaza si el archivo cambió). Coste aceptado: solo archivos de texto modificados; nuevos, borrados, renombrados y binarios se le piden a la sesión. Una orden `repo.discard` en el host lo cubriría entero cuando el host se traiga a este repo.

4. **Qué es «los cambios de una sesión» depende de si tiene copia propia, y hoy las sesiones nuevas no la tienen.** El host solo crea worktree y rama al abrir una terminal para el nodo (`terminal.create`); la app anterior lo hacía siempre, esta app solo crea el nodo. Resultado: una sesión creada aquí trabaja en la carpeta del proyecto, sobre la rama base, y no hay rama que integrar; se le atribuyen los archivos que su conversación editó. **Decisión pendiente de Carlos:** dar copia propia a toda sesión nueva. Recomendación: sí, pero junto con la terminal real, porque implica (a) abrir un PTY por sesión en el host o pedirle una orden que reserve worktree sin PTY, y (b) que las tareas que la sesión registre lleven como `workspace` su worktree, cosa que la mesa hoy no lista (lee las tareas de la carpeta del proyecto). **Seguimiento (2026-12-07):** hecho en la rama `feat/sesion-worktree` y propuesto en el [ADR 0020](0020-sesion-nueva-con-worktree-y-pty.md); la sospecha (b) resultó falsa: el harness lista por proyecto Git y esas tareas sí se ven.

5. **Los ajustes de Git (cola, integrar sola, comando de pruebas) no entran en la ventana de Ajustes.** `SettingsValues.git` ya dice que protegen `main` y no son preferencias. Queda el puente IPC (`review:git-settings`, `review:configure-git`) para la hoja de Git del proyecto.

## Consecuencias

- La revisión funciona igual para Claude, Codex y OpenCode: sale de Git, no de la conversación. La atribución por herramientas (sesiones sin copia propia) sí depende de lo que el proveedor reporte.
- Integrar puede tardar lo que tarden las pruebas: la orden al host espera hasta 16 minutos y la sesión se ve «En cola» mientras tanto.
