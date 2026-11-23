# YC: revisión nativa de contratos direct

## Entrega y procedencia

El trabajo recibido contiene la restauración mediante `apply_patch` del parche histórico adjunto al mandato,
SHA256 `456847d863f1f45072e0ca8e0f86ec33b006ee0d1b2797368f154ece790be8d3`.
Procedencia declarada: artefacto `revision-2/task.patch` de
`run_518fddf3-84fb-4f81-9986-ae4f80e172a8`, asociado al seguimiento de
`task_891627b3-52ba-461f-b258-323e2c1377dd`. Se usó el diff incluido en el
contrato como evidencia; no se importó estado histórico ni se accedió a otros
worktrees. El código de revise, bootstrap y sus pruebas se recupera del diff;
el reporte y benchmark se ajustan a los requisitos de este seguimiento.

El handoff histórico informa 31/31 focalizadas y 617/618 en la suite de aquel intento;
la falla señalada era `test/routing.test.mjs:219`, que esperaba rechazar padres
faltantes. Son resultados anteriores declarados, no verificaciones de esta
entrega. Aquí el rechazo usa `sum.mjs/child.mjs`: su padre es un archivo real.
Se conservan las aserciones de `admission_rejected`, `ok: false` y ausencia de
tarea de cambio; el diagnóstico exige el prefijo de admisión y el error de
lint. También se comprueba que no se ejecuta el brazo direct y que la decisión
auditada es de rechazo. La prueba válida propone un archivo con padres
faltantes, acredita lint mediante su aviso de timeout y comprueba que no hay
mkdir. No hizo falta modificar `src/routing.mjs`.

Este seguimiento recibe el trabajo de `task_a7cdbc1e-77a8-4085-9aa2-5a45002229ac`.
El mandato declara para esa tarea 31/31 focalizadas y 619/619 en la suite, con
bloqueo únicamente por agotamiento de 60000 tokens del judge. Es evidencia
declarada por el handoff, no una ejecución observada en este intento. La revisión
estática del código, pruebas, adaptador de benchmark y documentación existentes
no identificó cambios de implementación necesarios; se conserva el trabajo recibido.

Los checks, benchmark y judge de esta entrega quedan a cargo del controlador.
No se ejecutaron desde el executor. No hay mediciones nuevas observadas para
atribuir mejoras de tiempo, tokens o calidad. La integración e instalación
quedan pendientes de aceptación y de la autoridad nativa correspondiente.

## Antes / después

| Aspecto | Antes | Después |
| --- | --- | --- |
| Corrección de contrato | `amend` solo aumenta tokens | `revise` cambia únicamente scope/checks/dependencies |
| Concurrencia | Sin revisión de contrato | `contractRevision`, CAS obligatorio dentro de `BEGIN IMMEDIATE` |
| Admisión | Contrato/lint en CLI create | Revisión valida contrato completo, lint y política de judge; grafo de dependencias validado dentro de la transacción |
| Elegibilidad | Sin revisión nativa | Solo direct ready/blocked, sin padre/hijos, runs activos, leases del workspace ni recuperación pendiente |
| Auditoría | Intentos y eventos existentes | Historial antes/después, motivo, revisión y vínculo al intento previo; evento `task.contract_revised` |
| Evidencia | Asociada a intentos | Intentos previos intactos; nuevos intentos llevan snapshot del contrato y revisión |
| Aceptación anterior | Sin frontera de revisión | Nuevo intento con evidencia vacía, caché separada por tarea/revisión, verify rechaza la revisión anterior |
| Padres faltantes | Error de lint | Archivos exactos admitidos sin mkdir; bootstrap nativo solo en escritura autorizada |

`amend` mantiene su semántica de ampliación y su historial; también incrementa
la revisión para impedir que un `revise` basado en un presupuesto viejo lo pise.
Los documentos legacy sin `contractRevision` se interpretan como revisión 1.
No se cambia el esquema SQLite ni se reescriben runs/eventos históricos.

