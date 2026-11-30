# Benchmark del carril live

Comando: `node scripts/benchmark-live.mjs --repetitions N [--json]`

## Resultados

PENDIENTE: este entorno no permite ejecutar shell, así que no hay ejecución real que citar. Pegar aquí la salida de `node scripts/benchmark-live.mjs --repetitions 3` (mediana, mínimo y máximo en ms por brazo y llamadas a modelo). No se inventan números.

## Método

Cada repetición crea dos repos Git temporales fuera del workspace con el mismo cambio de un archivo (`sum.mjs`: `a - b` → `a + b`) y el mismo check. El orden de los brazos alterna entre repeticiones.

- **live**: el cambio ya está en el árbol y se llama `registerLive` (`src/live.mjs`) con una política live y un check. Llamadas a modelo: 0.
- **direct**: `execute` (`src/runtime.mjs`) con el motor falso `fakeClaude` de `test/helpers.mjs`, que aplica el mismo cambio, con el mismo check.

Se mide el tiempo de pared de `registerLive` o `execute` (sin preparar el repo). En cada repetición ambos brazos deben terminar `completed` con el mismo contenido final; si no, el script falla.

## Límites

- El brazo direct usa un motor falso sin latencia de modelo: la diferencia medida es solo la sobrecarga del harness.
- No incluye el tiempo de generación de un modelo real ni el de redactar el encargo.
- No se afirma ningún ahorro más allá de lo que el script mide; un solo cambio de un archivo y pocas repeticiones no permiten generalizar.
- No hay comparación con OpenCode virgen.
