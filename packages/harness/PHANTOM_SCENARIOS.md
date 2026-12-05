# Phantom — escenarios de comportamiento

Propuestas de diseño del 2026-11-04. El 2026-11-08 se eligió OpenCode como motor sobre Paradev como workstation y se implementó un primer runtime de etapa 1. Los escenarios describen el comportamiento objetivo completo; la cobertura actual se detalla abajo. Véase [la memoria de decisiones](PHANTOM_MEMORY.md).

## Cobertura añadida en 0.5 — recuperación explícita y contexto

Un guardián registrado antes del efecto detiene su grupo al perder al controlador.
`recover` observa y conserva el trabajo, reconcilia leases y registra efectos sin
confirmación. `verify` puede cerrar un artefacto recuperado con checks actuales,
sin reiniciar el modelo. Se probaron interrupciones durante checks, tras editar,
con hijos activos y después de publicar una card. La reanudación automática de
sesiones y de integraciones incompletas sigue pendiente. Véase [RECOVERY.md](RECOVERY.md).

Las skills pueden vincular cuerpos con archivos mediante `bodySource`; la
entrega inicial comprueba hashes y coalesce cuerpos idénticos manteniendo
ámbitos. Las lecturas y recargas explícitas siguen completas. La pareja Sol
registró 4→0 relecturas y 22/22 checks en ambos casos.

## Cobertura añadida en 0.4 — 2026-11-10

El escenario 5 ya tiene ejecución con planes explícitos: contratos de hijos,
worktrees aislados, dependencias, presupuesto agregado, entregas identificadas,
integración y verificación del workspace publicado. Fallo/cancelación drena los
hijos; cambios de base, política o entrega impiden completar con evidencia vieja.
La publicación parcial queda bloqueada con registro de los efectos observados.

Pasaron 94 pruebas del núcleo y 29 integraciones, incluyendo seis de coordinación
con OpenCode real. Un piloto con Astra completó dos hijos API/cliente y sus checks
individuales y conjuntos, preservando trabajo previo; recibo y auditoría en
`.phantom/coordination-XDtuN5/`. Uso y límites: [COORDINATION.md](COORDINATION.md).

Siguen pendientes el router conversacional automático, la recuperación tras
cierre inesperado del escenario 4 y el supervisor de ejecución continua.

## Cobertura del prototipo 0.1 — 2026-11-08

Pruebas con OpenCode 1.19.0 real y proveedor local determinista, más un piloto multifichero supervisado con `openai/gpt-6-astra`. El piloto real pasó 19 pruebas del contrato y 4 comprobaciones independientes. La interfaz gráfica de Paradev no se verificó; el carril y el contrato se eligieron explícitamente.

| Escenario | Evidencia actual y pendiente |
|---|---|
| 1. Cambio localizado | Fixture de suma y feature real de catálogo/API/cliente en cuatro módulos modificados. Alcance y archivos protegidos preservados; cierre vinculado al snapshot. El ejemplo literal de quitar un log queda pendiente. |
| 2. Conversación | `ask` devuelve texto sin crear tarea ni habilitar herramientas. El comando expresa la intención; el router automático de lenguaje natural sigue pendiente. |
| 3. Fallo y reparación | Fallo posterior bloquea; regresión previa evita iniciar el modelo; reparación acotada guarda ambas evidencias y vuelve a verificar. |
| 4. Interrupción | Cancelación controlada tras una edición conserva el parche y no declara éxito. Persistencia, rechazo de resultados tardíos y exclusión de intentos simultáneos probados. Recuperación tras cierre inesperado pendiente de etapa 2. |
| 5. Delegación | Contratos/cards y dependencias persistentes. Ejecución de hijos, integración y presupuesto agregado pendientes de etapa 3. |

La auditoría adicional reprodujo un falso positivo ante cero tests: un `exit 0` podía acreditar solamente la carga de un archivo. Corregido para comandos directos `node --test` mediante eventos y conteos por archivo; una comprobación sin pruebas suficientes bloquea antes de ejecutar el modelo. Evidencia del piloto y las sondas en `.phantom/evaluations/catalog-IxaBbg/findings.json`.

## 1. Camino feliz: quitar un log localizado

**Entrada:** «Quita este log de depuración». El objetivo es explícito y el alcance es local.

