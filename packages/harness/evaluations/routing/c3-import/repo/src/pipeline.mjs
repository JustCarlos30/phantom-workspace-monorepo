import { parseCsv } from './parse.mjs';
import { normalizeRow } from './normalize.mjs';
import { validate } from './validate.mjs';
import { report } from './report.mjs';

/** Importa un extracto CSV: devuelve aceptados, rechazados e informe. `today` es YYYY-MM-DD. */
export function importar(text, { today }) {
  const { header, rows } = parseCsv(text);
  const records = rows.map(row => normalizeRow(row, header));
  const { accepted, rejected } = validate(records, { today });
  return { accepted, rejected, report: report(accepted) };
}
