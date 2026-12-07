# ADR 0009: La app nace aquí

- **Fecha:** 2026-12-04
- **Estado:** Decidida por Carlos: la dirección (2026-12-04) y la arquitectura, opción A (2026-12-07).

## Contexto

`phantom-workspace` es grande, tiene mucho alcance y Carlos tuvo demasiados problemas con ella. Su `main` no se mueve desde el 2026-12-02. Mientras tanto, este repo dibujó todo el inventario (`docs/INVENTARIO.md`, §8). Faltaba decidir cómo llegaba el sistema de diseño a la app, y no había camino: el paquete es privado y no tiene `exports`, y la app está en JSX con Vite 7.

## Decisión

- **Este repo pasa de sistema de diseño a base de la app nueva.** Carlos (2026-12-04): «quiero traer todo lo de allá para acá; quiero algo más funcional para mí y de ahí partir».
- **No se migra la app vieja al sistema de diseño.** Lo que Carlos usa se trae pieza a pieza y se construye con los componentes de aquí. La app vieja sigue viva hasta que exista su sustituto.
- **Los huecos de la app vieja se cierran al construir, no parcheándola.** La cadena (§1), los avisos (§3) y los objetos con dueño (§4 y §5) son los requisitos. Solo se arregla allí lo que bloquee el uso diario.
- **Docker por proyecto y un proxy, después** (Carlos, 2026-12-04). Hasta entonces sigue `vista`: un Storybook por sesión en un puerto libre.

## Lo que no se repite (incidente del 2026-12-04)

Las cards «Cadena de sesiones y avisos» (`task_acc4ee51`) y «Pegar imágenes» (`task_bfaec9f5`) se bloquearon y nadie las retomó. Fallaron tres eslabones:

1. **El check ya fallaba en la base.** En el entorno de verificación del harness, `npm test` de la app no termina en 300 s: seis archivos (`worktree-setup*`, `worktree-release` y `workspace-events-host`) quedan con promesas pendientes. Según la sesión dueña, en su terminal la misma suite pasa 2471 de 2471. El harness midió la base, vio el fallo y aun así corrió los nueve hijos para bloquear al final. Regla: un check que falla en la base no se admite, o el informe dice «fallaba antes».
2. **El aviso llegó, pero no se envió.** El host escribe el aviso y el Enter en un solo `write` (`phantom-workspace`, `host/server.mjs:438`). Claude Code lo toma como texto pegado: el aviso de bloqueo sigue sin enviar en el campo de las dos terminales, y el host lo contó como entregado. Regla: el texto y el Enter van por separado, y se confirma el envío (hook `UserPromptSubmit`).
3. **La escalada fue a un sitio que nadie mira.** A los 5 min, «sin atender» fue al feed global (`global-feed.json`). Sigue sin verse, y el piloto automático no puede actuar en la app real porque `global.autopilot.set` no está permitido. Regla: lo que nadie atiende llega a Titi, en «Te esperan».

## Decidido después

- **2026-12-05:** la interfaz nueva se construye en este repo (Carlos). El rendimiento y los dueños de procesos van en el ADR 0010, que propone la opción A y Electron.

## Decidido el 2026-12-07 (Carlos: «dale» a las propuestas)

1. **Arquitectura: opción A.** La interfaz nueva habla con el host actual, que ya tiene terminales, eventos, harness y Docker; la vieja se retira pieza a pieza. El host se trae y se recorta en este repo cuando cada pieza lo pida (opción B queda descartada como punto de partida).
   - La parte del harness ya no pasa por el host: la app habla directo con su servidor MCP HTTP ([ADR 0015](0015-la-app-habla-con-el-harness-por-http.md)).
   - Sesiones y terminales siguen siendo del host actual: es la próxima conexión.
2. **Qué entra primero:** el lienzo con sesiones (terminal y Claude), Phantom con avisos por estado y la ficha de tarea. Las tareas del lienzo ya salen del harness real (ADR 0015).
3. **Escritorio:** Electron (ADR 0010 §1; construido en `apps/desktop`).
