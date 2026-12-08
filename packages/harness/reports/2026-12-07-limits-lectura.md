# Lectura de `limits`: acotada por ventana y con caché por archivo (2026-12-07)

Comando: `node scripts/benchmark-limits.mjs --baseline RAÍZ_DEL_HARNESS_ANTERIOR` (solo lee; no muestra contenido de las transcripciones).

## Resultados

Medido el 2026-12-07 (20:35 CST; Node v26.13.1, Linux, carga media 3,0) sobre los directorios reales: `~/.claude/projects` con 900 `.jsonl` y 2 088 MB (318 archivos y 820 MB modificados en los últimos 8 días) y `~/.codex/sessions` con 619 `.jsonl` y 822 MB. Tres repeticiones de `limitsStatus`, que es lo que ejecuta la herramienta MCP `limits`.

| Lectura | Mínimo | Máximo |
|---|---|---|
| Antes (`integracion/pendientes`, 5efd4a1): todo, cada vez | 10 408 ms | 12 623 ms |
| Después, en frío (primera lectura del proceso) | 3 704 ms | 3 754 ms |
| Después, con caché y sin cambios en disco | 38 ms | 43 ms |
| Después, con caché, cada 60 s y con sesiones escribiendo (3 lecturas) | 106 ms | 126 ms |

Por separado, antes del cambio: `claudeLimitHits` 7,0–10,1 s y `codexQuota` 2,7–3,8 s (tres repeticiones).

Equivalencia sobre los datos reales: el resultado de `limitsStatus` es idéntico al anterior, y `claudeLimitHits` sin ventana devuelve los mismos 32 avisos que la lectura completa anterior (`equalToBaseline` del script). Sobre un directorio de prueba la cubre `test/limits-equivalence.test.mjs`, que conserva el algoritmo anterior como referencia.

## Qué cambió

- **Ventana por `mtime`** (`claudeLimitHits` con `since`): un archivo cuya última modificación es más de un día anterior a `since` no se abre. De 900 archivos quedan 318.
- **Caché por archivo** en la memoria del proceso (ruta + tamaño + `mtimeMs`), para `claudeLimitHits` y `codexQuota`: un archivo que no cambió no se relee, y el que deja de visitarse se olvida. La guarda el `Toolkit` del servicio MCP; la CLI (`phantom board`, `usage`) no la usa. Guarda los candidatos del archivo sin filtrar por fecha ni deduplicar, así que el filtro y el «una vez por mensaje» se aplican igual que antes en cada lectura.
- **Líneas sin la marca no se parsean**: solo pasa por `JSON.parse` la línea que contiene `hit your` (Claude) o `"rate_limits"` (Codex). Es lo que baja la lectura en frío.

## Límites

- Una sola máquina y tres repeticiones por brazo, con otras sesiones trabajando a la vez: indica el orden de magnitud, no una distribución.
- La lectura en frío (3,7 s) se repite tras cada reinicio del servicio; sigue leyendo 820 MB de Claude y 822 MB de Codex línea a línea.
- La ventana por `mtime` supone que una transcripción solo crece. Un archivo con líneas recientes y un `mtime` forzado a más de un día antes de `since` (copia que no conserva fechas hacia atrás, `touch -d`) dejaría de contarse; el margen de un día cubre zonas horarias y relojes.
- La marca se busca en el texto crudo: una línea que escribiera esas letras con escapes `\uXXXX` no se vería. Ni Claude Code ni Codex escriben así.
- Un archivo que cambia se relee entero, no solo lo añadido: con muchas sesiones largas escribiendo a la vez la lectura con caché sube en proporción a su tamaño.
