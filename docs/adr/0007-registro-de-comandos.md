# ADR 0007: Registro de comandos de la mesa

- **Fecha:** 2026-12-03
- **Estado:** Aceptada (alpha)

## Contexto

El dock pasa a ser el centro de mandos de la mesa: pedir a un agente, crear en el lienzo e ir a algo. Hasta ahora cada instrumento inventaba sus acciones: el dock con `onInbox`, `onSearch` y `onNewSession`, y la barra de sesiones con su propia lista de acciones por fila. El nombre, el icono y el atajo de una misma acción podían divergir entre el dock, los menús, los tooltips y la futura paleta (Ctrl K).

## Decisión

- **Un registro puro** en `src/patterns/mesa/commands.ts`: cada comando tiene id (`session.new`, `view.fit`), nombre, icono, atajo, grupo, superficies donde aparece (`dock`, `palette`, `row-menu`) y una condición `when` sobre el contexto. Solo importa tipos: se lee y se prueba sin React.
- **Lo que hace cada comando lo pone quien monta la mesa** con `CommandProvider handlers={…}`. Un comando sin manejador no se ofrece. Los patrones emiten ids: el dock con `onCommand`, la barra con `onSessionAction` o, si no lo hay, el registro montado.
- **Atajos en un solo sitio.** `CommandProvider` escucha el teclado una vez. El teclado es de la terminal: dentro de `[data-keys="terminal"]` no escucha nada, y los atajos sin modificador no valen escribiendo en un campo. Secuencias de dos pasos («G, N») con un segundo de margen.
- **Sin conflictos.** `findShortcutConflicts()` debe devolver una lista vacía: dos comandos no comparten atajo ni uno es el comienzo de la secuencia de otro.

## Consecuencias

- Un comando nuevo se añade en `commands.ts` y aparece con el mismo nombre, icono y atajo en todas sus superficies.
- La paleta (Ctrl K) y las herramientas del dock leen el registro con `commandsFor(superficie, contexto)`.
- Toda vista que aloje una terminal debe marcar su raíz con `data-keys="terminal"`.
