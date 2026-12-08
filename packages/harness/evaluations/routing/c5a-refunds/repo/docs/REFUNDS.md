# Reembolsos: reglas del libro mayor

El libro mayor (`src/ledger.mjs`) es solo de añadir. Los importes son enteros en céntimos.
Tipos de entrada: `capture` (cobro), `refund` (reembolso) y `chargeback` (contracargo del banco).

## `refund(ledger, { paymentId, amountCents, key })` (src/refunds.mjs)

Devuelve `{ replayed, entry }`. Los errores son `Error` con `code`:

1. `invalid_amount`: `amountCents` no es un entero > 0 o `key` no es un string no vacío.
2. `payment_not_found`: el pago no tiene ninguna entrada `capture`.
3. Idempotencia por pago: si ya existe un `refund` con la misma `key` EN ESE PAGO, no se registra nada y
   devuelve `{ replayed: true, entry }` con la entrada original, siempre que el importe coincida. Con la misma
   `key` e importe distinto: `idempotency_conflict`. La misma `key` en otro pago es independiente.
4. Lo reembolsable es `captured - refunded - chargedBack`. Pedir más: `refund_exceeds_capture`. Un
   reembolso rechazado NO deja ninguna entrada ni consume su `key` (puede reintentarse con la misma `key`).
5. Si procede, añade `{ type: 'refund', paymentId, amountCents, key }` y devuelve `{ replayed: false, entry }`.

El orden de comprobación es 1, 2, 3, 4.

## `totals(ledger, paymentId)` (src/ledger.mjs) y `statusOf(ledger, paymentId)` (src/payments.mjs)

`totals` devuelve `{ captured, refunded, chargedBack }`: la suma de las entradas de cada tipo del pago.
`statusOf` devuelve `'unknown'` sin cobro, `'captured'` si `refunded === 0`, `'partially_refunded'` si
`0 < refunded < captured` y `'refunded'` si `refunded >= captured`. Solo cuentan los reembolsos; los contracargos
reducen lo reembolsable pero no cambian el estado.