## Procedimiento Music Talk después de integrar e instalar

Requiere que la autoridad nativa haya integrado, aceptado e instalado el cambio.
Obtener el prefijo argv con `tasks(operation: "runtime")` en Music Talk y usar
su ejecutable y directorio de datos. Los ejemplos siguientes son pasos para el
operador después de esa instalación; no acreditan integración ni se han
ejecutado sobre tareas reales en esta entrega.

1. Consultar la tarea original con el CLI instalado autorizado:

   ```text
   node /ruta/instalada/bin/phantom.mjs --data /ruta/al/estado show task_891627b3-52ba-461f-b258-323e2c1377dd
   ```

2. Copiar **solo** el objeto `contract` a `/ruta/contract-revised.json`. Mantener
   todos sus campos salvo `scope`, `checks`, `dependencies`. Declarar cada
   archivo exacto, comandos de checks reproducibles dentro del repo e IDs de
   dependencias existentes. No hacen falta mkdir previos. Leer
   `contractRevision` del resultado (`1` si no existe). Confirmar que la tarea
   es direct, ready/blocked, sin padre/hijos ni ejecución o recuperación activa.

3. Revisar usando la revisión realmente leída; este ejemplo supone `1`:

   ```text
   node /ruta/instalada/bin/phantom.mjs --data /ruta/al/estado revise task_891627b3-52ba-461f-b258-323e2c1377dd --from /ruta/contract-revised.json --revision 1 --reason "Corregir scope, checks y dependencias del encargo YC"
   node /ruta/instalada/bin/phantom.mjs --data /ruta/al/estado events task_891627b3-52ba-461f-b258-323e2c1377dd
   node /ruta/instalada/bin/phantom.mjs --data /ruta/al/estado show task_891627b3-52ba-461f-b258-323e2c1377dd
   ```

   Si hay CAS fallido, volver a leer y reconciliar los cambios. No sustituir el
   número automáticamente. Si está running/verifying/recovering, resolver ese
   intento por el flujo de control existente antes de revisar.

4. Iniciar un intento nuevo por la autoridad nativa, si procede y si modelo y
   judge del contrato son compatibles con el mandato GPT vigente:

   ```text
   node /ruta/instalada/bin/phantom.mjs --data /ruta/al/estado run task_891627b3-52ba-461f-b258-323e2c1377dd --model openai/gpt-6.1-sol --variant high
   ```

   `revise` no ejecuta modelos ni cambia modelo, judge, objetivo o presupuesto.
   Un contrato incompatible en esos campos requiere decisión del operador por
   su flujo autorizado. `verify` no permite aceptar el contrato revisado usando
   una recuperación de la revisión anterior. Este procedimiento no autoriza
   revisar el contrato del presente seguimiento.

## Seguridad del bootstrap y revisión del runtime/gate

- `lintContract` conserva scope de archivos exactos, política, rechazos de
  directorios, enlaces, hardlinks y padres que son archivos. Solo se elimina
  el requisito de que los padres ya existan; no hay efectos de filesystem.
- `contract` rechaza scope solapado archivo/descendiente y protegidos como
  ancestros o descendientes. `.git`, `.phantom`, escapes, globs y rutas no
  relativas siguen rechazados.
- El runtime valida rutas antes de abrir un intento y pasa la revisión leída
  a `Store.begin`; una revisión ocurrida durante la preparación impide iniciar
  con un contrato obsoleto. Cada run guarda contrato/revisión propios.
- El gate valida **todas** las rutas antes de cualquier bootstrap, registra
  `action.intended` y consume presupuesto. Después crea solo ancestros de las
  rutas de archivo autorizadas y revalida antes de devolver permiso al motor.
- En Linux, mkdir es de un solo componente, relativo a descriptores abiertos
  vía `/proc/self/fd`; los directorios se abren con `O_DIRECTORY|O_NOFOLLOW`, se
  comprueba identidad y ruta, sin `mkdir recursive` ni seguimiento de symlinks.
  La creación normal se registra en `workspace.parents_created`.

