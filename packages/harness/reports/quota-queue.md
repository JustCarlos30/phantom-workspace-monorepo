# Recuperación de cuota en el harness

Antes, un `rate_limit` terminaba el intento como `blocked`. Con la fuente explícita de límites, un error de cuota durante un turno termina primero el intento y deja una marca durable. El controlador separa espera, selección de ruta y admisión de un contrato sucesor. Los errores de verificación, cancelación, presupuesto, guardas, lease y autenticación no se reintentan como cuota.

## Uso

```sh
node bin/phantom.mjs run TASK_ID --model openai/gpt-6.2-sol --data /ruta/estado --quota-limits /ruta/limites.json
node bin/phantom.mjs quota status --data /ruta/estado
node bin/phantom.mjs quota drain --data /ruta/estado --quota-limits /ruta/limites.json
node bin/phantom.mjs cancel TASK_ID --data /ruta/estado
```

`do` admite el mismo `--quota-limits`. Para reanudar una sola cadena tras reiniciar, vuelve a ejecutar `run` con el ID original, el mismo `--data` y la fuente de límites. Las señales de parada interrumpen el proceso y liberan el inhibidor; para cancelar de forma durable una espera, usa `cancel` con el ID original. Si la tarea tiene un intento activo después de una caída, se requiere la recuperación nativa de ese intento; el scheduler no lo relanza. Un sucesor que queda `blocked` por otro motivo es visible como `halted` en `quota status`.

Ejemplo de formato (valores y equivalencia **sintéticos**, no una recomendación de modelos):

```json
{
  "enabledEngines": ["opencode", "claude-code"],
  "providers": {
    "opencode": { "available": true, "status": "ok", "windows": [{ "percent": 100, "resetsAt": "2027-01-01T00:00:00Z" }] },
    "claude-code": { "available": true, "status": "ok", "windows": [{ "percent": 42, "resetsAt": null }] }
  },
  "equivalents": {
    "opencode:fixture/main": [{ "client": "claude-code", "model": "claude-code/alternate" }]
  }
}
```

`enabledEngines` debe declarar explícitamente los clientes habilitados. `phantom.policy.json` sigue siendo la autoridad sobre los prefijos de proveedor de cada proyecto (por ejemplo, `fixture` y `claude-code` en el ejemplo). La fuente la mantiene el operador: sólo debe incluir equivalencias ya verificadas y ventanas correspondientes a las cuentas realmente usadas. Las ventanas vacías o desconocidas no acreditan disponibilidad; si la telemetría está ausente se vuelve a consultar con backoff de 5 segundos a 5 minutos. Un reset futuro incorpora el margen de 2 minutos de `decideRoute`; se reconsidera cuando la fuente actualiza la ventana. Usa publicación atómica del archivo y conserva la configuración de proveedor al reiniciar. `codexQuota` es un snapshot primario de Codex/OpenAI para el ledger, no una fuente común de estado de todos los motores. El controlador no abre datos de Workspace o del ledger ni cambia permisos de ejecución.

API (el callback se vuelve a consultar en cada tick):

```js
import { readFile } from 'node:fs/promises';
import { execute, drainQuota } from './src/runtime.mjs';

const quota = { readLimits: async () => JSON.parse(await readFile(limitsFile, 'utf8')) };
const result = await execute(store, taskId, { artifacts, model, signal, quota });
// Tras reiniciar, con el mismo Store durable y la configuración del proveedor:
const results = await drainQuota(store, { artifacts, signal, quota });
```

## Autoridad y persistencia

- El `--data` conserva `quota-queue.json`, el journal y el claim de dispatch entre procesos. `quota.queue` registra `waiting`, `rerouted` y `resumed` con ruta de origen, destino cuando aplica, `notBefore`, contador e ID del sucesor. La reserva del sucesor se audita junto con su creación. Si se pierde el proceso después de un checkpoint Git, pero antes de confirmar la reserva, se detiene para revisión en lugar de repetir Git.
- El sucesor conserva objetivo, scope, checks, dependencias, judge y límites restantes de tiempo activo, turnos, herramientas, reparaciones y tokens. Corre preflight y verificación; el parche y el crecimiento de tests se contrastan también con la base original. El estado histórico de la tarea inicial permanece `blocked`; el resultado aceptado pertenece al ID sucesor. Los contratos que dependen del ID original no se reescriben automáticamente.
- El reroute está limitado a tres cambios durables y no regresa a un cliente visitado. Si hay cambios que preservar antes de cambiar de cliente, se exige base limpia y se hace un commit WIP sólo de rutas autorizadas, con hooks de Git. El fallo de Git detiene la recuperación; no se resetea ni se vuelve a ejecutar un hook de resultado incierto.
- El scheduler mantiene vivo el CLI mientras hay esperas, con relectura periódica y un inhibidor de sueño de hasta 12 h desde el inicio de la espera. Si `systemd-inhibit` no está disponible, el scheduler sigue funcionando sin inhibidor.
- La recuperación automática se aplica a tareas directas e inspecciones independientes. No reinicia cards o hijos coordinados, transacciones con `git` explícito ni fallos del judge (el judge se ejecuta con sus controles originales si hay verificación recuperada).

## Benchmark: OpenCode virgen frente al harness

```sh
node scripts/benchmark-quota.mjs
# O con un binario registrado explícitamente:
node scripts/benchmark-quota.mjs /ruta/a/opencode
```

El script reutiliza `runNative` (`opencode serve --pure`) y el proveedor de fixtures existente. Mide cuatro ensayos en orden ABBA, cada uno con workspace y estado nuevos en un directorio temporal. El proveedor local simula HTTP 429 hasta cuatro segundos desde la primera petición de cada ensayo y luego devuelve el mismo guion de corrección. Se informan intentos al proveedor, 429, duración, check externo, aceptación interna y transiciones donde estén disponibles. El brazo nativo puede recuperarse con sus propios reintentos y el harness puede no observar cuota si OpenCode la resuelve internamente; el resultado conserva esos casos. Los ensayos no miden latencia de producción, calidad de modelo, cuota real ni efecto causal sobre el coste.

**Resultados observados:** benchmark comparativo no ejecutado en este encargo; no hay datos medidos para ninguno de los brazos. Las pruebas con proveedores y relojes falsos ejercitan la recuperación funcional y no sustituyen esta comparación.
