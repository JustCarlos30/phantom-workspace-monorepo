# Phantom Workspace: guía para agentes

ADE para Linux, y pronto Mac. Es un monorepo: `apps/desktop` (Electron), `packages/ui` (sistema de diseño) y `packages/harness` (tareas, MCP y memoria). Los comandos están en `README.md`, la línea visual en `DESIGN.md` y las reglas de UI en `docs/STANDARDS.md`.

El MCP `phantom` (servidor compartido) da memoria, índice de código y tareas. En cada herramienta, `workspace` es la raíz Git absoluta de tu checkout.

## Al empezar

1. `memory_query` con lo que pide el encargo. Las `rule` y `decision` son del operador y mandan; los `fact` e `hypothesis` son contexto.
2. ¿Área que no conoces? Usa `context` (con `query` y `path`) antes de un grep amplio, y `source` para citar. Si devuelve `stale`, relee el archivo; no te fíes del fragmento.
3. ¿El encargo es una card? Usa `tasks` con `show`: si está `blocked`, su campo `next` dice el paso.

## Mientras trabajas

- Verifica lo que tocaste: `npm run verify` para ui y desktop; en el harness, `node --test test/<área>.test.mjs`. La suite completa del harness (unos 12 min) va una vez, al final.
- El checkout es compartido y otras sesiones trabajan en él. Para cambios de más de un archivo, usa tu propio worktree. Commitea solo tus rutas (`git commit -- <rutas>`). Nunca `git stash` sin etiqueta y nunca `push`.
- `AGENTS.md`, `CLAUDE.md` y `phantom.policy.json` los cambia el operador. Si propones un cambio, explícalo; no lo hagas.

## Si te atascas

- Si el mismo error sale dos veces, cambia de enfoque. No repitas la misma llamada: el harness la marca como bucle a la quinta.
- Card bloqueada: ejecuta el `next` que trae (`amend`, `revise`, `run` o `recover`). Si es un límite del proveedor, `phantom waiting` dice cuándo se libera.
- Si un check ya fallaba en la base, repórtalo como «fallaba antes» y no lo arregles sin que te lo pidan.
- Si la decisión es del usuario, pregunta una vez, en concreto y con tu recomendación. Lo demás, decídelo tú y dilo.

## Al cerrar: memoria

Pregúntate si descubriste algo sustentado que evite volver a investigar o que cambie una decisión futura.

- **Sí, un hecho:** `memory_add` con `kind: fact`, `scope` estrecho, `key` estable y `evidence` a archivos del repo. Si ya existe, `memory_edit` con la revisión que leíste.
- **El usuario decidió algo en la sesión:** `memory_add` con `kind: decision` y `space: project`, con sus palabras.
- **No:** nada. No guardes logs, resultados de checks ni resúmenes de sesión.

Termina tu respuesta con una línea: `memoria: add <key>`, `memoria: edit <key>` o `memoria: noop (motivo)`.

## Documentos

Los ADR van en `docs/adr`; mira el último número antes de crear uno. Los documentos van en español.
