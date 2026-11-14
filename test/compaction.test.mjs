import test from 'node:test';
import assert from 'node:assert/strict';
import { capToolOutput, compactionContext } from '../integrations/opencode/compaction.mjs';
import phantomGuard from '../integrations/opencode/guard.mjs';

test('capToolOutput conserva salidas pequeñas y el límite exacto', () => {
  for (const text of ['', 'lectura pequeña', 'x'.repeat(32000)]) {
    const bytes = Buffer.byteLength(text);
    assert.deepEqual(capToolOutput('read', text), { text, originalBytes: bytes, deliveredBytes: bytes, truncated: false });
  }
});

test('capToolOutput conserva herramientas no lectoras y valores que no son texto', () => {
  const text = 'resultado\n'.repeat(10000);
  for (const tool of ['edit', 'write', 'apply_patch', 'phantom_context', 'phantom_source', 'phantom_skills_load', 'skills', 'bash']) {
    assert.deepEqual(capToolOutput(tool, text), { text, originalBytes: Buffer.byteLength(text), deliveredBytes: Buffer.byteLength(text), truncated: false });
  }
  for (const value of [undefined, null, { content: 'dato' }]) {
    assert.deepEqual(capToolOutput('read', value), { text: value, originalBytes: 0, deliveredBytes: 0, truncated: false });
  }
});

test('capToolOutput recorta lectores por líneas con cabeza, cola y conteos exactos', () => {
  const lines = Array.from({ length: 1000 }, (_, index) => `${String(index).padStart(4, '0')} contenido\n`);
  const text = lines.join(''), maxBytes = 1000;
  for (const tool of ['read', 'grep', 'glob', 'list']) {
    const result = capToolOutput(tool, text, { maxBytes });
    const marker = result.text.split('\n').find(line => line.startsWith('[Phantom:'));
    assert.equal(result.truncated, true);
    assert.ok(result.text.startsWith(lines[0]));
    assert.ok(result.text.endsWith(lines.at(-1)));
    assert.match(marker, /usa read con offset\/limit o un patrón grep más específico/);
    const [, omittedLines, omittedBytes] = marker.match(/se omitieron (\d+) líneas y (\d+) bytes/);
    const kept = result.text.split('\n').filter(line => line && line !== marker);
    assert.equal(Number(omittedLines), lines.length - kept.length);
    assert.equal(Number(omittedBytes), Buffer.byteLength(text) - Buffer.byteLength(kept.map(line => `${line}\n`).join('')));
    assert.ok(kept.every(line => lines.includes(`${line}\n`)));
    assert.equal(result.originalBytes, Buffer.byteLength(text));
    assert.equal(result.deliveredBytes, Buffer.byteLength(result.text));
    assert.ok(result.deliveredBytes <= maxBytes + Buffer.byteLength(`${marker}\n`));
  }
});

test('capToolOutput es determinista y respeta presupuestos personalizados', () => {
  const text = 'línea repetida\n'.repeat(10000);
  const options = { maxBytes: 700, headRatio: 0.8, tailRatio: 0.8 };
  const first = capToolOutput('read', text, options);
  assert.deepEqual(capToolOutput('read', text, options), first);
  const marker = first.text.split('\n').find(line => line.startsWith('[Phantom:'));
  assert.ok(first.deliveredBytes <= options.maxBytes + Buffer.byteLength(`${marker}\n`));
});

test('capToolOutput cuenta UTF-8 sin partir caracteres ni líneas CRLF', () => {
  const line = 'áé漢字🙂\r\n', text = line.repeat(200);
  const result = capToolOutput('read', text, { maxBytes: 200 });
  assert.equal(result.originalBytes, Buffer.byteLength(text));
  assert.ok(result.originalBytes > text.length);
  assert.equal(result.deliveredBytes, Buffer.byteLength(result.text));
  assert.ok(result.text.startsWith(line));
  assert.ok(result.text.endsWith(line));
  assert.ok(!result.text.includes('\uFFFD'));
  assert.ok(result.text.split('\n').filter(part => part && !part.startsWith('[Phantom:')).every(part => part === line.slice(0, -1)));
});

