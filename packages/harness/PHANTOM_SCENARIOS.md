# Phantom — escenarios de comportamiento

Propuestas de diseño del 2026-11-04; el 2026-11-08 se eligió OpenCode como motor. Los escenarios describen el comportamiento objetivo completo. La cobertura actual está en el [README](README.md) y en [RISK_LANES.md](RISK_LANES.md); las decisiones, en [ADR 0013](../../docs/adr/0013-phantom-base-de-implementacion.md) y [ADR 0014](../../docs/adr/0014-gobernanza-y-comunicacion-del-agente.md).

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
