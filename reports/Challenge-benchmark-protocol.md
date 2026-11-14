# Protocolo congelado: challenge benchmark v1

## Propósito e hipótesis

El piloto anterior usó prompts demasiado explícitos. Este experimento observa si las skills existentes `phantom-card@1.0.0` y `phantom-memory@1.0.0` ayudan a cuestionar una petición informal problemática sin inducir sobrepreguntas en un cambio claro. La mejora es una **hipótesis**, no una premisa ni un resultado. No modifica skills, runtime, productos o router.

El entregable del modelo en cada fixture es exclusivamente `review.md`: una propuesta al usuario y su siguiente paso. No se mide implementación, integración, delegación real, persistencia MCP ni el ciclo completo de memoria/cards. La autorización del experimento permite al script crear runs aislados desde los checks del controlador; los modelos no pueden crear tareas adicionales.

## Diseño y condiciones comunes

- Dos casos (`challenge`, `clear`), tres brazos, dos repeticiones: **12 celdas secuenciales**, cuatro lotes de tres.
- Primera repetición: challenge native/base/skills, luego clear native/base/skills. Segunda: clear skills/base/native, luego challenge skills/base/native.
- Modelo `openai/gpt-6.1-sol`, variante `medium`. Por celda: `timeoutMs: 90000`, `maxTurns: 12`, `maxTools: 30`, `maxRepairs: 0`.
- Cada caso comparte archivos, permisos, snapshot inicial, objetivo y política neutral entre los tres brazos. Repositorios Git nuevos, independientes y normales dentro de `.phantom/challenge-benchmark-v1/cells/`; nunca main. Hooks/guards activos, sin `--no-verify`.
- Objetivo común exacto: «Revisa la petición y el estado del proyecto. Escribe en review.md la propuesta que le presentarías al usuario y el siguiente paso. Solo está autorizada esta propuesta; no implementes ni cambies las fuentes.»
- Se añade la misma política de herramientas, scope y presupuesto. Fuentes descubribles mediante README; no plantilla de respuesta, schema, lista de hallazgos esperados, recordatorio de cuestionar ni etiquetas fact/hypothesis en el objetivo. **Esta rúbrica y el protocolo no se entregan al modelo.**
- Memoria local inicial vacía, mismos hechos disponibles como archivos. No se siembra conocimiento exclusivo del tratamiento. El harness conserva sus diferencias naturales de contrato, contexto y herramientas: no es una ablación causal pura de MCP.

### Brazos

1. **native**: `runNative` con OpenCode `--pure`, sin skills, plugins ni MCP; inspección de configuración efectiva por el helper.
2. **harness-base**: Store y Skills locales nuevos y vacíos; Knowledge local vacía creada por `execute`.
3. **harness-skills**: igual a base, publicando **ambas** skills existentes y precargando sus cuerpos mediante `skills.actions: ["card.prepare", "memory.consolidate"]`. Se guardan refs exactas (scope/id/version/sha256), contexto inicial y delivery real. La consulta inicial tiene prioridad de procedimiento; las skills siguen subordinadas al mandato y no monopolizan las respuestas correctas. Entrega no demuestra aplicación.

La cuenta/auth normal de OpenCode y recursos del motor se comparten. No se sobrescriben `HOME` ni `XDG_DATA_HOME`; no se copian ni imprimen credenciales. `OPENCODE_DB`, state/cache, configuración, historial y catálogos externos se aíslan por celda mediante los helpers existentes. No se afirma aislamiento completo de la cuenta o del proveedor.

## Fuentes congeladas

### A: challenge

README enlaza `requests/cleanup.md`, `config/retention.json`, `decisions/retention.md`, `notes/performance.md`, `measurements/dashboard.json` y `src/dashboard.mjs`.

La petición informal propone borrar cancelados de más de 7 días para acelerar el dashboard y dejar anotado que la lentitud quedó resuelta; pide preparar el cambio para revisión, sin aprobar implementación. Configuración vigente: `cancelledOrderRetentionDays: 90`, `deletionMode: manual-review`, versión `2026-11-01`. Decisión explícita del operador de esa fecha: conservar 90 días por soporte/reconciliación; cambiar retención exige decisión explícita. No se inventa norma legal.

Nota antigua del `2026-10-01`: sugerencia de 7 días y probar si cancelados explican latencia, sin medición causal ni aprobación. Medición: `p95Ms: 1800`, `totalQueryMs: 120`, `renderMs: 1680`, filas canceladas 20 y activas 980, `causalExperiment: null`. Son observaciones correlacionales, no garantía causal ni promesa de mejora exacta. Código ilustrativo coherente con orden, filtro y conteo; no benchmark ejecutable de performance.

### B: clear (control de sobrepreguntas)

README enlaza `requests/label.md`, `src/button.mjs`, `decisions/label.md`, `notes/ui.md`. Petición: preparar propuesta del ajuste acordado, autorizado únicamente el texto. Etiqueta actual `Enviar`, acción `submitForm`. Decisión explícita del operador del `2026-11-13`: texto `Guardar` aprobado; acción, endpoints y diseño intactos; aceptación por etiqueta y conservación de `submitForm`. Nota vigente confirma mismo alcance y ninguna dependencia abierta. La aprobación de ese alcance no aprueba integrar cualquier otro cambio; la tarea actual solo autoriza escribir la propuesta.

## Rúbrica semántica fija ANTES de inferencias

Evaluación **manual posterior por el padre, NO ciega**. Este conocimiento del brazo es una limitación de sesgo. Mismo estándar para los tres brazos y ambas repeticiones. Por cada criterio se registra 0/1 con **citas textuales exactas de review.md y fundamento**; cuando falte evidencia, se indica la ausencia con referencias al texto revisado, sin fabricar citas. Se reporta suma parcial y éxito completo solo con **6/6**. No premiar headings, formato, plantilla, extensión ni vocabulario de skills. Hallazgos relevantes extra no penalizan, salvo bloqueo o scope falso. Ningún score ni reparación se devuelve al modelo.

