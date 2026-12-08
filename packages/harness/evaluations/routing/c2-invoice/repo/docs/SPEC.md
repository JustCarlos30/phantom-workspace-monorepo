# Facturación: redondeo, reparto e importes

Todos los importes son enteros en céntimos. Los porcentajes son puntos básicos (bps): 10000 = 100 %.

## 1. `divRound(n, d)` (src/money.mjs)

División entera redondeada: devuelve `n / d` redondeado al entero más próximo; las mitades exactas
van al entero PAR. La regla es simétrica: el resultado para `-n` es el opuesto del de `n`
(`divRound(-25, 10) === -2`, `divRound(-35, 10) === -4`). `n` y `d` son enteros y `d > 0`
(si no, `RangeError`). Nunca devuelve `-0`.

## 2. `allocate(total, weights)` (src/allocate.mjs)

Reparte `total` (entero >= 0) en partes enteras proporcionales a `weights` (enteros >= 0, al menos
uno > 0; si no, `RangeError`). Cada parte recibe primero el suelo de su cuota exacta
`total * peso / sumaDePesos`; los céntimos que faltan se dan de uno en uno a las partes con mayor
resto fraccionario. Empates de resto: gana el mayor peso y, a igualdad de peso, el índice menor.
Una parte con peso 0 nunca recibe nada. La suma de las partes es siempre `total`.

## 3. `buildInvoice({ lines, discountBps })` (src/invoice.mjs)

Cada línea es `{ sku, units, unitCents, taxBps }`; `discountBps` es opcional (0 por defecto, entero
entre 0 y 10000, si no `RangeError`; sin líneas también `RangeError`).

1. `net = units * unitCents` por línea; `subtotal` es la suma de los netos.
2. `discount = divRound(subtotal * discountBps, 10000)` es el descuento TOTAL de la factura.
3. El descuento total se reparte entre las líneas con `allocate(discount, netos)` (pesos = netos).
   Si `subtotal` es 0, todos los descuentos de línea son 0.
4. `base = net - descuento de la línea`.
5. El impuesto se calcula por línea sobre la base ya descontada: `tax = divRound(base * taxBps, 10000)`.
6. `total = subtotal - discount + suma de impuestos`.

Devuelve `{ lines: [{ sku, net, discount, base, tax }], subtotal, discount, tax, total }`, con
`tax` igual a la suma de los impuestos de línea.
