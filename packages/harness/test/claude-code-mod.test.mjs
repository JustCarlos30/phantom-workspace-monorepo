import test from 'node:test';
import assert from 'node:assert/strict';
import { capToolResult, register } from '../integrations/claude-code-mod.mjs';

const big = (count, prefix = 'línea') => Array.from({ length: count }, (_, i) => `${prefix} ${i} ${'x'.repeat(60)}\n`).join('');

// Registra el mod con un `$` falso que anota cada POST al gate y responde lo indicado por endpoint.
function harness(answers = {}) {
  const hooks = {}, posts = [];
  const on = (event, hook) => { hooks[event] = hook; return { catch(handler) { hooks[event + ':catch'] = handler; } }; };
  register(on);
  const $ = {
    env: { get: async name => ({ PHANTOM_CONTROL_URL: 'http://gate', PHANTOM_CONTROL_TOKEN: 't', PHANTOM_SESSION_ID: 's' })[name] },
    http: { fetch: async (url, init) => {
      const endpoint = url.slice('http://gate'.length), body = JSON.parse(init.body);
      posts.push({ endpoint, body });
      const answer = answers[endpoint] ?? { ok: true };
      return answer.status ? { status: answer.status, text: answer.text } : { status: 200, text: JSON.stringify(answer) };
    } },
  };
  return { hooks, posts, $ };
}

test('capToolResult deja pasar salidas pequeñas y herramientas que no son de lectura', () => {
  const small = { ref: 1, result: { type: 'text', file: { filePath: 'a', content: 'hola\n', numLines: 1, startLine: 1, totalLines: 1 } }, text: '1\thola\n' };
  assert.deepEqual(capToolResult('Read', small), { result: small, delivery: { originalBytes: 7, deliveredBytes: 7, truncated: false } });
  const bash = { ref: 2, result: { stdout: big(1000) }, text: big(1000) };
  assert.equal(capToolResult('Bash', bash).result, bash);
});

test('Read se recorta por cabeza con aviso de offset y delivery medido', () => {
  const content = big(2000);
  const raw = { ref: 1, result: { type: 'text', file: { filePath: '/r/a.txt', content, numLines: 2000, startLine: 1, totalLines: 2000 } }, text: content };
  const { result, delivery } = capToolResult('Read', raw);
  assert.equal(result.ref, undefined);
  assert.equal(result.result.file.content, content.slice(0, result.result.file.content.length));
  assert.ok(Buffer.byteLength(result.result.file.content) <= 32000 * 0.85);
  const kept = result.result.file.numLines;
  assert.equal(result.result.file.content.split('\n').length - 1, kept);
  assert.match(result.context[0], new RegExp(`se omitieron ${2000 - kept} líneas .* de /r/a.txt; usa Read con offset ${kept + 1}`));
  assert.equal(delivery.truncated, true);
  assert.equal(delivery.originalBytes, Buffer.byteLength(content));
  assert.ok(delivery.deliveredBytes < 32000);
});

test('Grep con contenido conserva cabeza y cola con marcador; Glob recorta la lista', () => {
  const content = big(2000, 'src/a.mjs:');
  const grep = capToolResult('Grep', { result: { mode: 'content', numFiles: 1, filenames: [], content, numLines: 2000 }, text: content });
  assert.equal(grep.delivery.truncated, true);
  assert.match(grep.result.result.content, /^src\/a\.mjs: 0 [\s\S]*\[Phantom: se omitieron \d+ líneas[\s\S]*src\/a\.mjs: 1999 x+\n$/);
  assert.ok(Buffer.byteLength(grep.result.result.content) <= 32000);
  const names = Array.from({ length: 3000 }, (_, i) => `/r/src/archivo-${i}.mjs`);
  const glob = capToolResult('Glob', { result: { filenames: names, durationMs: 1, numFiles: 3000, truncated: false }, text: names.join('\n') });
  assert.equal(glob.result.result.truncated, true);
  assert.equal(glob.result.result.numFiles, glob.result.result.filenames.length);
  assert.ok(glob.result.result.filenames.length < 3000);
  assert.match(glob.result.context[0], /se omitieron \d+ de 3000 archivos/);
});

test('tool.call informa delivery al gate y entrega al modelo el registro recortado', async () => {
  const { hooks, posts, $ } = harness();
  const content = big(2000);
  const raw = { ref: 9, result: { type: 'text', file: { filePath: '/r/a.txt', content, numLines: 2000, startLine: 1, totalLines: 2000 } }, text: content };
  const answer = await hooks['tool.call']($, { tool: 'Read', tool_use_id: 'toolu_1', file_path: '/r/a.txt' }, async () => raw);
  assert.ok(answer.result.file.numLines < 2000);
  const after = posts.find(p => p.endpoint === '/after').body;
  assert.equal(after.output, content.slice(0, 100000));
  assert.deepEqual(Object.keys(after.delivery), ['originalBytes', 'deliveredBytes', 'truncated']);
  assert.equal(after.delivery.truncated, true);
});

test('session.compact pide autorización, instruye al resumidor, informa el gasto y reinyecta el estado anclado', async () => {
  const { hooks, posts, $ } = harness({ '/compacting': { context: ['Estado anclado por Phantom\n\nObjetivo literal:\nX'] } });
  let seen;
  const summary = { messages: [{ role: 'user', text: 'resumen', toolUses: [], handle: 'h1' }], tokensBefore: 150000, tokensAfter: 9000, usage: { input_tokens: 10, output_tokens: 2 } };
  const answer = await hooks['session.compact']($, { trigger: 'auto', instructions: 'propias', messages: [{}, {}] }, async e => { seen = e; return summary; });
  assert.equal(seen.instructions, 'propias\n\nEstado anclado por Phantom\n\nObjetivo literal:\nX');
  assert.deepEqual(answer.messages, [summary.messages[0], { role: 'user', text: 'Estado anclado por Phantom\n\nObjetivo literal:\nX', toolUses: [] }]);
  assert.deepEqual(posts.map(p => p.endpoint), ['/compacting', '/compacted']);
  assert.deepEqual(posts[0].body, { sessionID: 's', trigger: 'auto', agentId: null, messages: 2 });
  assert.deepEqual(posts[1].body, { sessionID: 's', trigger: 'auto', usage: { input_tokens: 10, output_tokens: 2 }, tokensBefore: 150000, tokensAfter: 9000 });
});

test('session.compact sin autorización del gate no compacta y el precálculo se omite', async () => {
  const { hooks, posts, $ } = harness({ '/compacting': { status: 403, text: '{"error":"Presupuesto de tokens agotado"}' } });
  let called = false;
  const refused = await hooks['session.compact']($, { trigger: 'auto', messages: [] }, async () => { called = true; return { messages: [] }; });
  assert.match(refused.skip, /Phantom rechazó la compactación: Phantom: .*Presupuesto de tokens agotado/);
  assert.equal(called, false);
  const precompute = await hooks['session.compact']($, { trigger: 'precompute', messages: [] }, async () => { called = true; return { messages: [] }; });
  assert.ok(precompute.skip);
  assert.equal(called, false);
  assert.deepEqual(posts.map(p => p.endpoint), ['/compacting']);
  // Si el hook falla, el .catch deja la conversación como estaba en vez de dejar pasar la compactación sin control.
  const failed = hooks['session.compact:catch']($, { trigger: 'auto', messages: [] }, { called: true, error: new Error('roto') });
  assert.deepEqual(failed, { skip: 'Phantom: fallo del mod al compactar: roto' });
});
