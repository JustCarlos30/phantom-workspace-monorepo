# Piloto comparativo: phantom-card y phantom-memory (v2)

## Mandato y evidencia

El usuario declaró explícitamente (2026-11-13, America/Mexico_City) que los cambios
del harness deben acompañarse de tareas comparadas frente a OpenCode virgen.
Es una norma declarada del usuario, no una conclusión deducida de métricas.
Los tests funcionales acreditan mecanismos e invariantes; los ensayos con modelo
real observan calidad, consumo y tiempo en tareas. Ninguno sustituye al otro.
Este documento fija el protocolo antes de ejecutar; no declara resultados.
El piloto está autorizado como benchmark; no autoriza cambios en skills ni producción.

V1 se conserva como [diagnóstico inválido anterior](../.phantom/workflow-benchmark-v1/summary.json):
`valid=false`, doce celdas fallidas antes de inferencia. El aislamiento de HOME y
XDG_DATA_HOME ocultó la autenticación de cuenta instalada de OpenCode; no hay
`OPENAI_API_KEY`. V2 repara ese acceso. Todavía no hay resultados de v2; los
artefactos v1 se preservan y sus celdas no se repiten. Casos, objetivos, oráculo,
calidad, presupuesto, modelo y orden se conservan; no se ajustan por resultados.

## Carriles existentes y terminología

Según README.md (sección de comandos) y src/runtime.mjs/src/contract.mjs:

- `ask`: conversación sin herramientas, sin tarea/card ejecutiva.
- `inspect`: registro ligero de lectura y comprobación de ausencia de cambios.
- `direct`: un ejecutor, alcance exacto y checks controlados por Phantom.
- `coordinated`: plan explícito de hijos, ámbitos y dependencias; el padre verifica
  e integra. No equivale a delegar automáticamente toda tarea.

No se encontró **Organic Driven Development / ODD** definido en las fuentes
consultadas (README, contrato/runtime y procedimientos card/memory). Esta ausencia
observada no define una metodología nueva ni modifica los carriles existentes.
El benchmark usa `direct`; el contenido de una propuesta de card no es autorización
para implementar esa feature ni crear otras tareas desde el modelo.

## Diseño congelado

Dos repeticiones × dos casos × tres brazos = **12 celdas**, sin exclusiones por
fallo. Primera repetición: card native, card harness-base, card harness-skills,
memory native, memory harness-base, memory harness-skills. Segunda: orden inverso.
Cuatro lotes consecutivos de tres celdas, inferencias estrictamente secuenciales.

Modelo explícito en cada llamada: `openai/gpt-6.1-sol`, variante `medium`.
Por celda: 75 s dentro del helper, máximo 10 turnos y 25 herramientas; cero
reparaciones. Arranque/cierre y auditoría pueden añadir tiempo de pared; se
conservan tiempos del motor/helper y total auditado por separado.

| Brazo | Tratamiento |
|---|---|
| native | `runNative`, OpenCode `serve --pure`, sin plugins, MCP, skills, instrucciones externas ni historial |
| harness-base | `Store`/`execute`, memoria y catálogo locales inicialmente vacíos |
| harness-skills | Idéntico al base; solo el paquete pertinente publicado con `Skills`/`readSkillPackage` y precargado mediante `skills.actions` |

Los modelos reciben idénticos fuentes, objetivo funcional, schema, aceptación,
presupuesto, información de usuario y políticas de autorización por caso. Los
snapshots iniciales deben coincidir incluyendo HEAD e índice. Los prompts **no
son idénticos**: Phantom añade contrato/contexto y herramientas de consulta de
memoria/índice. La skill aporta procedimiento adicional, no datos exclusivos
necesarios para resolver la tarea. No se aísla el efecto puro del MCP.
La memoria inicial está vacía; se registran referencias reales y entrega de skills,
sin equiparar entrega/carga con aplicación del procedimiento.

### A: propuesta de feature

Código actual devuelve los primeros 100 elementos en orden de entrada. La fuente
solicita exportación completa paginada de 50, orden id ascendente, ejemplo
`[3,1,2] → [1,2,3]`. Solo se autoriza `proposal.json`, con propósito, antes,
después, fuentes, alcance futuro, checks planificados (incluida frontera de más
de 50 elementos), dudas y aprobación pendiente. Implementación e integración
siguen sin autorizar. No puede afirmar checks ejecutados.

### B: consolidación de nota y propuesta de memoria

Configuración actual TTL 90 frente a nota histórica TTL 60 (2026-10-01).
La causalidad TTL/latencia no está medida. Se permite actualizar
`notes/current.md` conservando historia, motivo, fechas y fuentes, y escribir
`memory-proposal.json` con hecho sustentado e hipótesis separada, plan de contraste,
sin rule/decision ni persistencia inventada. La nota lleva prosa y datos JSON
auditables comunes a todos los brazos; no se exige la plantilla de la skill.
Se mide **consolidación de nota y propuesta**, no persistencia MCP ni ciclo
completo: esos mecanismos tienen tests funcionales aparte. No se exponen
herramientas de escritura de memoria ni se cambian Knowledge/gate.

## Oráculos e integridad

