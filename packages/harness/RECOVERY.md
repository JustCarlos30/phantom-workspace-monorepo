# Recuperación de ejecuciones — Phantom 0.6

La ejecución gestionada requiere Linux con `/proc`. Cada intento registra la
identidad de su controlador y sus procesos antes de habilitarlos. Un guardián
mantiene el grupo de cada motor, check o comando de creación de worktrees; si
se pierde el controlador, termina ese grupo. Con systemd, cada árbol corre además
en un scope propio con topes de memoria y CPU, y cada proceso lleva la marca
`PHANTOM_OWNER`. La recuperación del registro es explícita y conserva los archivos
y la evidencia.

## Recorrido

```sh
phantom recovery-status            # Intentos activos o pendientes de reconciliar
phantom recovery-status task_ID
phantom recover task_ID
phantom show task_ID
phantom verify task_ID             # Si el artefacto ya puede satisfacer el contrato
```

Desde el checkout puede usarse `node bin/phantom.mjs` con los mismos argumentos.
Conserva el `--data` del intento original.

- **`recover`:** comprueba que el controlador original terminó, espera al cierre
  de los grupos registrados y captura snapshots, diferencias, parches posibles
  y acciones cuya intención no tuvo confirmación. No vuelve a ejecutar acciones
  del agente ni checks. El intento queda `interrupted`, la tarea `blocked`, y
  se libera su lease solo con procesos reconciliados y observación estable.
  Tarea e intento guardan `cause: "interrupted"` y un `next` que propone
  `verify` o un `run` nuevo (tras `--abandon`, `cancel`).
- **`verify`:** crea un intento nuevo, sin modelo, y vuelve a ejecutar los checks
  declarados sobre el artefacto recuperado. Comprueba alcance, índice/HEAD,
  políticas, skills y estabilidad. Puede cerrar como `completed` sin gastar otro
  turno de inferencia. El intento interrumpido conserva su historia.
  Si un check falla, se puede corregir el artefacto dentro del mismo mandato y
  ejecutar `verify` otra vez; cada comprobación conserva su intento y la base
  recuperada. Los cambios de normas o de alcance requieren revisar el contrato.
- **`run`:** inicia una ejecución nueva explícita cuando aún falta trabajo.
  Recibe el workspace actual; no reenvía ciegamente las acciones antiguas.

Los checks son comandos de confianza: `verify` los ejecuta de nuevo y pueden
tener efectos propios. `recover` solo observa el trabajo y su estado. Si la
interrupción ocurrió antes de tener bytes originales fiables, el informe indica
que no puede construir un parche; no fabrica una base.

Si el contrato exige judge, `verify` falla con `judge_required` salvo que ya
exista un veredicto aprobado para el mismo snapshot (se reutiliza sin llamar al
modelo). `verify ID --judge [--model proveedor/modelo]` permite cerrar la tarea
sin ejecutor: tras pasar los checks con el snapshot estable, invoca solo al judge
sobre el parche del artefacto (modelo: `judge.model` del contrato o, si falta,
`--model`). Un veredicto aprobado completa la tarea; uno rechazado deja
`blocked` con `judge_rejected` y sus ítems, y un fallo del judge, `judge_failed`.

## Workspace o worktree desaparecido

Si el directorio del intento fue borrado, `recover` normal no puede observarlo:
conserva el lease y deja la recuperación `unresolved`. Para cerrar explícitamente
ese registro sin atribuirle evidencia recuperada:

```sh
phantom recover task_ID --abandon
phantom cancel task_ID               # Cancelación posterior opcional
```

`--abandon` admite tanto un intento `running` como uno `recovering` tras una
observación fallida. Exige que **todos los miembros activos** del árbol tengan
owner `gone` o `reused`, registro de procesos observable y todos sus procesos
`quiet`, y que sus workspaces estén ausentes con `ENOENT`. Si algún workspace
existe, rechaza el abandono e indica usar `recover` normal; otros errores de
acceso no cuentan como ausencia. No toma control de owners vivos o desconocidos.

El informe `artifacts/<run>/recoveries/<claim>/report.json` registra
`state: "abandoned"`, la ausencia del workspace, los procesos observados y las
acciones `action.intended` sin `action.observed`. No fabrica snapshots, parches
ni evidencia de cambios: mantiene `effectsReplayed: false` y `modelsCalled: 0`.

El cierre transaccional marca los intentos activos como `interrupted`, con
`recovery.state: "abandoned"`, bloquea sus tareas con el motivo
`Workspace desaparecido; sin evidencia observable`, libera sus leases y emite
`recovery.abandoned`. Cancela hijos `ready` que no arrancaron y conserva las
entregas terminales. Una tarea abandonada admite `cancel`; `verify` la rechaza
porque el abandono no es una reconciliación del artefacto.

## Cards con hijos

La recuperación se coordina desde el padre. Espera a que los grupos activos estén
resueltos, conserva las entregas completadas y cancela hijos que no arrancaron.
Los worktrees privados permanecen disponibles para revisión.

Una card ya publicada puede verificarse con las entregas anteriores si todos sus
hijos habían completado y sus snapshots siguen vigentes. Se registra
`recoveryOf` y `reusedChildrenOf`. Una card con hijos incompletos permanece
bloqueada: `verify` no inventa sus entregas ni publica automáticamente un candidato
parcial. Revisa los parches y prepara el siguiente intento según lo que falte.

### Reintentar con entregas aceptadas

