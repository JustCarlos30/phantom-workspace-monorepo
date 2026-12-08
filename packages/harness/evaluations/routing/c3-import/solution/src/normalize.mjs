// Contrato: docs/PIPELINE.md
const COLUMNS = ['fecha', 'concepto', 'importe', 'cuenta'];

function parseDate(text) {
  let year, month, day;
  let match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (match) [, day, month, year] = match;
  else if ((match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text))) [, year, month, day] = match;
  else return null;
  [year, month, day] = [Number(year), Number(month), Number(day)];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!days || day < 1 || day > days) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}


function groupsOk(text, separator) {
  const parts = text.split(separator);
  return /^\d{1,3}$/.test(parts[0]) && parts.slice(1).every(part => /^\d{3}$/.test(part));
}

function parseAmount(text) {
  const match = /^([+-]?)([0-9.,]+)$/.exec(text.trim());
  if (!match || !/\d/.test(match[2])) return null;
  const [, sign, body] = match;
  const dots = body.split('.').length - 1, commas = body.split(',').length - 1;
  let integer, decimals = '';
  if (dots && commas) {
    const decimal = body.lastIndexOf('.') > body.lastIndexOf(',') ? '.' : ',';
    const other = decimal === '.' ? ',' : '.';
    const at = body.lastIndexOf(decimal);
    const head = body.slice(0, at);
    decimals = body.slice(at + 1);
    if (head.includes(decimal) || !groupsOk(head, other)) return null;
    integer = head.split(other).join('');
  } else if (dots || commas) {
    const separator = dots ? '.' : ',';
    const count = dots || commas;
    const parts = body.split(separator);
    if (count === 1 && /^\d{1,2}$/.test(parts[1]) && /^\d+$/.test(parts[0])) { integer = parts[0]; decimals = parts[1]; }
    else if (groupsOk(body, separator)) integer = parts.join('');
    else return null;
  } else integer = body;
  if (!/^\d+$/.test(integer) || (decimals !== '' && !/^\d{1,2}$/.test(decimals))) return null;
  const cents = Number(integer) * 100 + Number(decimals.padEnd(2, '0'));
  return sign === '-' && cents !== 0 ? -cents : cents;
}

export function normalizeRow(row, header) {
  const names = header.map(name => name.trim().toLowerCase());
  const index = Object.fromEntries(COLUMNS.map(name => {
    const at = names.indexOf(name);
    if (at === -1) throw new Error(`normalize: falta la columna ${name}`);
    return [name, at];
  }));
  if (row.length !== header.length) return { error: 'columnas' };
  const date = parseDate(row[index.fecha].trim());
  if (date === null) return { error: 'fecha' };
  const cents = parseAmount(row[index.importe]);
  if (cents === null) return { error: 'importe' };
  const account = row[index.cuenta].trim().toUpperCase();
  if (!/^ES\d{2}-\d{4}$/.test(account)) return { error: 'cuenta' };
  const concept = row[index.concepto].trim().replace(/\s+/g, ' ');
  if (!concept) return { error: 'concepto' };
  return { date, concept, cents, account };
}