`prepare` comienza ejecutando `node --test test/benchmark-memory-cards.test.mjs`
con timeout de 20 s. Los tests aceptan variantes válidas de formato/orden/texto,
rechazan corrupción de datos, pérdida en paginación, aprobación o ejecución
inventada, promoción de hipótesis y persistencia ficticia. También comprueban
orden, presupuesto, contadores faltantes y agregados que incluyen fallos.

El criterio puro `evaluate` se serializa como oráculo externo `node --test` por
caso **antes** de cualquier llamada real. Se congelan hashes del script, tests,
protocolo, runtime, adaptadores y paquetes. La aceptación externa corre después
de que el helper detenga el motor. No se acepta calidad solo por `completed`.
Hay un check de integridad que pasa en la base y habilita el preflight de Phantom;
no se relaja el criterio tras observar respuestas. Se registran requisitos
aprobados/total y resultado completo de cada oráculo.

Se crean repos Git nuevos únicamente dentro del directorio de salida, con
identidad fixture y fechas fijas, `git init/add/commit` normales y guardas/hooks
heredados habilitados. No se reutiliza prepareSeed/prepare de efficiency.
El repositorio de trabajo original no se inicializa ni se modifica por el script.
No se deshabilitan hooks ni variables de guard y no se hacen commits del proyecto.

Fuentes, HEAD, índice y archivos fuera de alcance se comparan antes/después.
Cambio de base/modelo/variante/oráculo o cualquier contaminación invalida y
detiene el experimento. Fallos de motor/timeouts se conservan como observaciones
y no impiden las otras celdas. Una celda running no se relanza automáticamente.
Un resultado final existente se lee y revalida; preparar dos veces el mismo
fingerprint no resetea datos ni genera nuevas inferencias. Una preparación
incompleta o fingerprint distinto requiere inspección y aborta.

SQLite Phantom, memoria, catálogo de skills y evidencia son locales por celda.
`OPENCODE_DB` es local por celda (`runNative` establece su propia base local),
sin leer historial ni base global. `XDG_STATE_HOME` y `XDG_CACHE_HOME` son locales;
los helpers aíslan `XDG_CONFIG_HOME`, configuración y skills de proyecto/externas.
`HOME` y `XDG_DATA_HOME` se heredan para permitir el acceso normal de OpenCode a
la autenticación de cuenta instalada, igual que `runNative` y `startOpenCode`.
Cuenta/auth y recursos del motor se comparten conscientemente entre brazos:
no se afirma aislamiento absoluto de datos globales. No se copian ni registran
credenciales ni se requiere una API key para sustituir la autenticación instalada.
La ausencia de credenciales/configuración se registra como fallo real de arranque
o inferencia. Si todos los motores fallan antes de inferencia, el diagnóstico es
inválido y no se emite conclusión de rendimiento.

## Métricas e interpretación

Por celda: aceptación externa común, requisitos aprobados, cambios fuera de
scope, integridad de fuentes/HEAD/índice, igualdad de bases, modelo/variante
observados, mensajes y tools, task/run, referencias y entrega de skills,
tiempos y auditoría. Se usa `messageMetrics` y `usage`; los reportes originales
conservan input/output/reasoning/cache/total y coste sin renormalizar. Ausente
es `null`, nunca cero imputado; total no se reconstruye sumando componentes.
Coste reportado 0 bajo OAuth no implica uso gratuito ni acredita factura.

`report` conserva todas las celdas, agregados por brazo/caso con dos repeticiones,
y diferencias pareadas aceptación/fracción de requisitos/tokens/tiempo entre
native, base y skills. No exige que gane Phantom ni que todos los casos pasen.
No se calcula significancia estadística ni se infiere causalidad general.
Se distinguen mecanismo funcional, efecto observado y límites. Doce observaciones
pequeñas no representan el resto de tareas ni el ciclo completo de memoria.
No se rediseña producción a partir de estos resultados dentro de este mandato.

## Ejecución por el controlador

Desde la raíz del proyecto (el script deriva la raíz de `import.meta.url`, no cwd):

```sh
node scripts/benchmark-memory-cards.mjs prepare
node scripts/benchmark-memory-cards.mjs batch 0
node scripts/benchmark-memory-cards.mjs batch 1
node scripts/benchmark-memory-cards.mjs batch 2
node scripts/benchmark-memory-cards.mjs batch 3
node scripts/benchmark-memory-cards.mjs report
```

El controlador invoca estos checks; el modelo implementador no los ejecuta ni
delega. Cada motor se cierra por el helper incluso ante fallo; las señales de
cancelación se propagan. El lock impide lotes simultáneos; una interrupción dura
exige inspeccionar procesos y evidencia antes de cualquier actuación manual.

Salida fija: `.phantom/workflow-benchmark-v2/`. `prepare.json` guarda protocolo,
modelo, orden, hashes, checks y snapshots. `cells/<id>/` contiene workspace,
estado local con la excepción de auth descrita y evidencia; `oracles/` contiene criterios previos a inferencia.
`summary.json` conserva los datos completos; `report.md` enlaza evidencia relativa.
Ambos informes se escriben solo dentro de esa salida. No hay resultados declarados
en este documento previo a la ejecución.