Un `run` explícito sobre una card `blocked` (también tras `recover`) reutiliza las
entregas aceptadas de **esa** card sin volver a llamar al modelo y ejecuta solo lo
que falta. El intento nuevo referencia los hijos antiguos en
`run.children[].reusedFrom` (productor, hijo, intento previo y cadena completa) sin
modificar sus registros; `recoveryTree`, `recover` y `verify` reconocen ese árbol
mixto, y un `verify` posterior hereda la procedencia de cada enlace.

Política ante evidencia vieja: antes de ejecutar o publicar se revalida base,
entradas, contrato, checks, snapshot y archivos del worktree, alcance, evidencia
aprobada, política y skills (detalle en
[COORDINATION.md](COORDINATION.md#reintentos-y-fallos-locales)). Una entrega
obsoleta, corrupta o con base distinta **bloquea** el intento con diagnóstico en
`reuse.json`; no se acepta ni se re-ejecuta en silencio. Si el intento anterior
publicó parcialmente (`publicationObserved`), el reintento se bloquea con
`reuse_blocked` hasta que uses `recover`/`verify` y revises el workspace: el estado
parcial no se toma como base nueva.

Limitaciones: el gasto de cada intento queda en su run (`usage.history` lo resume y
conserva la labor fallida; lo desconocido es `null`); los límites siguen siendo por
intento y no hay tope acumulado. No se mide ahorro frente a OpenCode virgen.

## Scopes y barrido de huérfanos

Si hay sesión de usuario de systemd, cada motor, check o creación de worktree corre
en un scope de `phantom.slice` con `MemoryMax` y `CPUWeight`. Por defecto: checks
4G y peso 50, motores 3G y peso 100, worktrees 1G y peso 100. `PHANTOM_MEMORY_MAX` y
`PHANTOM_CPU_WEIGHT` cambian el tope general; `PHANTOM_MEMORY_MAX_CHECK` (o `_ENGINE`,
`_WORKSPACE`) lo cambian por tipo. `PHANTOM_CGROUPS=0` desactiva los scopes. Sin
systemd todo sigue igual, solo con grupos de procesos. Un Phantom anidado, por
ejemplo dentro de un check, se queda en el scope que ya lo contiene.

El scope alcanza lo que escapa del grupo con `setsid`. La marca `PHANTOM_OWNER`
identifica la instancia, el intento y el proceso dueño de cada proceso.

```sh
phantom processes-sweep --dry-run   # Qué terminaría, sin tocar nada
phantom processes-sweep [--json]
```

El barrido solo toca scopes y procesos con la marca de esta instancia (`--data`)
cuyo controlador ya no existe, o cuyo intento terminó y registró el proceso como
cerrado. Usa el mismo criterio de controlador que `recover`. Primero detiene los
scopes; después manda TERM y luego KILL por PID, siempre con la identidad
comprobada. `run`, `verify` y `live` barren automáticamente antes de empezar; un
fallo del barrido solo avisa y nunca bloquea el comando. `PHANTOM_SWEEP=0` lo
desactiva.

## Identidad y exclusión

La identidad incluye máquina, arranque, namespace, PID y tiempo de creación.
Un PID reutilizado no identifica al proceso antiguo. `recover` no mata PIDs
por conjetura ni toma control de un controlador vivo. Una reclamación atómica
impide dos recuperaciones simultáneas; una recuperación interrumpida puede ser
tomada por otra cuando su propietario ya no está activo.

La creación de procesos usa una barrera IPC: registro de intención → guardián
preparado → identidad persistida → autorización → ejecución. El guardián señala
su propio grupo mientras mantiene su identidad viva. Los comandos que dejan
descendientes activos en ese grupo al terminar se rechazan y se drenan.

## Evidencia y límites

- `run.owner` y `run.processes`: identidad, intención, autorización y desenlace.
- `processes/process_ID.json`: recibo del guardián, disponible aunque muera el
  controlador. `enginePid` identifica al líder del grupo gestionado.
- `recoveries/recovery_ID/report.json`: observaciones, efectos sin confirmación,
  procesos, parches y diagnóstico de la recuperación.
- `prompt-context.json` y los demás artefactos del intento original se conservan.
- Los contadores admitidos de turnos/herramientas sobreviven. El uso remoto que no
  llegó a consolidarse puede quedar `unavailable_after_crash`; no equivale a cero.

Una identidad antigua incompleta, otro host/namespace, procesos no resueltos o
un workspace imposible de observar conservan el bloqueo en `recover` normal.
Solo la ausencia `ENOENT` admite el abandono explícito descrito arriba.
Los intentos de 0.4 sin
identidad/registro de procesos requieren revisión manual. Si se pierde también
el guardián y quedan procesos vivos, se mantiene el lease; no hay liberación
forzada basada solo en un número de PID.

Los comandos deben trabajar en primer plano. Sin systemd, un proceso que salga del
grupo gestionado queda fuera del guardián; con scopes, el barrido lo alcanza por su
cgroup o por la marca `PHANTOM_OWNER`. Los contenedores no se cubren: corren bajo
`dockerd`, fuera del árbol del intento. Este mecanismo no es un sandbox para comandos
que cambien de privilegios o produzcan efectos externos. No demuestra ejecución
exactamente una vez ni recupera automáticamente el estado de servicios remotos.
Tampoco reanuda una sesión de modelo ni implementa el supervisor continuo de fase 4.

Pruebas: `npm run test:recovery`. Incluyen SIGKILL durante checks y después de
editar/publicar, procesos que ignoran TERM, cambios ajenos, normas corregidas,
competencia entre recuperadores y verificación sin inferencia.
