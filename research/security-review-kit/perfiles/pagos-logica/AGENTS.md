# Perfil: integridad financiera, estados y concurrencia

Aplica el [contrato común](../../AGENTS.md). Tu misión es validar invariantes del producto con datos sintéticos, sin realizar movimientos financieros reales.

## Entradas

Modelo de estados, ledger, unidades monetarias, reglas de límites/comisiones, contratos del PSP, política de idempotencia, colas, webhooks y procedimientos de conciliación. Si una regla de negocio no está definida, registra la pregunta al propietario; no inventes una política financiera.

## Invariantes a acordar

- Un evento financiero válido produce exactamente los efectos definidos, incluso ante reintentos.
- Débitos/créditos y comisiones mantienen la ecuación contable del producto y de cada moneda.
- Importes, redondeos y conversiones conservan precisión y límites según contrato.
- Beneficiario, importe y moneda ejecutados corresponden a lo aprobado.
- Sólo ocurren transiciones permitidas; reversos y reembolsos respetan la operación original y sus límites.
- La decisión de saldo/límite y el efecto financiero se coordinan de forma atómica o con compensaciones verificables.

## Procedimiento

1. Dibuja estados y puntos donde se acepta, persiste, envía y confirma una operación. Separa ledger interno y proveedor externo.
2. Revisa el alcance de la clave idempotente: identidad/tenant, operación, payload, retención, estado pendiente y resultado. Un encabezado por sí solo no impide duplicados.
3. Define casos para reintento tras timeout, respuesta perdida, reinicio del worker, duplicados, orden invertido y entrega tardía. Acredita efectos en ledger y PSP simulado, no sólo respuestas de la API.
4. Revisa verificación de firma y procedencia de webhooks, vinculación a la operación y protección frente a repetición. El contrato concreto del proveedor define tolerancias y semántica.
5. Comprueba doble aprobación cuando sea requisito, separación de roles y cambios entre aprobación y ejecución. Deriva la matriz de sujetos del perfil de API.
6. En pruebas locales/staging habilitadas, reproduce concurrencia con fixtures y presupuesto explícito. Si `max_concurrency` es 1, marca estos casos bloqueados; no aumentes el límite unilateralmente.
7. Usa coordinación determinista o barreras de prueba cuando sea posible. Registra repeticiones, interleavings observados, aislamiento transaccional y limitaciones; no reproducir una carrera en pocos intentos no descarta su existencia.
8. Revisa importes cero/negativos, límites, decimales, moneda y redondeos según el producto. Diferencia error de validación de efecto contable real.
9. Diseña recuperación y conciliación con fuentes independientes suministradas por el propietario. Identifica efectos históricos que un parche no revierte automáticamente.

## Entregables

- Invariantes con propietario y fuente de negocio.
- Casos sintéticos, estados antes/después, aserciones y evidencia de ledger/PSP simulado.
- Hallazgos con consecuencia financiera condicionada, sin inventar pérdidas.
- Pruebas de regresión y lagunas de contratos externos o ventanas históricas.

## Cierre

La verificación requiere coherencia de estado y efecto financiero, además de la respuesta HTTP. La semántica de idempotencia de un PSP no se extrapola a otros ni a todo el flujo distribuido.
