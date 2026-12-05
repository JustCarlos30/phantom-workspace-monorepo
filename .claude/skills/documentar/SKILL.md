---
name: documentar
description: Crear o actualizar documentación de arquitectura con diagramas Mermaid que sabe cuándo quedó vieja (frontmatter `sources:`). Úsala al documentar un sistema, al cambiar código que tiene documento, o cuando la memoria de Phantom o `mcp__phantom__docs` digan que hay documentación desactualizada.
---

# Documentar arquitectura

Un documento de arquitectura explica **cómo funciona hoy** un sistema: sus piezas, cómo se hablan y por qué. No es un ADR (eso es por qué se decidió, con fecha) ni una bitácora (eso lo guarda `git log`).

## Dónde y con qué forma

- Va en `docs/arquitectura/<sistema>.md`; uno por sistema (procesos y dueños, MCP y hooks, memoria, cards…).
- Empieza con frontmatter que declara **el código que describe**. Es lo que permite saber cuándo quedó viejo:

```markdown
---
sources: [packages/harness/src/knowledge.mjs, packages/harness/src/toolkit-http.mjs]
---
# Memoria
```

- `sources` lista archivos o carpetas reales. Pon solo lo que el documento explica: si el archivo cambia, el documento debe revisarse.
- Secciones, en este orden: **Qué es** (2–3 líneas) · **Diagrama** · **Piezas** (tabla: pieza, archivo, qué hace) · **Flujos** (pasos numerados de lo que pasa de verdad) · **Límites y trampas** (lo que sorprende) · **Cómo verificarlo** (comando o prueba).
- En español. Cita código como `archivo:línea` solo cuando ayuda a encontrarlo.

## Diagramas

Mermaid dentro del Markdown (lo pintan GitHub y el editor). Elige el tipo por la pregunta que responde:

| Pregunta | Tipo |
| --- | --- |
| ¿Qué piezas hay y quién habla con quién? | `flowchart LR` |
| ¿Qué pasa, en orden, en una petición? | `sequenceDiagram` |
| ¿Por qué estados pasa algo (tarea, card, sesión)? | `stateDiagram-v2` |
| ¿Quién es dueño de quién? | `flowchart TD` |

Reglas: un diagrama por pregunta, menos de ~15 nodos, nombres iguales a los del código, y las flechas dicen qué viaja (`HTTP /hooks/memory`, `SQLite`, `stdio`). Dibuja lo que hace el código, no lo que debería hacer.

## Crear un documento

1. Lee el código (usa `mcp__phantom__context` con el área antes de Grep).
2. Escribe el documento con la forma de arriba y su `sources`.
3. Comprueba: `mcp__phantom__docs` (o `phantom docs-check`) lo lista como `current`.

## Actualizar un documento viejo

1. `mcp__phantom__docs` dice qué documentos están viejos y **qué commits** los dejaron así.
2. Lee el diff de esos commits sobre los `sources` (`git show <hash> -- <sources>`).
3. Cambia solo lo que el diff contradice: diagrama, piezas, flujos o trampas. Si un archivo se borró o se renombró, corrige `sources`.
4. Si el cambio no afecta lo que el documento explica, igual edítalo (fecha o una línea) para que quede `current`, y di por qué no cambió nada más.
5. Comprueba con `mcp__phantom__docs` que quedó `current`, y haz commit del documento junto con el cambio de código si es tuyo.

## Cierre

Termina diciendo qué documentos creaste o actualizaste, o `docs: noop (motivo)`.
