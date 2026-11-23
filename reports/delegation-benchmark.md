# Benchmark de delegación: protocolo

Compara OpenCode virgen (`--pure`, vía `runNative` de `evaluations/efficiency/native.mjs`) con el harness
(`Store` + `execute`, lane coordinated) y comprueba el reuso de entregas aceptadas. Este documento
describe el **protocolo**; no contiene resultados. Cada ejecución produce los suyos en su directorio de
evidencia y el revisor los interpreta allí.

## Comando

```sh
node scripts/benchmark-delegation.mjs                       # 1 repetición, ambos escenarios
node scripts/benchmark-delegation.mjs --repetitions 3       # entero entre 1 y 20
node scripts/benchmark-delegation.mjs --scenarios shared-context --out /ruta/fuera/del/repo
node --test test/benchmark-delegation.test.mjs              # unitarios puros (no lanzan motores)
```

- `--repetitions N` (default 1, 1–20), `--out DIR` (debe estar fuera del repositorio y vacío; por defecto
  `mkdtemp` en el directorio temporal del sistema), `--scenarios a,b` (`shared-context`, `accepted-retry`).
- No usa modelos ni credenciales reales y no instala nada. Imprime una línea JSON por brazo, luego la ruta de
  evidencia y el resumen JSON. Termina con código distinto de cero si un caso falla, falla un cierre
  (proveedor, leases, procesos de motor vivos) o se viola un oracle.
- Evidencia: `raw/<escenario>/rep-N-<brazo>/` (`row.json`, `fixture-requests.json` con las solicitudes
  recibidas, store, artefactos y worktrees del harness, sesiones native), `summary.json` y `report.md`.

## Proveedor fixture

Un servidor HTTP local (SSE, API compatible con OpenAI) responde de forma determinista. Conoce la respuesta
correcta y decide por solicitud:

1. Sin llamadas de herramienta previas y sin el documento común entregado: pide `read` de `docs/shared.md`.
2. Con el cuerpo **íntegro** del documento en `delegation.context` (estado `delivered`, hash y texto
   idénticos al declarado): edita directamente sin esa lectura.
3. Tras `read`: edita. Tras `edit`: responde el texto final.

No razona ni interpreta el documento. Los tokens que emite son **SINTÉTICOS**:
`prompt_tokens = ceil(bytes del cuerpo / 4)` y `completion_tokens = 20`.

## Escenario `shared-context`

Tarea pequeña con dos unidades independientes (`alpha.mjs`, `beta.mjs`) y un documento común. Mismo repositorio
inicial, mismo alcance, mismo objetivo por unidad y mismos checks externos (`alpha-check`, `beta-check`,
`check` conjunto) en todos los brazos:

| Brazo | Ejecución | Contexto común |
| --- | --- | --- |
| `native` | OpenCode `--pure` real, una sesión por unidad (secuenciales), checks externos ejecutados por el script | Solo el objetivo; el documento se lee con `read` |
| `harness-plain` | Card coordinada real, dos hijos aislados, preflight, integración y publicación | No |
| `harness-context` | Igual que `harness-plain` | `coordination.context` con el documento como fuente verificada |

Cada brazo/repetición usa su propio repositorio, store, worktrees, bases de OpenCode, contador de checks y
servidor fixture. El orden de brazos rota entre repeticiones.

**Atribución.** `harness-plain` frente a `native` mezcla orquestación, aislamiento por worktree, preflight,
integración, publicación y concurrencia 2; no es un efecto del contexto. El único contraste que aísla el
contexto común es `harness-context` frente a `harness-plain`.

**Oracle (todos los brazos).** El resultado final satisface la aserción externa de ambas unidades (ejecutada
fuera del contador); HEAD sin cambios; índice sin cambios staged; los únicos archivos rastreados modificados
son los dos del alcance; el documento común conserva su hash; el fixture no registró errores; ningún proceso de
motor sigue vivo. En `harness-context` ambas unidades deben haber recibido el cuerpo verificado; en los demás
brazos, ninguna.

## Escenario `accepted-retry` (solo harness)

Card coordinada con concurrencia 1 (alpha y luego beta), sobre el motor OpenCode real:

1. Primer intento: alpha se entrega y se acepta; el fixture hace que beta edite mal **a propósito**, su check
   falla y la card queda `blocked`.
2. Se desactiva la falla y se reintenta la **misma card** (`execute` sobre el mismo ID).

Se comprueba con eventos, store y solicitudes recibidas por el fixture (sin números esperados asignados a la
medición): alpha no recibe ninguna solicitud de modelo en el reintento y conserva un único intento propio;
beta sí; `child.reused` y `usage.reused` identifican solo a alpha; `usage.reports` del reintento contiene solo
reportes de beta, y `usage.history` conserva el primer intento; los checks conjuntos de integración y
publicación pasan y el resultado final es correcto. Se registran los intentos fallidos y el consumo por
intento; el consumo único suma cada intento una vez y **no** vuelve a sumar el recibo reutilizado.

No hay brazo native: OpenCode virgen no posee reuso de entregas aceptadas y no se fabrica esa comparación.
No se implementa un control de reinicio total.

## Métricas por brazo/repetición

`wallMs`, `requests` (solicitudes HTTP reales recibidas por el fixture), `turns` y `tools` (observados por el
motor/harness), `reads` (lecturas `read` completadas observadas en los mensajes del motor; el fixture cuenta las
suyas aparte y deben coincidir), `promptBytes` (suma de bytes de los cuerpos recibidos por el fixture, que
incluye historial acumulado y herramientas del motor), `tokensReported` (SINTÉTICOS), `checkExecutions`
(líneas escritas por los propios scripts de check al ejecutarse; incluye preflight, hijos, integración y
publicación en el harness), `childrenExecuted`/`childrenReused`. Un dato no observable es `null` (`n/d` en el
reporte), nunca cero inferido; `native` informa `null` en hijos. `wallMs` excluye preparar el repositorio y
el oracle final.

El resumen conserva todos los fallos, calcula medias solo con repeticiones válidas (oracle aprobado, métricas
íntegras y cierre limpio) y compara pares únicamente cuando ambos brazos de la repetición son válidos. La
evidencia de `--pure` (configuración efectiva: sin plugins, MCP ni instrucciones externas) y la versión del
motor provienen de `runNative` y se guardan en `summary.json`.

## Qué no mide

- No mide inteligencia, razonamiento ni latencia de un proveedor real: muestra overhead y trabajo redundante
  bajo carga determinista.
- No acredita factura ni ahorro monetario o cognitivo; los tokens son sintéticos.
- Una repetición pequeña no permite generalizar ni afirmar significancia estadística.
- El harness ejecuta trabajo adicional (aislamiento, preflight, integración, publicación) que native no
  tiene; el reporte lo muestra como diferencia observada, no como mejora ni regresión por sí misma.