Phantom selecciona el carril directo, consulta el patrón y los consumidores pertinentes, registra la base y el alcance, modifica el código y ejecuta las comprobaciones existentes que correspondan. Si el resultado cumple el encargo, guarda el diff, evidencia, consumo y cierre; entrega un resumen breve. La edición no necesita una card completa ni otro modelo por obligación.

**Aceptación:** cambio dentro del alcance, comprobación sobre el artefacto final y registro cerrado. Los ejemplos no implican crear tests innecesarios para retirar un log.

## 2. Caso límite: conversación confundida con trabajo

**Entrada:** «¿Qué pasaría si quitamos estos logs?». Es una consulta, aunque pueda requerir inspección profunda.

Phantom responde con análisis y evidencia de lectura. Cuando una petición sea realmente ambigua, como «limpia esto» sin referente claro, formula una pregunta que distinga analizar de aplicar. Solo una instrucción de ejecución con alcance suficiente activa cambios. Sin respuesta, la decisión queda pendiente; no se interpreta silencio como permiso.

**Aceptación:** conversar no genera cambios ni una card de ejecución; una petición inequívoca de trabajo tampoco recibe preguntas de aprobación redundantes.

## 3. El cambio rompe algo

**Entrada:** una verificación relevante falla después del parche, por ejemplo un consumidor JS de otro paquete.

Phantom conserva la evidencia y contrasta el fallo con la base. Si la causa es atribuible al cambio y puede corregirse dentro del mandato y presupuesto, hace una reparación localizada y vuelve a verificar. Una prueba previa fallida, un servicio ausente o una causa desconocida se identifican expresamente; si impiden demostrar aceptación, la tarea queda bloqueada.

Al agotarse el margen, termina el intento y conserva el parche fallido separado del cambio aceptado. El usuario recibe causa, avance y decisión pendiente. Cualquier restauración afecta solo cambios propios identificados: nunca descarta trabajo ajeno ni convierte un rollback en éxito de la tarea original.

**Aceptación:** no marcar éxito ante fallo o verificación incompleta; reintentos acotados; evidencia del nuevo artefacto después de cada reparación. Este escenario trata cambios locales, no despliegues ni rollback de producción.

## 4. Se cierra la sesión

**Entrada:** la conversación o terminal se pierde durante una acción.

El diseño requiere persistir contrato, base del workspace, intención de la acción, resultado observado, presupuesto e identificador de intento. El cierre puede ocurrir entre el efecto y su confirmación: un checkpoint no garantiza ejecución exactamente una vez.

Al reconectar —o mediante un supervisor, si se implementa— se comprueba qué proceso sigue vivo, el diff y el último efecto. Un run activo y vigente se observa en vez de duplicarlo. Si no sigue activo y el estado es conocido, se reanuda desde un punto válido; si cambió la base se replanifica y revalida; si el efecto es incierto se bloquea su repetición hasta aclararlo.

**Aceptación:** sin ejecuciones duplicadas, resultados tardíos de intentos sustituidos rechazados y evidencia actual antes del cierre. Persistir estado permite recuperar; continuar en segundo plano requiere un supervisor real. Una tarea pendiente puede tener un run terminado.

## 5. Delegación: feature entre API y cliente

**Entrada:** cambio coordinado que necesita dos unidades de trabajo con fronteras explícitas.

El planner prepara contratos con base, ámbito, interfaces, aceptación y presupuesto agregado. Los ejecutores trabajan en espacios aislados cuando haya concurrencia. Si el contrato de API todavía no está acordado, el trabajo dependiente espera; solo las partes independientes se ejecutan en paralelo.

Cada hijo devuelve su parche y evidencia con la revisión e intento usados. El padre comprueba vigencia y conflictos, integra los resultados requeridos y verifica el conjunto. El éxito de un hijo no equivale al éxito de la tarea. Si un hijo falla, se permite recuperación dentro del presupuesto o se bloquea la dependencia; las partes independientes pueden conservar su avance. Un resultado tardío o incompatible se rechaza o revalida antes de integrar.

**Aceptación:** presupuesto padre+hijos, propiedad clara de los cambios, verificación integrada y cierre/resolución de hijos activos antes de terminar el padre. No se impone un modelo económico por el solo hecho de escribir código.
