# Contexto por sesión y tope de 140k (2026-12-10)

Medición base antes del tope de contexto. Mide lo que el modelo **lee** en cada llamada (input + caché leída + caché escrita); la salida y el razonamiento no cuentan. Cada sesión (conversación de Claude Code u OpenCode, subagentes incluidos) tiene su propia curva.

- Fuente: transcripciones de `~/.claude/projects` (JSONL, llamadas deduplicadas por `message.id` + `requestId`) y `~/.local/share/opencode/opencode.db` (mensajes del asistente con `tokens`), últimos 7 días.
- Script: [`scripts/context-curve.mjs`](../scripts/context-curve.mjs) (`node scripts/context-curve.mjs 7 salida.json`). Tarda unos 4 s sobre 1,3 GB.

## Resultado

| | Claude Code | OpenCode |
|---|---|---|
| Sesiones (subagentes) | 331 (163) | 33 (27) |
| Llamadas al modelo | 14 207 | 1 101 |
| Contexto leído | 2 398,5 M | 219,4 M |
| Máximo por sesión: mediana / p90 / máx. | 89k / 339k / 374k | 55k / 98k / 904k |
| Sesiones que pasan 100k / 140k / 180k | 151 / 109 / 89 | 3 / 3 / 3 |
| Contexto en llamadas por encima de 140k | 78,0 % | 85,3 % |

Simulación con tope y compactación automática:

| Tope | Claude Code: contexto (ahorro, compactaciones) | OpenCode |
|---|---|---|
| 100k | 1 061,9 M (−55,7 %, 584) | 60,3 M (−72,5 %, 25) |
| **140k** | **1 278,5 M (−46,7 %, 287)** | **70,0 M (−68,1 %, 15)** |
| 180k | 1 467,3 M (−38,8 %, 178) | 80,4 M (−63,3 %, 10) |

## Cómo se simula

- Al cruzar el tope, la compactación ocurre antes de esa llamada: cuesta leer el contexto entero una vez y deja la base de la sesión (su primer contexto, como mucho 40k) más un resumen supuesto de 15k. Las llamadas siguientes crecen igual que en la sesión real, desde ese punto.
- Una caída de más del 40 % entre llamadas se toma como compactación o reinicio natural y la simulación vuelve a seguir la curva real.
- Es una estimación: el tamaño real del resumen y lo que la sesión habría hecho con menos memoria no se conocen.
- En dinero el ahorro es menor que en tokens: casi todo el contexto es caché leída, alrededor del 10 % del precio de un token de entrada. Cómo cuenta la caché cada proveedor contra sus límites de uso no está comprobado.

## Lectura

El gasto se concentra en pocas sesiones largas: sesiones de Opus de hasta 985 turnos se mantienen entre 360k y 370k por turno, y las tres sesiones largas de OpenCode suman 198 de sus 219 M. Con 140k el contexto leído baja casi a la mitad con unas 41 compactaciones al día; 100k compacta el doble de veces para ganar 9 puntos más. Carlos eligió 140k.

Para comparar después del cambio, repetir la medición con la misma ventana de días.