test('capToolOutput omite una línea indivisible que supera el presupuesto', () => {
  const result = capToolOutput('read', '🙂'.repeat(1000), { maxBytes: 100 });
  assert.match(result.text, /^\[Phantom: se omitieron 1 líneas y 4000 bytes;/);
  assert.equal(result.text.split('\n').length, 2);
  assert.equal(result.truncated, true);
});

test('compactionContext ancla objetivo literal, alcance, checks y editados ordenados sin duplicar', () => {
  const goal = 'Objetivo literal\ncon sus detalles.';
  const edited = ['z.mjs', 'a.mjs', 'z.mjs'];
  const context = compactionContext({ goal, scope: ['z.mjs', 'a.mjs'], checks: [
    { name: 'Aceptación', kind: 'acceptance', argv: ['node', '--test', 'ruta con espacios.mjs'] },
    { name: 'Sin kind', argv: ['node', 'check.mjs'] },
  ], edited });
  assert.equal(context.length, 1);
  assert.match(context[0], /^Estado anclado por Phantom \(no lo resumas, se reinyecta\)/);
  assert.ok(context[0].includes(`Objetivo literal:\n${goal}`));
  assert.ok(context[0].includes('Alcance editable:\n- z.mjs\n- a.mjs'));
  assert.ok(context[0].includes('Aceptación: ["node","--test","ruta con espacios.mjs"]'));
  assert.ok(context[0].includes('Sin kind: ["node","check.mjs"]'));
  assert.ok(context[0].includes('Archivos ya editados en este intento:\n- a.mjs\n- z.mjs'));
  assert.match(context[0], /relee desde disco los archivos editados en vez de confiar en el resumen/);
  assert.deepEqual(edited, ['z.mjs', 'a.mjs', 'z.mjs']);
});

test('compactionContext declara ninguno cuando todavía no hay archivos editados', () => {
  const [context] = compactionContext({ goal: 'Continuar', scope: ['a.mjs'], checks: [], edited: [] });
  assert.ok(context.includes('Archivos ya editados en este intento:\nninguno'));
  assert.ok(context.includes('Checks de aceptación:\nninguno'));
});

test('guard entrega el recorte, notifica el original y añade contexto sin tocar prompt', async t => {
  const previous = { url: process.env.PHANTOM_CONTROL_URL, token: process.env.PHANTOM_CONTROL_TOKEN };
  process.env.PHANTOM_CONTROL_URL = 'http://phantom.test';
  process.env.PHANTOM_CONTROL_TOKEN = 'token';
  t.after(() => {
    for (const [key, value] of [['PHANTOM_CONTROL_URL', previous.url], ['PHANTOM_CONTROL_TOKEN', previous.token]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url).pathname;
    requests.push({ endpoint, data: JSON.parse(options.body) });
    return Response.json(endpoint === '/compacting' ? { context: ['estado anclado', 'releer archivos'] } : { ok: true });
  });
  const hooks = await phantomGuard();
  const text = 'contenido original🙂\n'.repeat(10000), metadata = { original: true };
  const output = { output: text, metadata };
  await hooks['tool.execute.after']({ sessionID: 'session', tool: 'read', callID: 'read-1' }, output);
  const capped = capToolOutput('read', text);
  assert.equal(output.output, capped.text);
  const after = requests.at(-1);
  assert.equal(after.endpoint, '/after');
  assert.equal(after.data.output, text.slice(0, 100000));
  assert.deepEqual(after.data.metadata, metadata);
  assert.deepEqual(after.data.delivery, { originalBytes: capped.originalBytes, deliveredBytes: capped.deliveredBytes, truncated: true });
  const skill = { output: text };
  await hooks['tool.execute.after']({ sessionID: 'session', tool: 'phantom_skills_load', callID: 'skill-1' }, skill);
  assert.equal(skill.output, text);
  assert.deepEqual(requests.at(-1).data.delivery, { originalBytes: Buffer.byteLength(text), deliveredBytes: Buffer.byteLength(text), truncated: false });
  const compacting = { context: ['contexto previo'], prompt: 'prompt original' };
  await hooks['experimental.session.compacting']({ sessionID: 'session' }, compacting);
  assert.deepEqual(requests.at(-1), { endpoint: '/compacting', data: { sessionID: 'session' } });
  assert.deepEqual(compacting, { context: ['contexto previo', 'estado anclado', 'releer archivos'], prompt: 'prompt original' });
});
