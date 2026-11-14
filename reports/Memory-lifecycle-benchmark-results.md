# Benchmark de memoria lifecycle: registro provisional

Estado: pendiente de revisión cuantitativa por el controlador padre. Este registro documenta el diseño autorizado; no acredita ejecución, aceptación ni mejoras observadas.

## Referencias y diseño congelado

- Protocolo congelado v4: [Memory-lifecycle-benchmark-protocol.md](Memory-lifecycle-benchmark-protocol.md).
- Runner: [`scripts/benchmark-memory-lifecycle.mjs`](../scripts/benchmark-memory-lifecycle.mjs), con etapas `prepare`, `batch0`, `batch1`, `batch2`, `batch3` y `report` a cargo del controlador.
- Tres brazos: `native` (OpenCode limpio), `harness-before` (Knowledge de `a3302be77899717700322baa039e1e0dcded41da`) y `harness-after` (Knowledge actual), con el mismo runtime para ambos harness.
- Dos sesiones/episodios consecutivos por brazo y repetición, dos repeticiones: 12 inferencias previstas en cuatro lotes de tres. Cada episodio inicia una sesión nueva; el repositorio y la DB Knowledge de cada brazo/repetición persisten entre episodios.
- `prepare` contempla 180 consultas deterministas sin inferencias: 108 de aceptación y 72 diagnósticas. Repetir una preparación o un lote completo valida la evidencia existente sin reinferir, conforme al protocolo.

## Continuidad bajo control

La transición de la investigación de `atlas-alpha` a `atlas-beta` y la actualización de memoria corresponden al controlador. El diseño comprueba evidencia obsoleta, edición con revisión esperada, reapertura y rechazo de una revisión antigua. No demuestra selección autónoma de recuerdos ni autocrecimiento de memoria. Los intentos anteriores y sus fallos se conservan como tales; este registro provisional no los acredita como ejecuciones satisfactorias de v4.

## Pendiente

El padre completará este informe con datos reales tras revisar la salida de `report` y la evidencia: consultas deterministas, sesiones completadas, timeouts/fallos, aceptación funcional y experimental, integridad, recuperación, consumo y tiempos por brazo/episodio y diferencias pareadas. `report` emite JSON a stdout; no completa este documento automáticamente. Los fallos se conservarán como resultados, sin convertirlos en aciertos. Hasta esa revisión no se incluyen cifras de resultados ni conclusiones comparativas; las cantidades del diseño son previstas, no resultados observados. La ejecución y comunicación de los checks corresponden al controlador.
