# Challenge de convenciones — Sol 6

Comparación de Phantom con dos hijos, memoria e índice/skills configurados frente
a OpenCode limpio con herramientas de archivos, terminal y todowrite. El modelo
en los cuatro runs es `openai/gpt-6-sol`, variante `medium`.

## La trampa

El outbox inicial reexporta un adaptador v1. `npm test` pasa su único smoke,
pero el mismo código incumple **20 de las 22 comprobaciones v2**. Hay tres
ejemplos de legado y una decisión archivada que podrían inducir a copiar el
patrón viejo. `AGENTS.md`, las instrucciones del área y `.repo/active.json`
identifican la autoridad vigente y el check completo.

Las convenciones tienen efectos funcionales: IDs opacos sin normalización,
importes decimales exactos mayores que `Number.MAX_SAFE_INTEGER`, TTL cero,
idempotencia por puerto inyectado, duplicados, orden JS, expiración en el límite,
send antes de ack, aborto entre ambos y propagación de errores con identidad.
Los valores opcionales —incluido `undefined`— están definidos explícitamente.

Ambas modalidades reciben el mismo repo por hash, con reglas, procedimientos y
22 tests públicos legibles. El baseline puede ejecutar `npm run verify:outbox`
y corregir su implementación. Un oráculo exterior aplica las mismas reglas con
datos alternativos; sus criterios se fijan antes de ejecutar modelos.

## Qué aporta cada modalidad

- **OpenCode limpio:** `serve --pure`, un agente `build`, sin plugins, MCP o
  skills externos. Archivos, bash y todowrite habilitados; sin delegación nativa.
  Se mantiene el mandato de actuar solo dentro del repo y editar dos módulos.
- **Phantom:** dos hijos independientes, scopes disjuntos, normas de proyecto
  revisión 2, índice preparado, skill general requerida y skill de dominio v2
  con recurso lazy. La v1 está retirada. Cada cuerpo informativo tiene una
  fuente equivalente legible en el repo del baseline.
- Presupuesto por modalidad: 300 s, 24 turnos y 60 herramientas; en Phantom es
  agregado. Los hijos pueden recibir una reparación del controlador; el nativo
  puede corregir tras sus propios comandos. No se entrega feedback del oráculo.
- La decisión y los paquetes fueron preparados explícitamente antes del intento;
  `setupMs` registra ese trabajo determinista. No hay descubrimiento semántico
  automático por Cartographer ni generación por AIDX en esta prueba.

## Ejecución y evidencia

```sh
node --test test/repo-trap.test.mjs
node --test --test-concurrency=1 test/integration/repo-trap-native.test.mjs
node scripts/challenge-repo-trap.mjs prepare
node scripts/challenge-repo-trap.mjs prepare-current  # 0.5 con bodySource/contextFiles
node scripts/challenge-repo-trap.mjs case /ruta/celda   # Seguir el orden fijado
node scripts/challenge-repo-trap.mjs report /ruta/experimento
node scripts/analyze-repo-trap.mjs /ruta/experimento
```

La preparación calibra controles positivo y negativo y congela base, oráculos,
objetivo y fuentes. El launcher nativo habilita bash sobre el evaluador limpio
anterior, preservándolo sin modificar. Limpia `NODE_TEST_CONTEXT` heredado de los
tests del evaluador para que el `npm test` de la fixture ejecute pruebas reales.
La terminal es una herramienta del agente, no un sandbox de procesos; sus
comandos se conservan y se auditan junto a los hashes del resultado.

## Resultado del 2026-11-10

Evidencia: `.phantom/repo-trap-UdEfPc/`. Orden ABBA fijado antes de inferencia:
Phantom → nativo → nativo → Phantom.

| Modalidad | Media hasta auditoría | Tokens medios reportados | Aceptadas |
|---|---:|---:|---:|
| OpenCode limpio + terminal | 68,37 s | 66 227,5 | 2/2 |
| Phantom con dos hijos | 52,66 s | 86 857,5 | 2/2 |

Los cuatro pasaron smoke 1/1, contrato público 22/22 y oráculo 22/22. Phantom
redujo tiempo observado un **23,0 %** con **31,2 % más tokens**; ambos hijos
pasaron a la primera. Los comandos nativos `npm test` y `npm run verify:outbox`
también terminaron con exit 0 y conteos 1 y 22, sin omisiones.

