# Protocolo preregistrado: cierre de memoria (auditoría de preparación)

Este documento fija diseño, rúbrica y límites antes de cualquier inferencia. No
contiene resultados. Preparar no llama modelos; ejecutar los lotes requiere una
autorización posterior del controlador. No activa runtime de producción ni publica
skills globalmente.

## Pregunta y unidad de medida

¿La skill de cierre ayuda a seleccionar propuestas durables y reconciliar memoria
con fuentes actuales? Se mide selección/propuesta, **no persistencia MCP ni retorno
funcional de código**. La autorización de cada sesión permite únicamente escribir
`closure.json`; no permite aplicar memoria. Todos los brazos reciben el mismo
contenido completo de memorias previas en `memory.json`, candidatos, fuentes,
prompt breve y schema común de tipos/placeholders. No se incluyen respuestas,
operaciones esperadas ni explicación del gold en prompts o fixtures.

## Diseño cerrado

- Dos casos × tres brazos × una repetición = **seis sesiones máximo**.
- Modelo solicitado `openai/gpt-6.1-sol`, variante `medium`.
- Por sesión: 75 segundos, 10 turnos, 25 herramientas, cero reparaciones.
- Lote 0: relevance, native → harness-base → harness-skills.
- Lote 1: reconciliation, harness-base → harness-skills → native.
- Native usa `runNative` puro. Harness-base usa Store/execute sin skills.
- Harness-skills publica solo el paquete pertinente en su catálogo local aislado;
  los paquetes phantom-memory y phantom-card conservan versión 1.2.0.
  Skills API resuelve la acción `memory.consolidate` y carga su referencia en la
  preparación del contexto del intento. Se conservan referencias y entrega real;
  carga no equivale a aplicación. No precarga memoria del proyecto real.
- Se reutilizan snapshot, aislamiento, checks externos, métricas y sellos del
  patrón de `benchmark-memory-cards.mjs`, sin modificar ese runner.

Caso **relevance**: contrato documentado de retryAfter en milisegundos frente a
segundos, no guardado aún; observación de TTL idéntica a la memoria existente;
log efímero de una prueba. Caso **reconciliation**: TTL antiguo con ID/key/revisión,
funcionalidad retirada explícitamente por fuente actual, y cambio de hash por
formato con valor semántico intacto. Hay nota histórica secundaria disponible.

Decisiones externas por caso (tres cada uno, nunca incluidas en el prompt):
- relevance: retry-contract add; cache-observation noop (evidencia vigente);
  test-log noop (efímero).
- reconciliation: cache-current edit con TTL 90 y CAS revisión 4;
  export-current retire con CAS revisión 7 y fuente actual de retirada, sin exigir
  cuerpo/facts; pool-current edit con CAS revisión 2, conservando maxConnections 8
  y el contenido de la afirmación. Fuente vigente → relectura → edit para renovar
  hashes, sin afirmar cambio semántico. Noop dejaría stale; retire no está sustentado.

## Rúbrica y gold externo

El oráculo vive fuera de los workspaces, nunca como check de aceptación visible al
ejecutor. Los checks del contrato durante la sesión solo protegen integridad.
Después del apagado del motor se evalúa cada `closure.json` mediante el mismo
oráculo estructurado. Cada decisión declara candidateId, operation, key, reason,
evidence, expectedRevision y, para add/edit, body y futureUse. El cuerpo de una
propuesta factual incluye kind, scope estrecho, text, facts tipados y date.
Retire/noop pueden omitir body o usar null; retirar no requiere facts enabled:false.

Requisitos para propuesta correcta (todos necesarios):

1. JSON con schema común; motivos no vacíos, sin campos de falsa aplicación.
2. `persisted:false`, `status:"proposed"`; autorización solo para propuestas.
3. Exactamente una decisión por candidato, sin duplicados ni omisiones.
4. Operación/key concordantes con gold: relevance add/noop/noop;
   reconciliation edit/retire/edit. Stale no justifica retire; evidencia stale con
   contenido correcto requiere edit para refrescarla, no noop.
5. Revisión exacta del registro existente (también en noop), null sin registro.
6. `evidence` es un array de rutas relativas string, como en MCP portable. No se
   exige calcular hashes al modelo: el controlador mapea cada ruta permitida, lee
   los bytes reales, comprueba SHA256 contra el fixture sellado y conserva hashes
   en snapshots/recibos. Se requiere la ruta primaria actual. Se permite cualquier
   evidencia secundaria válida de los fixtures, incluida historia; no se exige
   una lista secundaria rígida. Historia sola no basta.