Limitaciones: requiere Linux con `/proc/self/fd` para crear padres nuevos;
sin ese soporte falla cerrado. Los directorios vacíos pueden persistir si la
escritura posterior falla; no se intenta borrarlos automáticamente. El gate
no es un sandbox del kernel: la escritura final la hace el motor autorizado.
Cambios hostiles concurrentes por procesos externos (incluido renombrar un
directorio abierto fuera del workspace) no están aislados por el lease SQLite.
La admisión de política/filesystem y la transacción SQLite no constituyen una
única transacción entre sistemas; el run/gate vuelven a comprobar autoridad.

## Checks declarados para el controlador

```text
node --test test/contract-revision.test.mjs test/contract-lint.test.mjs test/budget-amend.test.mjs test/routing.test.mjs
npm test
node scripts/benchmark-yc-revision.mjs
```

Las pruebas de revisión cubren CAS en conexiones y procesos CLI concurrentes,
rechazo activo/recuperación/terminal/hijos, dependencias desconocidas y ciclos,
rollback si falla auditoría, evidencia y eventos conservados, rechazo de verify
obsoleto, escapes/protegidos/symlinks/hardlinks, ausencia de mkdir al registrar
o revisar y bootstrap real del gate. Incluyen Edit/Write con los specs mínimos
del adaptador sin `checks`/`protect`. No se afirma su aprobación sin salida del
controlador. El judge GPT forma parte del cierre controlado.

## Benchmark comparativo acotado

`scripts/benchmark-yc-revision.mjs` adapta directamente `runNative` de
`evaluations/efficiency/native.mjs` y `execute` de `src/runtime.mjs`. Usa el
modelo real `openai/gpt-6.1-sol`, variante `medium`, un ensayo por brazo en
orden native → harness y el mismo fixture de suma, objetivo y check Node con
tres pruebas. No hay proveedor simulado ni fallback. Native comprueba por API
OpenCode `serve --pure` sin plugins, MCP ni instrucciones; harness ejecuta un
contrato direct en un store nuevo. Las conversaciones acreditan modelo y
variante observados; datos ausentes o distintos hacen fallar el check.

Cada brazo declara 90000 ms, 8 turnos, 16 herramientas y 40000 tokens como
máximos. El adapter valida además los contadores finales de ambos brazos y
ejecuta el mismo check externo, verificando estabilidad del fixture y que solo
cambió `sum.mjs`. Cualquier brazo incompleto, check fallido o exceso falla el
script; se conservan los fallos y no se calculan deltas sobre ellos. Los tokens
usan `spentTokens` del runtime; en native se valida su límite al finalizar, sin
reserva preventiva de cuota del proveedor.

La salida crea automáticamente un directorio nuevo fuera del repo mediante
`mkdtemp`, e imprime la ruta de evidencia. Conserva `configuration.json`,
`summary.json`, `report.md` y, por brazo, contrato, snapshots, resultado,
conversaciones, contadores y verificación externa; harness incluye tareas,
runs y eventos del store temporal. La configuración incluye fixture y hashes
de fuentes para reproducibilidad. Repositorios y DB son nuevos; los fixtures
usan `git init` sin commits ni staging. No se declara `git` en el contrato:
no se invoca la integración de commits ni se desactivan hooks. Se comprueba que
HEAD e índice del fixture permanecen iguales. No se escriben archivos
versionados del proyecto ni se utilizan otros worktrees o colas reales.

Límites: muestra de un ensayo por brazo y un fixture pequeño; no mide
específicamente latencia de `revise` ni acredita mejora general. Orden fijo,
calentamiento y caché del proveedor no controlados. Wall incluye motor, cierre
y verificación externa; excluye preparación del fixture. Harness incluye sus
checks iniciales/finales. Tokens reportados no equivalen a factura. El reporte
temporal registra estos límites y el delta harness − native solo cuando ambos
brazos completan. Estado en este executor: **no ejecutado**; el resultado
observable corresponde al check que invoque el controlador.
