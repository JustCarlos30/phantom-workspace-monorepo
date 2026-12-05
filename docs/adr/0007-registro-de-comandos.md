# ADR 0007: Registro de comandos de la mesa

- **Fecha:** 2026-12-03
- **Estado:** Aceptada (alpha)

## Contexto

El dock pasa a ser el centro de mandos de la mesa: pedir a un agente, crear en el lienzo e ir a algo. Hasta ahora cada instrumento inventaba sus acciones: el dock con `onInbox`, `onSearch` y `onNewSession`, y la barra de sesiones con su propia lista de acciones por fila. El nombre, el icono y el atajo de una misma acción podían divergir entre instrumentos, menús y tooltips.

## Decisión

- **Un registro puro** en `packages/ui/src/patterns/mesa/commands.ts`: cada comando tiene id (`session.new`, `view.fit`), nombre, icono, atajo, superficies donde aparece (`dock`, `row-menu`) y una condición `when` sobre el contexto. Solo importa tipos. Una superficie nueva (la paleta, las herramientas) se añade cuando exista quien la pinte.
- **Lo que hace cada comando lo pone quien monta la mesa** con `CommandProvider handlers={…}`. Un comando sin manejador no se ofrece. Los instrumentos emiten ids: el dock con `onCommand`, la barra de sesiones con `onSessionAction`; sin callback, los ejecuta el registro montado (`useRunCommand`).
- **Atajos en un solo sitio.** `CommandProvider` escucha el teclado una vez. El teclado es de la terminal: dentro de `[data-keys="terminal"]` no escucha nada, y los atajos sin modificador no valen escribiendo en un campo. Secuencias de dos pasos («G, N») con un segundo de margen. La vista del lienzo no entra en el registro: sus teclas (`+`, `−`, `1`, `0`) son del lienzo con foco y la barra superior solo las enseña (`onViewAction`).
- **Sin conflictos, comprobado por el typecheck.** Dos comandos no comparten atajo ni uno es el primer paso de la secuencia de otro; si pasa, `tsc` falla nombrando el comando.

## Consecuencias

- Un comando nuevo se añade en `commands.ts` y aparece con el mismo nombre, icono y atajo en todas sus superficies.
- Los instrumentos leen el registro con `commandsFor(superficie, contexto)` o `commandOf(id)`.
- Toda vista que aloje una terminal debe marcar su raíz con `data-keys="terminal"`.

## Adenda (2026-12-03): Phantom

- **Superficie `composer`.** La lista de `/` del campo de Phantom (`Composer`). Es también el vocabulario de Phantom: sus pasos en la mesa son ids del registro, con el mismo nombre e icono.
- **`confirm`.** Un comando que destruye o corta (`session.stop`, `session.archive`) lleva `confirm: true`: Phantom no lo ejecuta sin tu aprobación en el paso. *Sustituido por `autonomy` (ADR 0008): `confirm: true` es `autonomy: 'ask'`.*
- **`voice.toggle` (V).** Hablar con Phantom. No pertenece a ninguna superficie: lo pinta Titi (su etiqueta y su atajo salen del registro) y el campo enseña la tecla.
- **Comandos de crear en el lienzo:** `canvas.terminal` (T), `canvas.browser` (B), `canvas.note` (N).
