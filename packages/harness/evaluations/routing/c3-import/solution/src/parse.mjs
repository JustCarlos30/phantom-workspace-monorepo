// Contrato: docs/PIPELINE.md
function splitLine(line, number) {
  const fields = [];
  let i = 0;
  for (;;) {
    while (i < line.length && /\s/.test(line[i])) i++;
    if (line[i] === '"') {
      let value = '';
      i++;
      for (;;) {
        if (i >= line.length) throw new Error(`csv: comilla sin cerrar en la línea ${number}`);
        if (line[i] === '"') {
          if (line[i + 1] === '"') { value += '"'; i += 2; continue; }
          i++;
          break;
        }
        value += line[i++];
      }
      while (i < line.length && /\s/.test(line[i])) i++;
      if (i < line.length && line[i] !== ',') throw new Error(`csv: carácter inesperado tras comilla en la línea ${number}`);
      fields.push(value);
    } else {
      const end = line.indexOf(',', i);
      const stop = end === -1 ? line.length : end;
      fields.push(line.slice(i, stop).trim());
      i = stop;
    }
    if (i >= line.length) return fields;
    i++; // coma
    if (i >= line.length) { fields.push(''); return fields; }
  }
}

export function parseCsv(text) {
  const lines = text.split(/\r\n|\n|\r/);
  const parsed = [];
  lines.forEach((line, index) => { if (line.trim() !== '') parsed.push(splitLine(line, index + 1)); });
  if (!parsed.length) return { header: [], rows: [] };
  const [header, ...rows] = parsed;
  return { header: header.map(name => name.trim()), rows };
}
