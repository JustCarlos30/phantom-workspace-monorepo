# Importador de movimientos bancarios: contrato común

`src/pipeline.mjs` encadena cuatro módulos independientes. Cada uno solo conoce las formas de datos de este
documento; no se importan entre sí.

```
texto CSV -> parseCsv -> { header, rows } -> normalizeRow (por fila) -> validate -> report
```

## 1. `parseCsv(text)` (src/parse.mjs) -> `{ header: string[], rows: string[][] }`

- Líneas separadas por `\r\n`, `\n` o `\r`. Las líneas vacías o solo con espacios se ignoran, pero cuentan
  para el número de línea física (1-based) de los errores.
- La primera línea no vacía es la cabecera (nombres recortados, sin cambiar mayúsculas). Sin ninguna línea
  no vacía: `{ header: [], rows: [] }`.
- Campos separados por comas. Un campo cuyo primer carácter no blanco es `"` es entrecomillado: su contenido
  llega hasta la comilla de cierre, `""` dentro vale una comilla y puede contener comas; el contenido NO se
  recorta. Tras la comilla de cierre solo se admiten blancos antes de la coma o del fin de línea; otro
  carácter lanza `Error('csv: carácter inesperado tras comilla en la línea N')`. Sin comilla de cierre lanza
  `Error('csv: comilla sin cerrar en la línea N')`.
- Los campos sin comillas se recortan. Una línea con `k` comas produce `k + 1` campos (los vacíos incluidos).

## 2. `normalizeRow(row, header)` (src/normalize.mjs) -> `{ date, concept, cents, account }` | `{ error }`

- Las columnas se localizan por nombre en `header` (sin distinguir mayúsculas): `fecha`, `concepto`,
  `importe`, `cuenta`. El orden es libre y las columnas extra se ignoran. Si falta una, lanza
  `Error('normalize: falta la columna NOMBRE')`.
- Si `row.length !== header.length`, devuelve `{ error: 'columnas' }`.
- Se valida en este orden y se devuelve el primer fallo como `{ error: 'fecha' | 'importe' | 'cuenta' | 'concepto' }`.
- `fecha`: `D/M/YYYY` (día y mes de 1 o 2 dígitos) o `YYYY-MM-DD` (2 dígitos). Debe ser una fecha de calendario
  real (años bisiestos incluidos). Resultado `YYYY-MM-DD`.
- `importe`: signo opcional (`-` o `+`) y luego dígitos con separadores `.` y `,`; ningún otro carácter.
  - Con ambos separadores, el ÚLTIMO es el decimal y el otro tipo debe ser de millares: grupos de exactamente
    3 dígitos tras un primer grupo de 1 a 3 dígitos.
  - Con un solo tipo de separador: si aparece una vez y le siguen 1 o 2 dígitos, es el decimal; si aparece una
    vez y le siguen exactamente 3 dígitos tras 1 a 3 dígitos, es de millares (`1.234` vale 1234); si aparece varias
    veces, todos son de millares con la regla de grupos de 3.
  - La parte decimal tiene 1 o 2 dígitos (`1,5` vale 150 céntimos). Cualquier otra combinación es error.
  - `cents` es un entero con signo; `-0` se normaliza a `0`.
- `cuenta`: se recorta y se pasa a mayúsculas; debe cumplir `ES` + 2 dígitos + `-` + 4 dígitos.
- `concepto`: se recorta y las secuencias de blancos internos se reducen a un espacio; no puede quedar vacío.

## 3. `validate(records, { today })` (src/validate.mjs) -> `{ accepted, rejected }`

`records` es la lista de resultados de `normalizeRow` (con posibles `{ error }`); `today` es `YYYY-MM-DD`.
`row` es el número de fila de datos, 1-based, dentro de `records`. Para cada registro, en orden y con la
primera regla que aplique:

1. Si es `{ error }`: rechazado con `reason` = ese error.
2. `cents === 0`: rechazado con `reason: 'cero'`.
3. `date > today` (comparación de textos ISO): rechazado con `reason: 'futura'`.
4. Duplicado de un registro YA ACEPTADO con la misma clave `fecha|cuenta|cents|concepto en minúsculas`:
   rechazado con `reason: 'duplicado'`. Un registro rechazado nunca cuenta como original de un duplicado.
5. Si no, aceptado: `{ row, date, concept, cents, account }`.

`accepted` y `rejected` (`{ row, reason }`) conservan el orden de las filas.

## 4. `report(accepted)` (src/report.mjs) -> informe

```
{ count, balanceCents,
  byAccount: [{ account, count, totalCents }],            // orden ascendente por cuenta
  byMonth:   [{ month: 'YYYY-MM', incomeCents, expenseCents }] }  // orden ascendente por mes
```

`incomeCents` suma los importes positivos y `expenseCents` suma los valores absolutos de los negativos (número
positivo). `balanceCents` es la suma de todos los importes. Sin registros: ceros y listas vacías.
