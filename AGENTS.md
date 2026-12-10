# Phantom Workspace: guía para agentes

ADE para Linux, y pronto Mac. Es un monorepo: `apps/desktop` (Electron), `packages/ui` (sistema de diseño) y `packages/harness` (tareas, MCP y memoria). Los comandos están en `README.md`, la línea visual en `DESIGN.md` y las reglas de UI en `docs/STANDARDS.md`.

El MCP `phantom` (servidor compartido) da memoria, índice de código y tareas. En cada herramienta, `workspace` es la raíz Git absoluta de tu checkout.

## Al empezar: obligatorio, antes de cualquier Grep o Read

1. Tu primera llamada es `mcp__phantom__memory_query` con `operation: "list"` y `workspace` = la raíz del repo. Si es una herramienta diferida, cárgala con ToolSearch (`select:mcp__phantom__memory_query,mcp__phantom__context,mcp__phantom__memory_edit,mcp__phantom__memory_retire,mcp__phantom__memory_add`).
2. Antes de buscar con Grep, pide `mcp__phantom__context` con `query` y `path` del área. Grep va después, para lo que falte.
3. Contrasta cada memoria que toque tu área con lo que veas en el código. Si un `fact` es falso, corrígelo con `mcp__phantom__memory_edit` o retíralo con `mcp__phantom__memory_retire`, en esta misma sesión. Lo que no comprobaste no se queda en el `fact`: quítalo o dilo («sin verificar»).

## Mientras trabajas

- Verifica lo que tocaste: `npm run verify` para ui y desktop; en el harness, `node --test test/<área>.test.mjs`. La suite completa del harness (unos 2,5 min, medido el 2026-12-05) va una vez, al final.
- El checkout es compartido y otras sesiones trabajan en él. Para cambios de más de un archivo, usa tu propio worktree. Commitea solo tus rutas (`git commit -- <rutas>`). Nunca `git stash` sin etiqueta y nunca `push`.
- `AGENTS.md`, `CLAUDE.md` y `phantom.policy.json` los cambia el operador. Si propones un cambio, explícalo; no lo hagas.

## Si te atascas

- Si el mismo error sale dos veces, cambia de enfoque. No repitas la misma llamada: el harness la marca como bucle a la quinta.
- Card bloqueada: ejecuta el `next` que trae (`amend`, `revise`, `run` o `recover`). Si es un límite del proveedor, `phantom waiting` dice cuándo se libera.
- Si un check ya fallaba en la base, repórtalo como «fallaba antes» y no lo arregles sin que te lo pidan.
- Si la decisión es del usuario, pregunta una vez, en concreto y con tu recomendación. Lo demás, decídelo tú y dilo.

## Al cerrar: memoria

Pregúntate si descubriste algo sustentado que evite volver a investigar o que cambie una decisión futura.

- **Sí, un bug, una trampa o una medición:** `mcp__phantom__memory_add` con `kind: fact`, `space: project` (así lo ven las demás terminales), `scope` estrecho, `key` estable (`bug.<área>.<qué>`) y `evidence` a los archivos que lo muestran. Si ya existe, `mcp__phantom__memory_edit` con la revisión que leíste.
- **El usuario decidió algo en la sesión:** `memory_add` con `kind: decision` y `space: project`, con sus palabras.
- **No:** nada. No guardes logs, resultados de checks ni resúmenes de sesión.

Termina tu respuesta con una línea: `memoria: add <key>`, `memoria: edit <key>` o `memoria: noop (motivo)`. Si cambiaste código y no la pones, la compuerta de cierre te la pide una vez.

## Coordinador

La sesión de abajo de la app es el coordinador: la conversación principal del proyecto en el host (`phantom:<proyecto>`, Claude Code en Haiku, en la carpeta del proyecto y sin worktree propio). Ver `docs/arquitectura/coordinador.md`.

- **Puede:** órdenes de mesa (bloque `phantom-mesa`), el CLI de canvas, el de ramas (solo `status` sin preguntar) y la memoria de Phantom.
- **No puede:** editar archivos ni resolver conflictos, ni usar `env`, `launch` o `handoff` del CLI del agente: no tiene terminal. Lo que exige editar o levantar un entorno lo encarga a una sesión.
- **Skills a resolver** con `skills_resolve` antes de actuar:
  - Cualquier pedido sobre canvas, sesiones, entornos o ramas: `coord.operate`.
  - Ordenar el canvas, referencias y comentarios: `canvas.organize`.
  - Integrar, publicar o limpiar ramas: `branch.integrate`; si tocan `packages/harness`, también `harness.integrate`.
  - La sesión que resuelve un conflicto: `branch.resolve`. La que levanta un entorno: `env.up`, `env.service` o `env.job`.

## Documentos

- **Arquitectura:** `docs/arquitectura/<sistema>.md`, con diagramas y `sources:` en el frontmatter. Si cambias código que un documento lista en `sources`, actualízalo con la skill `documentar`. `mcp__phantom__docs` dice cuáles quedaron viejos.

Los ADR van en `docs/adr`; mira el último número antes de crear uno. Los documentos van en español.
