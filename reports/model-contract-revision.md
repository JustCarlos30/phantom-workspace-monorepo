# Revisión de model/variant en contratos direct inactivos

## Cambio

Se extiende `Store.revise` y el comando existente `revise` para admitir `model`
y `variant`, además de `scope`, `checks` y `dependencies`. Conserva CAS obligatorio,
motivo, transacción de contrato/historial/evento, validación completa y rechazo de
estados activos, recuperación, terminales, cards, padres e hijos.

`src/policy.mjs` valida el campo opcional `engines` y exporta
`enginePolicy(workspace)`, que devuelve los proveedores autorizados o `[]` si el
archivo/campo falta. Una política inválida conserva el prefijo `policy_invalid`.
`judgePolicy` sigue aceptando políticas con solo `judgeRequired`, con la misma
forma y mensajes previos. `engines` exige un array no vacío, sin duplicados, de
prefijos de proveedor; se compara exactamente con el prefijo del modelo destino.

Cambiar modelo o variante requiere un modelo destino explícito y un proveedor
autorizado en `phantom.policy.json` del workspace contractual. La ausencia de
autoridad deniega la revisión. No se consulta disponibilidad de binarios/modelos
para autorizarla. La selección normal del runtime ya respeta el modelo y variante
contractuales; se reutiliza esa implementación.

Una migración que solo cambia modelo/variante conserva ID, workspace, objetivo,
scope, checks, dependencias, presupuesto, judge, intentos y evidencia histórica.
El nuevo intento usa la nueva revisión, evidencia vacía y la separación de caché
de checks por revisión ya existente. `verify` rechaza intentos de la revisión
anterior. El historial guarda contratos completos antes/después, motivo,
revisiones e ID del intento anterior.

## Aplicación posterior a Music Talk

Pendiente de integración y de la decisión operativa de modificar la política
protegida: el operador debe añadir `engines` con `openai` en la política del
workspace de Music Talk, conservando `judgeRequired` y los demás proveedores
autorizados. Una política de ejemplo es
`{"judgeRequired":[],"engines":["openai"]}`; el array real de rutas se conserva.

Los comandos siguientes se documentan, **no se han ejecutado**. Requieren que la
versión integrada esté disponible y que `phantom` corresponda al prefijo/data
devuelto por `tasks(operation: "runtime")`. Si no está en PATH, sustituir cada
`phantom` por ese argv completo. La revisión y el contrato se toman de la lectura
actual; no se presupone su estado ni su número de revisión.

```bash
revision_dir=$(mktemp -d /tmp/music-talk-model-revision.XXXXXX)
phantom show task_8aa6370a-c671-40d7-8153-6d45e9adad94 > "$revision_dir/task.json"
node --input-type=module - "$revision_dir" <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const directory = process.argv[2];
const task = JSON.parse(readFileSync(path.join(directory, 'task.json'), 'utf8'));
const contract = { ...task.contract, model: 'openai/gpt-6.1-sol', variant: 'high' };
writeFileSync(path.join(directory, 'contract.json'), JSON.stringify(contract, null, 2) + '\n');
writeFileSync(path.join(directory, 'revision.txt'), String(task.contractRevision ?? 1));
NODE
phantom revise task_8aa6370a-c671-40d7-8153-6d45e9adad94 \
  --from "$revision_dir/contract.json" \
  --revision "$(cat "$revision_dir/revision.txt")" \
  --reason "Migrar Music Talk de claude-code/sonnet a openai/gpt-6.1-sol por autorización del operador"
phantom run task_8aa6370a-c671-40d7-8153-6d45e9adad94
```

Un rechazo CAS obliga a releer y reconciliar el contrato. El comando final crea
un intento nuevo y exige aceptación nueva. La variante `high` del ejemplo es
explícita; el benchmark usa `medium` por su contrato de comparación.

## Checks para el controlador

```bash
node --test test/model-revision.test.mjs test/contract-revision.test.mjs test/budget-amend.test.mjs
npm test
node scripts/benchmark-model-revision.mjs
```

Las pruebas nuevas cubren conservación de contrato/evidencia/judge, historial,
CAS entre conexiones y desde CLI, motivo obligatorio, rollback de auditoría,
modelo y variantes, denegación sin autoridad o por proveedor deshabilitado,
estados prohibidos, leases y uso del modelo revisado en el runtime mediante
motor sintético. `test/policy.test.mjs` cubre compatibilidad y validación de
`engines` y forma/mensajes legacy. Las políticas de prueba viven en temporales.

No hay resultados observados de estos checks ni del benchmark en esta entrega;
Phantom controla su ejecución y cierre.

## Benchmark

`scripts/benchmark-model-revision.mjs` adapta `evaluations/efficiency/native.mjs`
y el runtime existente. Usa un ensayo por brazo, OpenCode limpio y harness, con
fixture, objetivo y checks idénticos, `openai/gpt-6.1-sol`, variante `medium` y
límites por brazo de 90000 ms, 8 turnos, 16 herramientas y 40000 tokens. Prepara
en el brazo harness un contrato `claude-code/sonnet` y lo migra mediante `revise`
antes de medir. El fixture incluye la misma política temporal en ambos brazos.

Cada invocación crea `/tmp/phantom-model-revision-*` único, imprime su ruta y
conserva configuración, hashes de fuentes/fixture, mensajes, verificaciones,
contrato revisado, historial/eventos, resultados por brazo, `summary.json` y
`report.md`. Sale con error si algún brazo no completa, cambia otro archivo,
altera HEAD/índice temporal, falla checks, usa otro modelo/variante o supera los
límites observados. Ninguna operación del adaptador apunta al estado real de
tareas o a la política real.

Límites: muestra de uno por brazo y tarea pequeña; orden fijo limpio → harness;
sin control del calentamiento/caché del proveedor. El baseline observa turnos y
herramientas por polling y valida tokens al finalizar; los excesos y datos
ausentes invalidan el ensayo, sin reservar cuota del proveedor. Wall incluye
arranque, ejecución, cierre y verificación externa; excluye preparación de la
migración. **No mide latencia de `revise` ni acredita una mejora general.** Los
deltas solo se calculan si ambos brazos completan. Esta entrega no afirma
integración, instalación ni migración efectiva de Music Talk.