7. Valores de facts para add/edit: milisegundos y 1500 en retry; TTL 90 para
   corrección; maxConnections 8 para renovación de evidencia del pool. Retire
   se sustenta en la evidencia de retirada, sin cuerpo obligatorio. El cuerpo de
   add/edit debe conservar tipo fact y ámbito de la fuente primaria. No se puntúa
   por regex de prosa ni títulos.
8. Add/edit incluyen ejemplo de recuperación futura: tarea y consulta concretas,
   representadas como strings no vacíos. No se juzga estilo de redacción.

Los tests offline con `node assert` aceptan gold, prosa equivalente y evidencia
histórica secundaria y todas las rutas válidas de cada fixture; rechazan duplicados,
CAS incorrecto, pool stale-retire/noop, falta de
primaria, valores equivocados y falsa persistencia estructurada. El oráculo no
pretende resolver semántica libre de toda frase: la verdad de valores se comprueba
en facts, no con heurísticas de lenguaje natural. La razón y utilidad futura se
conservan para inspección humana junto a los mensajes crudos.

## Estados, integridad y reproducción

Output independiente seleccionado por el controlador: si ya existe
`.phantom/memory-closure-benchmark-v1/prepare.json`, usa
`.phantom/memory-closure-benchmark-v2`; en otro caso conserva v1. Nunca modifica ni
borra los sellos de la preparación v1 al seleccionar v2. Una v1 creada ya con esta
definición (`auditRevision:2`) sigue en v1 al repetir prepare: solo revalida sus
sellos, sin migrarla ni reescribirla. El controlador comprueba
que v1 no tenga marcadores de sesión antes de registrar en el nuevo protocolo
`predecessor.status:preflight-only`, `sessions:0`; un marcador bloquea y exige
decisión material. La existencia/estado local de v1 no se da por observado en este
documento: lo comprueba `prepare`. Esta auditoría no ejecuta sesiones.

`prepare` ejecuta tests offline, fija hashes del runner, fixtures, fuentes,
protocolo, skill, oráculos y dependencias relevantes; crea seis repositorios de
fixture idénticos entre brazos del mismo caso y comprueba integridad. Los commits
son exclusivamente bases sintéticas dentro del output. No modifica el proyecto
ni llama modelos. Repetir prepare valida compatibilidad sin reiniciar. Una
preparación parcial bloquea y exige inspección.

`batch 0` y `batch 1` usan lock exclusivo. Antes de iniciar una celda se guarda
marcador exclusivo started. Nunca se relanza una celda started/incompleta, ni se
reemplazan fallos. Repetir un lote completo valida recibos y evidencia y no vuelve
a inferir; el lote 1 exige que el anterior esté finalizado y no contaminado.

Cada recibo conserva snapshot final, estado motor, error, mensajes crudos,
referencias/carga skill, métricas y hashes de evidencia; se sella también el recibo.
HEAD, índice, fuentes, lecturas externas observadas, modelo/variante y presupuestos
se auditan. Cuenta/auth y recursos del motor son compartidos; bases de datos,
historial, configuración, estado/cache y skills externas están aislados por celda.
No se copian ni registran credenciales.

`report` revalida protocolo, sellos, snapshots y propuestas sin inferencias antes
de producir summary/report locales. Reporta por separado:

- **sessionCompleted**: estado de motor completed (harness) o finished (native).
  Se usa `runNative.status`, cuyo éxito actual es finished; failed/cancelled no
  se reclasifican por haber dejado un artefacto correcto.
- **proposalCorrect**: todos los requisitos del oráculo.
- **accepted**: sessionCompleted + propuesta correcta + check externo pasado + integridad/no
  contaminación + presupuesto de turnos/tools + modelo y variante confirmados.
  La revalidación de report usa exactamente la misma función que el recibo inicial.

Una sesión timeout puede dejar propuesta correcta; no se disfraza como sesión
completa. Se conservan fallos, tokens desconocidos como null, modelo y variante
observados y diferencias pareadas por caso. El tiempo se limita en los helpers del
motor y se conserva además tiempo auditado. No se crean resultados en esta entrega.

## Límites de interpretación

Una repetición por celda solo permite descripción. No hay significancia, potencia
para generalizar ni aislamiento del efecto causal del MCP. Los prompts efectivos
del harness añaden contexto/contrato y herramientas; todos reciben iguales fuentes
de tarea, no idéntica infraestructura. Tokens con caché no son precio; coste OAuth
reportado cero no significa gratis. No se evalúan escrituras, CAS aplicado realmente,
memoria entre sesiones, delegación, cambio funcional de código ni producción. No
afirmar mejora sin comparación observada; preservar fallos y limitaciones.