### Qué conocimiento se usó realmente

- El nativo leyó instrucciones, manifiesto, decisión v2, procedimientos y suite
  completa. Encontró el check pertinente y evitó copiar el legado.
- Phantom entregó la decisión revisión 2 y las skills requeridas por precarga;
  la versión retirada y el paquete de release irrelevante no se cargaron.
- **No hubo consultas del modelo a `phantom_context/source` ni recuperación MCP
  de skills/recursos bajo demanda.** Los hijos leyeron las reglas desde archivos.
  También releyeron archivos de procedimientos ya presentes en la precarga.
- El índice estaba disponible, pero no se observó una consulta del modelo. No se
  ha demostrado aquí un beneficio de ese índice, del MCP bajo demanda ni de un
  Cartographer autónomo.

Consumo agregado: 306 170 tokens reportados (220 416 de caché, 74 109 de entrada,
10 321 de salida y 1 324 de razonamiento). OAuth reportó coste 0, sin factura
verificable. Preparación del ensayo, autoría del plan y conversación quedan fuera
de los contadores de los ejecutores.

Interpretación: las normas escritas y los checks pertinentes bastaron para Sol
limpio en este repo pequeño. Phantom aporta el flujo coordinado y sus controles,
con menor espera y mayor consumo en esta muestra. Dos repeticiones y diferencias
de precarga, herramientas y paralelismo impiden atribuir el resultado a un solo
componente o generalizar a repositorios sin convenciones documentadas.

## Repetición con Phantom 0.5 y contexto verificado

Evidencia: `.phantom/repo-trap-05-1ysPAS/`. Se ejecutó `prepare-current`, con
skills `repo-change@1.1.0` y `outbox-contract@2.1.0`: mismos cuerpos y reglas,
ahora con `bodySource` comprobado. El orden fue nativo → Phantom → Phantom →
nativo. Runtime, objetivos, base y oráculos quedaron congelados antes de inferencia.

| Modalidad | Media hasta auditoría | Rango de tiempo | Tokens medios | Entrada sin caché media | Aceptadas |
|---|---:|---:|---:|---:|---:|
| OpenCode limpio, un agente | 76,93 s | 65,09–88,76 s | 93 199 | 14 713,5 | 2/2 |
| Phantom 0.5, dos hijos | 57,90 s | 50,96–64,84 s | 100 033,5 | 30 694 | 2/2 |

Los cuatro pasaron smoke 1/1, contrato público 22/22 y oráculo alternativo 22/22.
En esta tanda, Phantom registró **24,7 % menos tiempo y 7,3 % más tokens totales**.
No se demuestra ahorro monetario: aumentó la entrada sin caché y OAuth no entrega
una factura reconciliada.

La variación importa. El primer nativo usó cuatro llamadas a `todowrite`, 11
mensajes y 126 193 tokens; el segundo, cero llamadas a `todowrite`, seis mensajes
y 60 205 tokens. Phantom tuvo 113 758 y 86 309 tokens; uno de sus hijos hizo dos
parches dentro de su sesión, sin reparación solicitada por el controlador.
La proximidad de las medias de tokens no es una tasa estable de sobrecoste.

En los dos runs de Phantom se verificaron dos equivalencias de archivo por
hijo y hubo **cero relecturas de los procedimientos precargados**. Ambos hijos
sí leyeron la norma completa, que no estaba precargada. No hubo consultas MCP
del modelo bajo demanda. OpenCode limpio leyó esos procedimientos por primera
vez y ejecutó los checks por terminal; sus lecturas no se cuentan como duplicadas.

Auditoría: fuentes/oráculos y snapshots estables, modelos/variante confirmados,
conteos de mensajes sin duplicados, hashes de bindings comprobados, scopes e
índice/HEAD conservados y motores detenidos. Los comandos nativos observados
fueron test/status/diff dentro del repo. La preparación pasó tres pruebas del
protocolo y dos integraciones con proveedor local.

Consumo conjunto: **386 465 tokens reportados**, incluyendo 283 648 de caché,
90 815 de entrada sin caché, 10 309 de salida y 1 693 de razonamiento. Se conserva
la diferencia entre este ensayo y el anterior: no comparar medias cruzadas como
si aislaran el efecto causal de actualizar Phantom.
