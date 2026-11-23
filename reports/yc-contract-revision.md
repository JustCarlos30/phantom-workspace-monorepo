# YC: revisión nativa de contratos direct

## Entrega y evidencia disponible

Cambio preparado en el worktree del encargo. No se ejecutaron shell, motores,
checks ni benchmark desde el executor. El controlador aportó una ejecución de
`npm test` fallida: su salida registra las pruebas nuevas de revisión pasando y
fallos en tres pruebas de escritura del adaptador Claude Code. La reparación 1
corrige el acceso a `checks`/`protect` ausentes en los specs mínimos del gate,
manteniendo las protecciones declaradas y la validación completa de contratos.
Se añade cobertura directa del gate para ese caso, sin lanzar motores.
La repetición de checks y la comparación real con OpenCode limpio quedan
pendientes del controlador.
No hay mediciones observadas para atribuir mejoras de tiempo, tokens o calidad.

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

## Procedimiento reproducible para terminal YaCayo

Usar el prefijo argv de `tasks(operation: "runtime")` cuando corresponda. Estos
comandos se ejecutan después de disponer de este cambio en el CLI autorizado;
no son una instalación ni una modificación del estado real en esta entrega.

1. Consultar la tarea con el mismo directorio de datos que usa la terminal:

   ```text
   node /ruta/al/checkout/bin/phantom.mjs --data /ruta/al/estado show task_ID
   ```

2. Copiar **solo** el objeto `contract` a `/ruta/contract-revised.json`. Mantener
   todos sus campos salvo `scope`, `checks`, `dependencies`. Declarar cada
   archivo exacto, comandos de checks reproducibles dentro del repo y IDs de
   dependencias existentes. No hacen falta mkdir previos. Leer
   `contractRevision` del resultado (`1` si no existe).

3. Revisar con el número realmente leído, por ejemplo si fue `1`:

   ```text
   node /ruta/al/checkout/bin/phantom.mjs --data /ruta/al/estado revise task_ID --from /ruta/contract-revised.json --revision 1 --reason "Corregir scope, checks y dependencias del encargo YC"
   node /ruta/al/checkout/bin/phantom.mjs --data /ruta/al/estado events task_ID
   node /ruta/al/checkout/bin/phantom.mjs --data /ruta/al/estado show task_ID
   ```

   Si hay CAS fallido, volver a leer y reconciliar los cambios. No sustituir el
   número automáticamente. Si está running/verifying/recovering, resolver ese
   intento por el flujo de control existente antes de revisar.

4. Iniciar un intento nuevo con el modelo GPT declarado, si procede:

   ```text
   node /ruta/al/checkout/bin/phantom.mjs --data /ruta/al/estado run task_ID --model openai/gpt-6.1-sol --variant high
   ```

   `revise` no ejecuta modelos. Si el contrato declara modelo/judge, debe ya
   declarar GPT conforme al mandato del operador; este comando no cambia esos
   campos. `verify` no permite aceptar el contrato revisado usando una
   recuperación de la revisión anterior.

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

## Pruebas declaradas (ejecución a cargo del controlador)

```text
node --test test/contract-revision.test.mjs test/contract-lint.test.mjs test/budget-amend.test.mjs
npm test
```

Las pruebas nuevas cubren CAS en conexiones y procesos CLI concurrentes,
revisión activa/recuperación/terminal/hijos rechazada, dependencia desconocida
y ciclos, evidencia previa y eventos conservados, rechazo de verify obsoleto,
escapes/protegidos/symlinks/hardlinks, ausencia de mkdir al registrar/revisar y
bootstrap real del gate. No se afirma que hayan pasado sin salida observada.

## Benchmark reproducible pendiente

El script existente `scripts/benchmark-check-reuse.mjs` admite un brazo
`native` que usa `evaluations/efficiency/native.mjs`: OpenCode `serve --pure`,
configuración/sesiones/repos/DB nuevos, sin plugins, MCP ni instrucciones
Phantom; verifica contaminación por API. El brazo `harness-cache` usa el runtime
actual. Para el controlador, desde este checkout, con salida nueva fuera del
repo/estado real:

```text
node scripts/benchmark-check-reuse.mjs --arms native,harness-cache --model openai/gpt-6.1-sol --variant high --repetitions 2 --suite-ms 2000 --out /tmp/yc-contract-revision-benchmark-UNICO
```

Elegir un directorio aún inexistente. No incluir `harness-main`: no se necesita
crear un worktree de otra referencia. El script usa repos temporales semilla y
clones para commits de sus fixtures; no modifica HEAD ni hooks del proyecto
objetivo. Conserva `summary.json`, `report.md`, configuración efectiva, mensajes,
contadores, verificación externa y resultados por tarea. Confirmar en esa
evidencia que todos los modelos observados son GPT y la variante es high.

Estado observado: **no ejecutado en este intento**. El benchmark disponible
mide tres correcciones secuenciales pequeñas, con suite de espera controlada;
no ejercita `revise` ni prueba causalmente su seguridad. Las pruebas CLI/store
cubren esa semántica. Dos repeticiones no permiten generalizar rendimiento;
registrar fallos, datos ausentes y caché del proveedor sin inferir ceros ni
mejoras. Esta comparación pendiente impide dar por cumplido el benchmark.
