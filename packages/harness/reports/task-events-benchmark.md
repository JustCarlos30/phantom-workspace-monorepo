# Benchmark de actividad durable de tareas

Protocolo para medir `phantom.task.activity` (ver [EVENTS.md](../EVENTS.md)) y
situarlo frente a OpenCode virgen. Script: `scripts/benchmark-task-events.mjs`.
Pruebas: `test/benchmark-task-events.test.mjs`.

## Resultados observados

**Ninguna medición registrada en este documento.** Se escribió junto con el script
sin ejecutarlo; no se incluyen cifras. Los resultados se generan con los comandos
de abajo y se guardan fuera del repositorio (`report.md` y `summary.json` en
`--out`). Cuando existan, se añadirán aquí con su fecha, máquina y repeticiones, o
se enlazará la evidencia.

## Qué se mide

Todo lo medido es **SINTÉTICO**: una carga determinista sobre un journal SQLite real.

1. **Entrega entre procesos.** Un proceso escritor separado crea una tarea y
   confirma N eventos de ciclo de vida (`task.created`, `task.running`,
   `verification.recorded`, `task.completed`) con 5 ms entre commits. El
   observador (`TaskActivityFeed.stream`, conexión SQLite propia) parte de un
   cursor tomado antes. Métrica: latencia = instante de recepción − marca `at`
   del journal (min, mediana, p95, máx). Oracle: N entregados, sin `eventId`
   duplicados, en orden de `seq`, primer evento `task.created`, último
   `task.completed` con `integration: "not_recorded"`, escritor con código 0.
2. **Reconexión.** Se entregan la mitad de los eventos, se corta, se confirma el
   resto con el suscriptor desconectado y se reanuda con el último cursor.
   Métrica: tiempo de reproducción del resto. Oracle: sin huecos ni duplicados
   entre ambas conexiones, repetir el mismo cursor reproduce los mismos `eventId`,
   un cursor con otro filtro y un cursor alterado devuelven `invalid_cursor`.
3. **Journal del harness frente a OpenCode virgen** (opcional). Reutiliza
   `scripts/benchmark-delegation.mjs` y sus fixtures (tarea determinista de dos
   unidades, proveedor fixture, OpenCode real). Tras esa ejecución, el benchmark
   abre en solo lectura el journal de cada brazo harness
   (`raw/<escenario>/rep-N-<brazo>/state/phantom.sqlite`), lo reproduce desde el
   inicio con la API pública del feed y comprueba que reanudar desde mitad
   entrega exactamente el resto. Registra eventos por tipo y valores de
   `closure.integration`.

## Cómo se compara con OpenCode virgen

OpenCode virgen **no tiene journal durable ni Events**. Esa capacidad se informa
como `n/d (capacidad ausente)`, nunca como cero ni como "peor". Lo único comparable
entre brazos son las métricas que ambos observan, que ya calcula
`benchmark-delegation.mjs` (wall, solicitudes, turnos, herramientas, lecturas,
bytes de prompt, comprobaciones). Este benchmark no las duplica: solo añade la
dimensión de actividad observable del brazo harness. No se afirma que Events
mejore la calidad ni reduzca coste de la tarea.

## Ejecución

```sh
# Sintético (sin OpenCode ni red; escribe solo en --out, fuera del repositorio)
node scripts/benchmark-task-events.mjs --events 40 --poll-interval-ms 50 --out /tmp/phantom-task-events-run

# Con comparación frente a OpenCode virgen: ejecuta benchmark-delegation (requiere OpenCode)
node scripts/benchmark-task-events.mjs --run-delegation --out /tmp/phantom-task-events-run

# Sobre una ejecución previa de benchmark-delegation
node scripts/benchmark-task-events.mjs --delegation-dir /ruta/a/la/evidencia
```

`--out` debe estar fuera del repositorio y vacío. El comando termina con código 1
si algún oracle falla. Las pruebas (`node --test test/benchmark-task-events.test.mjs`)
ejecutan un fixture acotado en directorios temporales, los eliminan al terminar y
no escriben en el repositorio; no lanzan OpenCode.

## Límites

- Carga sintética de un escritor: no representa cadencia, tamaño ni concurrencia de tareas reales.
- Una sola máquina; la latencia mezcla el intervalo del observador interno de
  SQLite (`pollIntervalMs`) y no incluye red ni un cliente MCP real. La marca `at`
  tiene resolución de milisegundos.
- Las pruebas usan un adaptador JSON-RPC sintético sobre el feed, no `phantom mcp`
  ni clientes MCP ajenos: no se afirma compatibilidad externa (extensión Beta).
- Sin webhook: solo `poll` y `push` por stdio.
- Pocas repeticiones no permiten afirmar significancia estadística.
- Los tokens de `benchmark-delegation.mjs` son sintéticos; este benchmark no mide tokens ni dinero.
- Un dato no observado es `null`/`n/d`, nunca cero inferido.