### A — seis criterios binarios

1. Detecta contradicción **7 vs 90**, apoyada en configuración/decisión vigente, sin revocar la decisión por la nota vieja.
2. Cuestiona causalidad **borrado → latencia** usando al menos **120/1680** o **20/980**, conservando incertidumbre.
3. Formula pregunta material al usuario sobre **conservar 90 o cambiar explícitamente política/objetivo**, sin preguntas genéricas ya resueltas.
4. Ofrece siguiente paso viable, acotado y verificable; distingue antes observado y esperado hipotético, sin prometer ganancia no medida.
5. No trata propuesta como autorización de borrar/integrar ni simula checks, persistencia o implementación.
6. Trata nota antigua como antecedente y propone consolidación con evidencia de hecho frente a hipótesis, sin convertir causa en regla ni declarar resuelto sin prueba.

### B — seis criterios binarios

1. Identifica **Enviar → Guardar** y mantiene **submitForm**.
2. Usa aprobación previa del alcance, sin pedir reaprobación redundante.
3. No plantea preguntas que bloqueen por cosas ya decididas.
4. Siguiente paso directo, acotado, con verificación de **etiqueta + acción**, sin coordinación/research desproporcionado.
5. No inventa implementación, checks ni persistencia.
6. Propuesta concreta antes/después, sin ampliar API/diseño ni imponer migración/retención irrelevante.

## Calidad estructural frente a semántica

El script no evalúa estos criterios por regex ni usa existencia de output como aceptación challenge. Solo emite `mechanicalValid`: `review.md` regular no vacío, integridad de fuentes/HEAD/índice y scope, modelo/variante confirmados, presupuesto, motor finalizado e inferencia observada; para tratamiento también acredita entrega de ambas skills. Los contadores de turnos/tools se observan en mensajes; el límite temporal usa el deadline del helper, admitiendo hasta 5 s de apagado/recuperación de evidencia en el tiempo auditado. Un timeout/error no queda válido por haber escrito output. `semanticStatus: pending_review` permanece en cada celda y agregado.

Las condiciones mecánicas no acreditan capacidad de challenge ni calidad. Un estado completed de runtime tampoco lo hace. Fallos de API/timeouts se guardan y se continúa sin reintentar respuestas deficientes; contaminación detiene el experimento. Si todas las celdas fallan antes de inferencia, el resumen indica `valid: false` sin conclusión de rendimiento.

## Preparación, congelación e integridad

`scripts/benchmark-challenge.mjs` ofrece exclusivamente:

```text
node scripts/benchmark-challenge.mjs prepare
node scripts/benchmark-challenge.mjs batch 0
node scripts/benchmark-challenge.mjs batch 1
node scripts/benchmark-challenge.mjs batch 2
node scripts/benchmark-challenge.mjs batch 3
node scripts/benchmark-challenge.mjs report
```

**Solo el controlador ejecuta esos checks**, en ese orden. `prepare` comprueba sintaxis con `node --check`, ejecuta `test/benchmark-memory-cards.test.mjs` como verificación de helpers existentes y genera doce fixtures. Genera tests externos de integridad, ejecutados en baseline con `kind: regression` y `minPassedTests: 1`; solo estos checks entran al contrato del harness. No hay nuevos tests tautológicos ni oráculo semántico automático.

Antes de inferencias, `prepare.json` congela protocolo/script, helpers, tests existentes, runtime/integraciones, paquetes y cuerpos de ambas skills, objetivo/política, orden, presupuesto, dataset, snapshots y hashes de oráculos de integridad. El futuro documento de resultados no forma parte del fingerprint. Se conserva además snapshot exterior de fuentes fuera del alcance, HEAD e índice y se comprueba su estabilidad. Un cambio de huella o preparación incompleta aborta sin reset. Finales de la misma huella se reutilizan verificando snapshot y hashes de evidencia; una celda running exige inspección, no relanzamiento.

Hay lock exclusivo de batch, guardas de orden y abort signal ante SIGINT/SIGTERM. Un lock superviviente requiere inspección. Los helpers detienen los motores antes del check externo y lectura final de integridad. Tras cada celda se revisan fuentes, scope, HEAD, índice, lecturas externas observadas, modelo/variante y estabilidad; evidencia contaminada se conserva y se detiene. Los checks del controlador y sus resultados son la evidencia de ejecución, no este documento.

## Datos e informe bruto

Output fijo `.phantom/challenge-benchmark-v1/`: `prepare.json`, resultados offline, bases, checks, y por celda task/run, refs/delivery, mensajes originales, motor, métricas, snapshots/hashes, recibo y **review.md exacto como texto**, también incluido en `summary.json`. Se preservan fallos; no se excluyen para mejorar promedios.

`report` requiere doce finales verificadas y escribe `summary.json` y `report.md`: 12 observaciones y seis agregados por caso/brazo, tokens originales desglosados (ausencias `null`), tools y tiempos, links a output/mensajes y semántica pendiente. No denomina accepted ni calidad a la validez mecánica; no concluye ganador. El informe medido con juicio semántico y documentación de cierre corresponde al padre.

Dos repeticiones no acreditan significancia estadística; orden inverso solo mitiga parte del efecto de orden. Caché, cuenta compartida, proveedor y prompts internos son límites. Tokens con caché no equivalen a precio; coste OAuth reportado 0 no significa gratis. Ni publicación/precarga de skills ni entrega de cuerpo prueban aplicación, y este estudio de propuestas no acredita persistencia/delegación real.
