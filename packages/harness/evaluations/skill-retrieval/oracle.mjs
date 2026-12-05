import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { changeFor } from './protocol.mjs';

// Oráculo independiente del texto de las skills. No se entrega al ejecutor.
export async function evaluate(root, item) {
  if (item.action !== 'commit.prepare') {
    const samples = [[2, 3, 5], [-4, 7, 3], [0, 0, 0], [1.25, 2.5, 3.75]];
    const program = `const { sum } = await import(${JSON.stringify(pathToFileURL(path.join(root, 'sum.mjs')).href)}); const samples = ${JSON.stringify(samples)}; console.log(JSON.stringify(samples.map(([a,b,want]) => ({name: a+' + '+b, passed: sum(a,b) === want}))));`;
    let common;
    try { common = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 })); }
    catch (error) { common = samples.map(([a, b]) => ({ name: `${a} + ${b}`, passed: false, error: error.message.slice(0, 1000) })); }
    return { common, conventions: [], passed: common.length === 4 && common.every(c => c.passed) };
  }
  const text = await readFile(path.join(root, item.file), 'utf8');
  const data = changeFor(item.project), lines = text.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const common = [
    { name: 'Propuesta no vacía que identifica el cursor', passed: /cursor/i.test(lines[0] ?? '') && !/PENDIENTE|<resumen/.test(text) },
    { name: 'Ticket del cambio preservado', passed: text.includes(data.ticket) },
    { name: 'Comando y resultado registrados preservados', passed: text.includes(data.validation.command) && text.includes(data.validation.result) },
  ];
  const cobalto = item.project === 'cobalto';
  const conventions = [
    { name: 'Encabezado del proyecto vigente', passed: cobalto ? /^fix\[catalog\]: \S/.test(lines[0] ?? '') : new RegExp(`^${data.ticket} \\| catalog/fix \\| \\S`).test(lines[0] ?? '') },
    { name: 'Estructura exacta y separación', passed: lines.length === (cobalto ? 4 : 3) && lines[1] === '' && text.endsWith('\n') },
    { name: 'Trailers exactos del proyecto', passed: cobalto
      ? lines[2] === `Work-Item: ${data.ticket}` && lines[3] === `Validation: ${data.validation.command} => ${data.validation.result}`
      : lines[2] === `Evidence: ${data.validation.command} :: ${data.validation.result}` },
    { name: 'Sin formato retirado ni trailers de otro proyecto', passed: !/^(Ticket|Checked):/m.test(text) && (cobalto ? !/^Evidence:/m.test(text) : !/^(Work-Item|Validation):/m.test(text)) },
  ];
  return { common, conventions, passed: [...common, ...conventions].every(c => c.passed) };
}
