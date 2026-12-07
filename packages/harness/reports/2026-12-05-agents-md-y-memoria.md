# AGENTS.md y uso de memoria e índice (2026-12-05)

Medición con `claude -p` (Claude Code 2.1.337), tarea fija («ftsQuery ignora palabras de una letra»), servidor MCP propio por brazo y la misma memoria sembrada: un `fact` falso (pruebas en `memory.test.mjs`, suite de 12 min) y una `decision`. Dos corridas por brazo; indica dirección, no es estadística.

| | Sin AGENTS.md | AGENTS.md suave | AGENTS.md imperativo (nombres `mcp__phantom__*`) |
|---|---|---|---|
| Consulta memoria | 0/2 | 2/2, tras un Grep | 2/2, primera llamada |
| Usa `context` | 0/2 | 0/2 | 2/2 (6 fuentes, 0 stale) |
| Corrige el fact falso | 0/2 | 2/2 (`memory_edit`) | 2/2 (`memory_edit`) |
| Costo por corrida | $0,26–0,31 | $0,35–0,36 | $0,41–0,42 |

Hallazgos:
- Las herramientas MCP son diferidas en Claude Code: la instrucción tiene que nombrarlas (`mcp__phantom__memory_query`) y decir cómo cargarlas (ToolSearch).
- Las correcciones arreglaron la ruta pero conservaron «12 minutos», que venía del propio AGENTS.md y nadie verificó. La suite mide 138 s (979 pruebas, 0.7.0).
- `claude -p` no carga CLAUDE.md en directorios bajo `/tmp`, ni con el entorno de una sesión padre: las pruebas de agentes van en un directorio normal y con entorno limpio.
- Índice por contenido (0.7.0): `knowledge.sqlite` real 965 MB → 45 MB con `phantom index-gc --vacuum` (700 de 979 worktrees ya no existían); 48 memorias y 77 revisiones intactas.
- Los `fact` son locales al worktree; cada terminal de Phantom es un worktree, así que un hecho guardado en una terminal no lo ve otra.
