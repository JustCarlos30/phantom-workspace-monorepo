# ADR 0007: Registro de comandos de la mesa

- **Fecha:** 2026-12-03
- **Estado:** Aceptada (alpha)

## Contexto

El dock pasa a ser el centro de mandos de la mesa: pedir a un agente, crear en el lienzo e ir a algo. Hasta ahora cada instrumento inventaba sus acciones: el dock con `onInbox`, `onSearch` y `onNewSession`, la barra superior con `onZoomIn`, `onZoomOut` y `onFit`, y la barra de sesiones con su propia lista de acciones por fila. El nombre, el icono y el atajo de una misma acción podían divergir entre instrumentos, menús y tooltips.

## Decisión

- **Un registro puro** en `src/patterns/mesa/commands.ts`: cada comando tiene id (`session.new`, `view.fit`), nombre, icono, atajo, superficies donde aparece (`dock`, `top-bar`, `row-menu`) y una condición `when` sobre el contexto. Solo importa tipos. Una superficie nueva (la paleta, las herramientas) se añade cuando exista quien la pinte.
- **Lo que hace cada comando lo pone quien monta la mesa** con `CommandProvider handlers={…}`. Un comando sin manejador no se ofrece. Los instrumentos emiten ids: el dock y la barra superior con `onCommand`, la barra de sesiones con `onSessionAction`; sin callback, los ejecuta el registro montado (`useRunCommand`).
- **Atajos en un solo sitio.** `CommandProvider` escucha el teclado una vez. El teclado es de la terminal: dentro de `[data-keys="terminal"]` no escucha nada, y los atajos sin modificador no valen escribiendo en un campo. Secuencias de dos pasos («G, N») con un segundo de margen. Los comandos de la vista usan las teclas del lienzo (`-`, `+`, `1`); con el foco en el lienzo las atiende él y el provider no las repite.
- **Sin conflictos, comprobado por el typecheck.** Dos comandos no comparten atajo ni uno es el primer paso de la secuencia de otro; si pasa, `tsc` falla nombrando el comando.

## Consecuencias

- Un comando nuevo se añade en `commands.ts` y aparece con el mismo nombre, icono y atajo en todas sus superficies.
- Los instrumentos leen el registro con `commandsFor(superficie, contexto)` o `commandOf(id)`.
- Toda vista que aloje una terminal debe marcar su raíz con `data-keys="terminal"`.
