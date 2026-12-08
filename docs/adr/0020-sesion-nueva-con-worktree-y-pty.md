# ADR 0020: Toda sesión nueva nace con copia propia, y eso hoy cuesta un PTY

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos en los puntos 2 y 4. Lo implementado en la rama `feat/sesion-worktree` la sigue.
- **Relacionados:** ADR 0009 (opción A: la app habla con el host actual), ADR 0010 (dueños de procesos), ADR 0017 §4 (deja esta decisión abierta)

## Contexto

En la app anterior cada sesión trabajaba en su propio worktree y su propia rama. La app nueva solo creaba el nodo: sus sesiones corrían en la carpeta del proyecto, sobre la rama base, se pisaban entre sí y no tenían rama que incorporar. Leído en el host (`host/server.mjs`, `host/terminals.mjs`, `host/worktrees.mjs`, commit 9a1dab9):

- El worktree y la rama `phantom/terminal-<nodo>` solo los crea `terminal.create`, que además lanza una shell (PTY). No hay orden que reserve la copia sin proceso.
- La instalación de dependencias de la copia (`terminal.setup`) la lanza ese mismo `terminal.create`, y se cancela si el PTY muere antes de que termine. `terminal.setup.retry` exige el PTY en marcha.
- `node.remove` se rechaza con el PTY en marcha; `terminal.close` lo termina, quita el nodo y retira la copia si no se pierde nada.

Cómo quedó: [sesion-worktree.md](../arquitectura/sesion-worktree.md).

## Decisiones

1. **Toda sesión nueva nace con copia y rama propias.** `createSession` pide `node.create` y después `terminal.create` en ese nodo, igual que la app anterior, y espera a que conteste antes de entregar la sesión. Hecho.

2. **Se acepta una shell viva por sesión mientras el host no ofrezca otra cosa.** Medido el 2026-12-07: una shell por sesión (7,5 MB `bash`, 12 MB `fish`), 0,85 MB más en el host, y 31 ms de mediana al crear. No se termina la shell al acabar la instalación. Ahorraría el proceso, pero es un camino que la app anterior nunca recorrió: reintentar una instalación exigiría relanzarla, y la cola de incorporaciones busca a la sesión por su registro de terminal (`merge.submit`), que el host solo conserva para las 100 últimas terminadas; no se comprobó que funcione con el PTY terminado. **Pendiente de confirmar.**

3. **Si el host no puede dar la copia, la sesión se crea igual y lo dice.** Trabaja en la carpeta del proyecto, como hacía la app anterior ante el mismo fallo; el nodo lleva una banda con el motivo y «Reintentar». No se borra la sesión ni se esconde el fallo. Hecho.

4. **Cuando el host se traiga a este repo, pedirle una orden que reserve la copia sin PTY** (`worktree.reserve` o `node.create` con esa opción) y que instale dependencias sin depender de una shell. Con ella desaparece el punto 2. **Pendiente de decidir**; no se toca el host desde esta rama.

5. **Cerrar una sesión usa `terminal.close`.** Es la única orden del host que funciona con el PTY en marcha, y ya protege el trabajo: no retira una copia con cambios ni una rama sin incorporar. Hecho.

## Consecuencias

- «Incorporar» se ofrece a las sesiones creadas en esta app. Las anteriores siguen sin copia.
- Cada sesión abierta suma un proceso en el host aunque nadie use su shell. Con decenas de sesiones son decenas de shells; el host admite 100 PTY a la vez y la sesión 101 se crearía sin copia (con su banda de fallo).
- Tras reiniciar el host las shells no vuelven y nada las relanza: las sesiones siguen trabajando en su copia (comprobado en la E2E: el recorrido reinicia el host con una sesión abierta y sigue). Sin comprobar: pedir sitio en la cola de incorporaciones desde una sesión cuyo PTY ya no corre. La cola nace apagada (ADR 0017 §2), así que hoy no afecta.
- Importar un respaldo (Ajustes → Datos) exige cerrar antes las sesiones abiertas: el host no importa con ningún PTY vivo. La ventana lo dice; antes solo pasaba con terminales.
- Una sesión cerrada con cambios sin incorporar deja su copia y su rama en disco, y la app aún no lo avisa.
- Las tareas del harness registradas desde una copia se ven en la mesa sin cambios: el harness las agrupa por proyecto Git, no por carpeta.
