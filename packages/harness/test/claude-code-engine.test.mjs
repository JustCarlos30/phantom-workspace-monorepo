import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { claudeEffort, claudeTools, runClaudeCode, startClaudeCode } from '../src/claude-code.mjs';
import { claudeCodeDialect } from '../integrations/claude-code-dialect.mjs';
import { startGate } from '../src/gate.mjs';
import { Store } from '../src/store.mjs';
import { converse, execute } from '../src/runtime.mjs';
import { snapshot } from '../src/workspace.mjs';

const binary = [process.execPath, fileURLToPath(new URL('./fake-claude.mjs', import.meta.url))];
const message = (id, usage = { input_tokens: 3, output_tokens: 2 }) => ({ id, model: 'fake', usage });
const turn = (id = 'msg_1', usage) => ({ type: 'turn', message: message(id, usage) });
const edit = (file_path = 'file.txt', old_string = 'antes', new_string = 'después') => ({ type: 'tool', tool: 'Edit', args: { file_path, old_string, new_string } });

async function workspace(t) {
  const home = await realpath(await mkdtemp(path.join(tmpdir(), 'phantom-claude-engine-')));
  const root = path.join(home, 'repo');
  await mkdir(root);
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'file.txt'), 'antes\n');
  await writeFile(path.join(root, 'outside.txt'), 'intacto\n');
  const f = { home, root };
  t.after(async () => {
    await f.engine?.stop();
    await f.gate?.close();
    f.store?.close();
    await rm(home, { recursive: true, force: true });
  });
  return f;
}

async function fixture(t, script = { steps: [turn()] }, spec = {}) {
  const f = await workspace(t);
  const capture = path.join(f.home, 'capture.json');
  const counter = path.join(f.home, 'counter');
  f.gate = await startGate({ root: f.root, dialect: claudeCodeDialect,
    spec: { lane: 'direct', scope: ['file.txt', 'new.txt'], budget: { maxTurns: 8, maxTools: 10 }, ...spec } });
  f.engine = await startClaudeCode({ root: f.root, gate: f.gate, lane: spec.lane ?? 'direct', model: 'fake', binary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, counter, ...script }) } });
  f.session = await f.engine.request('POST', '/session');
  f.gate.bind(f.session.id);
  f.send = (text = 'Primer prompt', extra = {}, signal = AbortSignal.timeout(10000)) => f.engine.request('POST', `/session/${f.session.id}/message`, { parts: [{ type: 'text', text }], ...extra }, signal);
  f.messages = () => f.engine.request('GET', `/session/${f.session.id}/message`);
  f.capture = async () => JSON.parse(await readFile(capture, 'utf8'));
  return f;
}

async function captured(file) {
  for (let attempt = 0; attempt < 400; attempt++) {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    await delay(10);
  }
  assert.fail('El proceso no escribió su captura');
}

test('claudeTools selecciona builtin y propias por carril y capacidades', () => {
  assert.deepEqual(claudeTools({ lane: 'conversation' }), { builtin: [], own: [] });
  assert.deepEqual(claudeTools({ lane: 'conversation', capabilities: { bash: true } }).builtin, []);
  assert.deepEqual(claudeTools({ lane: 'inspect' }), { builtin: ['Read', 'Glob', 'Grep'], own: [] });
  assert.deepEqual(claudeTools({ lane: 'direct' }), { builtin: ['Read', 'Glob', 'Grep', 'Edit', 'Write'], own: [] });
  assert.deepEqual(claudeTools({ lane: 'direct', capabilities: { bash: true } }).builtin, ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash']);
  assert.deepEqual(claudeTools({ lane: 'inspect', capabilities: { knowledge: true } }).own, ['mcp__phantom__context', 'mcp__phantom__source']);
  assert.deepEqual(claudeTools({ lane: 'inspect', capabilities: { skills: true } }).own,
    ['mcp__phantom__skills_resolve', 'mcp__phantom__skills_load', 'mcp__phantom__skills_resource']);
});

test('el dialecto clasifica lectura, escritura, shell, conocimiento y skills', () => {
  const classify = (tool, args = {}) => claudeCodeDialect.classify(tool, args);
  for (const tool of ['Read', 'Glob', 'Grep']) {
    assert.deepEqual(classify(tool), { kind: 'read', path: '.' });
    assert.deepEqual(classify(tool, { file_path: 'a', path: 'b' }), { kind: 'read', path: 'a' });
    assert.deepEqual(classify(tool, { path: 'b' }), { kind: 'read', path: 'b' });
  }
  for (const tool of ['Edit', 'Write']) {
    const action = classify(tool, { file_path: 'file.txt' });
    assert.equal(action.kind, 'write');
    assert.equal(action.create, tool === 'Write');
    assert.deepEqual(action.paths(), ['file.txt']);
  }
  assert.deepEqual(classify('Bash', { command: 'pwd' }), { kind: 'shell', command: 'pwd', workdir: undefined });
  assert.equal(classify('Bash', { command: 'pwd', run_in_background: true }), null);
  for (const tool of ['context', 'source']) assert.deepEqual(classify('mcp__phantom__' + tool), { kind: 'knowledge' });
  for (const method of ['resolve', 'load', 'resource']) assert.deepEqual(classify('mcp__phantom__skills_' + method), { kind: 'skill', method });
  assert.equal(classify('Agent'), null);
});

test('el motor arranca sin proceso, informa health y crea una sesión aceptada por el gate', async t => {
  const f = await fixture(t);
  assert.equal(f.engine.pid, undefined);
  assert.deepEqual(await f.engine.request('GET', '/global/health'), { healthy: true, version: '9.9.9' });
  assert.match(f.session.id, /^[0-9a-f-]{36}$/);
  await f.send();
  assert.equal(f.gate.turns, 1);
  assert.equal((await f.capture()).events.find(e => e.endpoint === '/model').status, 200);
  await assert.rejects(f.engine.request('GET', '/unsupported'), /Claude Code: ruta no soportada GET \/unsupported/);
});

test('direct aplica Edit autorizado en disco y devuelve la respuesta del mensaje real', async t => {
  const f = await fixture(t, { steps: [turn(), edit()], result: { result: 'Edición terminada' } });
  const response = await f.send();
  assert.deepEqual(response, { info: { id: 'msg_1', role: 'assistant', modelID: 'fake', providerID: 'claude-code' }, parts: [{ type: 'text', text: 'Edición terminada' }] });
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'después\n');
  assert.deepEqual((await f.capture()).events.filter(e => ['/before', '/after'].includes(e.endpoint)).map(e => e.status), [200, 200]);
});

test('Edit fuera del scope recibe 403 y conserva el archivo', async t => {
  const f = await fixture(t, { steps: [turn(), edit('outside.txt', 'intacto', 'intrusión')] });
  await f.send();
  assert.equal((await f.capture()).events.find(e => e.endpoint === '/before').status, 403);
  assert.equal(await readFile(path.join(f.root, 'outside.txt'), 'utf8'), 'intacto\n');
});

test('Bash ejecuta solo el comando exacto autorizado', async t => {
  const command = `${JSON.stringify(process.execPath)} -e "require('node:fs').writeFileSync('file.txt','shell autorizado')"`;
  const denied = `${JSON.stringify(process.execPath)} -e "require('node:fs').writeFileSync('outside.txt','intrusión')"`;
  const f = await fixture(t, { steps: [turn(), { type: 'tool', tool: 'Bash', args: { command } }, { type: 'tool', tool: 'Bash', args: { command: denied } }] }, { shell: { commands: [command] } });
  await f.send();
  assert.deepEqual((await f.capture()).events.filter(e => e.endpoint === '/before').map(e => e.status), [200, 403]);
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'shell autorizado');
  assert.equal(await readFile(path.join(f.root, 'outside.txt'), 'utf8'), 'intacto\n');
  const argv = (await f.capture()).argv;
  assert.equal(argv[argv.indexOf('--tools') + 1], 'Read,Glob,Grep,Edit,Write,Bash');
});

test('message_delta prevalece sobre assistant incompleto en los mensajes y spent', async t => {
  const f = await fixture(t, { steps: [
    { type: 'turn' },
    { type: 'stream_event', event: { type: 'message_start', message: message('msg_1', { input_tokens: 3, output_tokens: 1, cache_creation_input_tokens: 4, cache_read_input_tokens: 100 }) } },
    { type: 'stream_event', event: { type: 'message_delta', usage: { output_tokens: 19 } } },
    { type: 'assistant', message: message('msg_1', { input_tokens: 3, output_tokens: 1 }) },
  ] });
  await f.send();
  assert.deepEqual((await f.messages())[0].info.tokens, { input: 3, output: 19, reasoning: 0, cache: { read: 100, write: 4 } });
  assert.equal(f.engine.spent(), 26);
  assert.equal(f.engine.usage().reports[0].tokens.output, 19);
});

test('cada ronda usa proceso nuevo con primer prompt, respuesta anterior acotada y nueva instrucción', async t => {
  const previous = 'Respuesta anterior ' + 'x'.repeat(8100);
  const f = await fixture(t, { rounds: [
    { steps: [turn('msg_1')], result: { result: previous } },
    { steps: [turn('msg_2')], result: { result: 'Reparado' } },
  ] });
  await f.send('Contrato inicial');
  const pid = f.engine.pid;
  await f.send('Repara el fallo');
  assert.notEqual(f.engine.pid, pid);
  assert.equal((await f.capture()).prompt, 'Contrato inicial\n\nRONDA ANTERIOR (misma tarea; el workspace conserva tus cambios). Tu respuesta final fue:\n' + previous.slice(0, 8000) + '\n\nNUEVA INSTRUCCIÓN:\nRepara el fallo');
  assert.deepEqual((await f.messages()).map(m => m.info.id), ['msg_1', 'msg_2']);
  assert.equal(f.engine.spent(), 10);
});

test('el prompt adapta herramientas OpenCode sin duplicar nombres ya adaptados', async t => {
  const f = await fixture(t);
  await f.send('phantom_skills_load phantom_skills_resolve phantom_skills_resource phantom_context phantom_source mcp__phantom__skills_load mcp__phantom__context mcp__phantom__source');
  assert.equal((await f.capture()).prompt,
    'mcp__phantom__skills_load mcp__phantom__skills_resolve mcp__phantom__skills_resource mcp__phantom__context mcp__phantom__source mcp__phantom__skills_load mcp__phantom__context mcp__phantom__source');
});

test('variant válido añade effort y variant inválido falla antes de lanzar proceso', async t => {
  const f = await fixture(t);
  await assert.rejects(f.send('No lanzar', { variant: 'invalid' }), /claude_code_variant: invalid/);
  assert.equal(f.engine.pid, undefined);
  await assert.rejects(access(path.join(f.home, 'capture.json')), { code: 'ENOENT' });
  await f.send('Ejecutar', { variant: 'xhigh' });
  const argv = (await f.capture()).argv;
  assert.deepEqual(argv.slice(0, 6), ['-p', '--model', 'fake', '--effort', 'xhigh', '--output-format']);
  assert.ok(argv.includes('--include-partial-messages'));
  const pid = f.engine.pid;
  await assert.rejects(f.send('Tampoco lanzar', { variant: '' }), /claude_code_variant:/);
  assert.equal(f.engine.pid, pid);
});

test('claudeEffort traduce la variante y sin ella no añade argumentos', () => {
  assert.deepEqual(claudeEffort(undefined), []);
  for (const v of ['low', 'medium', 'high', 'xhigh', 'max']) assert.deepEqual(claudeEffort(v), ['--effort', v]);
  assert.throws(() => claudeEffort('invalid'), /claude_code_variant: invalid/);
});

for (const [variant, expected] of [[undefined, []], ['high', ['--effort', 'high']]]) {
  test(`runClaudeCode ${variant ? 'con variante añade --effort' : 'sin variante conserva el argv de siempre'}`, async t => {
    const f = await workspace(t);
    const capture = path.join(f.home, 'capture.json');
    f.gate = await startGate({ root: f.root, dialect: claudeCodeDialect, spec: { lane: 'inspect', scope: [], budget: { maxTurns: 4, maxTools: 4 } } });
    await runClaudeCode({ root: f.root, gate: f.gate, prompt: 'Evaluar', model: 'fake', variant, binary,
      env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn()] }) } });
    const argv = JSON.parse(await readFile(capture, 'utf8')).argv;
    assert.deepEqual(argv.slice(0, 4 + expected.length), ['-p', '--model', 'fake', ...expected, '--output-format'].slice(0, 4 + expected.length));
    assert.equal(argv[3 + expected.length], '--output-format');
    assert.equal(argv.includes('--effort'), expected.length > 0);
    if (expected.length) assert.equal(argv[argv.indexOf('--effort') + 1], variant);
  });
}

test('el segundo proceso no puede reutilizar autorizaciones de modelo del primero', async t => {
  const f = await fixture(t, { rounds: [
    { steps: [turn('msg_1')] },
    { steps: [{ type: 'assistant', message: message('msg_rogue') }] },
  ] });
  await f.send();
  await assert.rejects(f.send('Otra ronda'), /claude_code_unauthorized_request: 1 mensajes reales, 0 turnos/);
});

for (const type of ['stream_event', 'assistant']) {
  test(`${type} real sin /model detiene en vivo un proceso que espera 30 s`, async t => {
    const rogue = message('msg_rogue');
    const event = type === 'assistant' ? { type, message: rogue } : { type, event: { type: 'message_start', message: rogue } };
    const f = await fixture(t, { steps: [event, { type: 'wait', ms: 30000 }] });
    const started = performance.now();
    await assert.rejects(f.send('Sin autorización', {}, AbortSignal.timeout(5000)), /claude_code_unauthorized_request: 1 mensajes reales, 0 turnos/);
    assert.ok(performance.now() - started < 5000);
    assert.equal(f.gate.turns, 0);
    assert.throws(() => process.kill(f.engine.pid, 0), { code: 'ESRCH' });
  });
}

test('el corte en vivo escala a SIGKILL e impide una herramienta posterior', async t => {
  const f = await fixture(t, { ignoreTerm: true, steps: [
    { type: 'stream_event', event: { type: 'message_start', message: message('msg_rogue') } },
    { type: 'wait', ms: 4000 }, edit(), { type: 'wait', ms: 30000 },
  ] });
  const started = performance.now();
  await assert.rejects(f.send('No editar', {}, AbortSignal.timeout(5000)), /claude_code_unauthorized_request: 1 mensajes reales, 0 turnos/);
  assert.ok(performance.now() - started < 5000);
  assert.throws(() => process.kill(f.engine.pid, 0), { code: 'ESRCH' });
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'antes\n');
  assert.equal((await f.capture()).events.some(e => e.endpoint === '/before'), false);
});

test('message_start autorizado con deltas e IDs repetidos completa sin detenerse', async t => {
  const f = await fixture(t, { steps: [
    { type: 'assistant', message: message('msg_hook_notice') },
    { type: 'turn' },
    { type: 'stream_event', event: { type: 'message_start', message: message('msg_1') } },
    { type: 'stream_event', event: { type: 'message_delta', usage: { output_tokens: 7 } } },
    { type: 'assistant', message: message('msg_1') },
    { type: 'wait', ms: 100 }, edit(),
  ] });
  assert.equal((await f.send()).parts[0].text, 'Respuesta fake');
  assert.equal(f.gate.turns, 1);
  assert.equal(f.engine.spent(), 10);
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'después\n');
});

test('abort por señal mata el proceso, conserva el motivo y stop elimina el mod de forma idempotente', async t => {
  const f = await fixture(t, { ignoreTerm: true, steps: [{ type: 'wait', ms: 10000 }] });
  const controller = new AbortController(), reason = new Error('Abort solicitado');
  const running = f.send('Esperar', {}, controller.signal);
  const rejected = assert.rejects(running, error => error === reason);
  const observed = await captured(path.join(f.home, 'capture.json'));
  controller.abort(reason);
  await rejected;
  assert.throws(() => process.kill(f.engine.pid, 0), { code: 'ESRCH' });
  await access(observed.pluginDir);
  await f.engine.stop();
  await f.engine.stop();
  await assert.rejects(access(observed.pluginDir), { code: 'ENOENT' });
});

test('execute direct completa un contrato con check node --test real y registra usage y versión', async t => {
  const f = await workspace(t);
  f.store = new Store(path.join(f.home, 'state', 'phantom.sqlite'));
  await writeFile(path.join(f.root, 'proof.test.mjs'), "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\ntest('cambio aceptado', () => assert.equal(readFileSync('file.txt','utf8'), 'después\\n'));\n");
  const task = f.store.create({ goal: 'Actualizar file.txt', lane: 'direct', workspace: f.root, scope: ['file.txt'],
    checks: [{ name: 'Contenido', kind: 'acceptance', argv: [process.execPath, '--test', 'proof.test.mjs'], protect: ['proof.test.mjs'], timeoutMs: 30000, minNewPassedTests: 1 }],
    budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', binary, artifacts: path.join(f.home, 'artifacts'),
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [turn(), edit()], result: { result: 'Actualizado', total_cost_usd: 0.25, session_id: 'native-completed' } }) } });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  assert.equal(run.usage.source, 'claude_code_stream_usage');
  assert.equal(run.usage.estimatedCost, 0.25);
  assert.deepEqual(run.usage.nativeSessionIds, ['native-completed']);
  assert.equal(run.engineVersion, '9.9.9');
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'después\n');
});

test('execute inspect completa sin modificar el workspace', async t => {
  const f = await workspace(t);
  f.store = new Store(path.join(f.home, 'state', 'phantom.sqlite'));
  const before = await snapshot(f.root);
  const task = f.store.create({ goal: 'Inspeccionar file.txt', lane: 'inspect', workspace: f.root, scope: [],
    budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
  const capture = path.join(f.home, 'capture.json');
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', binary, artifacts: path.join(f.home, 'artifacts'),
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn(), { type: 'tool', tool: 'Read', args: { file_path: 'file.txt' } }] }) } });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal((await snapshot(f.root)).hash, before.hash);
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(observed.argv[observed.argv.indexOf('--tools') + 1], 'Read,Glob,Grep');
  assert.deepEqual(observed.events.filter(e => ['/before', '/after'].includes(e.endpoint)).map(e => e.status), [200, 200]);
});

test('converse devuelve texto con tools vacío en Claude Code', async t => {
  const f = await workspace(t), capture = path.join(f.home, 'capture.json');
  const result = await converse({ workspace: f.root, text: 'Una consulta', model: 'claude-code/fake', binary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn()], result: { result: 'Una respuesta' } }) } });
  assert.equal(result.text, 'Una respuesta');
  assert.equal(result.usage.source, 'claude_code_stream_usage');
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(observed.argv[observed.argv.indexOf('--tools') + 1], '');
  assert.equal(observed.argv[observed.argv.indexOf('--allowedTools') + 1], '');
});

test('Write crea solo archivos nuevos autorizados y no sobrescribe archivos existentes', async t => {
  const f = await fixture(t, { steps: [turn(),
    { type: 'tool', tool: 'Write', args: { file_path: 'new.txt', content: 'nuevo' } },
    { type: 'tool', tool: 'Write', args: { file_path: 'file.txt', content: 'sobrescrito' } },
  ] });
  await f.send();
  assert.deepEqual((await f.capture()).events.filter(e => e.endpoint === '/before').map(e => e.status), [200, 403]);
  assert.equal(await readFile(path.join(f.root, 'new.txt'), 'utf8'), 'nuevo');
  assert.equal(await readFile(path.join(f.root, 'file.txt'), 'utf8'), 'antes\n');
});

test('usage acumula el coste de todos los procesos terminados', async t => {
  const f = await fixture(t, { rounds: [
    { steps: [turn('msg_1')], result: { total_cost_usd: 0.25 } },
    { steps: [turn('msg_2')], result: { total_cost_usd: 0.5 } },
  ] });
  assert.equal(f.engine.usage().estimatedCost, null);
  await f.send(); await f.send('Segunda ronda');
  assert.equal(f.engine.usage().estimatedCost, 0.75);
  assert.equal(f.engine.usage().reports.length, 2);
});

test('adapter conserva IDs nativos de eventos y resultados entre rondas incluso con error', async t => {
  const f = await fixture(t, { rounds: [
    { steps: [turn(), { type: 'stream_event', session_id: 'native-event', event: { type: 'message_delta', usage: { output_tokens: 4 } } }], result: { session_id: 'native-result' } },
    { steps: [turn('msg_2')], result: { session_id: 'native-error', is_error: true, subtype: 'error_during_execution' } },
  ] });
  assert.deepEqual(f.engine.usage().nativeSessionIds, []);
  await f.send();
  await assert.rejects(f.send('Segunda ronda'), /claude_code_error/);
  assert.deepEqual(f.engine.usage().nativeSessionIds, ['native-event', 'native-result', 'native-error']);
  assert.ok(!f.engine.usage().nativeSessionIds.includes(f.session.id));
  const argv = (await f.capture()).argv;
  assert.equal(argv.includes('--no-session-persistence'), false);
  // Sin init de la sesión pedida la ronda no es retomable: la siguiente arranca otra sesión nativa.
  assert.ok(argv.includes('--session-id'));
  assert.equal(argv.includes('--resume'), false);
});

test('las rondas retoman la sesión nativa con --resume y solo envían la nueva instrucción', async t => {
  const f = await fixture(t, { persist: true, rounds: [
    { steps: [turn('msg_1')], result: { result: 'Primera respuesta' } },
    { steps: [turn('msg_2')], result: { result: 'Reparado' } },
  ] });
  await f.send('Contrato inicial');
  const first = (await f.capture()).argv;
  const native = first[first.indexOf('--session-id') + 1];
  assert.match(native, /^[0-9a-f-]{36}$/);
  assert.notEqual(native, f.session.id);
  const pid = f.engine.pid;
  await f.send('Repara el fallo');
  const second = await f.capture();
  assert.notEqual(f.engine.pid, pid);
  assert.equal(second.argv[second.argv.indexOf('--resume') + 1], native);
  assert.equal(second.argv.includes('--session-id'), false);
  assert.equal(second.prompt, 'Repara el fallo');
  // El conteo del gate sigue por proceso: un turno por mensaje real, sin reusar autorizaciones.
  assert.equal(f.gate.turns, 2);
  assert.deepEqual((await f.messages()).map(m => m.info.id), ['msg_1', 'msg_2']);
  assert.equal(f.engine.nativeSession, native);
});

test('la sesión nativa se borra del directorio de Claude al parar', async t => {
  const f = await workspace(t);
  const config = path.join(f.home, 'claude-config');
  f.gate = await startGate({ root: f.root, dialect: claudeCodeDialect, spec: { lane: 'inspect', scope: [], budget: { maxTurns: 4, maxTools: 4 } } });
  const capture = path.join(f.home, 'capture.json');
  f.engine = await startClaudeCode({ root: f.root, gate: f.gate, lane: 'inspect', model: 'fake', binary,
    env: { CLAUDE_CONFIG_DIR: config, FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, persist: true, steps: [turn()] }) } });
  const session = await f.engine.request('POST', '/session');
  f.gate.bind(session.id);
  await f.engine.request('POST', `/session/${session.id}/message`, { parts: [{ type: 'text', text: 'Evalúa' }] });
  const argv = JSON.parse(await readFile(capture, 'utf8')).argv;
  const native = argv[argv.indexOf('--session-id') + 1];
  const project = path.join(config, 'projects', '-repo');
  await mkdir(path.join(project, native), { recursive: true });
  await writeFile(path.join(project, native + '.jsonl'), '{}\n');
  await writeFile(path.join(project, 'ajena.jsonl'), '{}\n');
  await f.engine.stop();
  await assert.rejects(access(path.join(project, native + '.jsonl')), { code: 'ENOENT' });
  await assert.rejects(access(path.join(project, native)), { code: 'ENOENT' });
  await access(path.join(project, 'ajena.jsonl'));
});

test('la compactación pasa por el gate: marca el run, suma el resumen al gasto y lo reporta', async t => {
  const f = await fixture(t, { steps: [turn('msg_1'), { type: 'compact', usage: { input_tokens: 27000, output_tokens: 1500, cache_read_input_tokens: 29000, cache_creation_input_tokens: 100 } }, turn('msg_2')] },
    { goal: 'Objetivo anclado', checks: [{ name: 'Prueba', kind: 'acceptance', argv: ['node', '--test'] }] });
  await f.send();
  const events = (await f.capture()).events;
  const compacting = events.find(e => e.endpoint === '/compacting');
  assert.equal(compacting.status, 200);
  assert.match(compacting.body.context[0], /Objetivo literal:\nObjetivo anclado[\s\S]*- Prueba: \["node","--test"\]/);
  assert.equal(events.find(e => e.endpoint === '/compacted').status, 200);
  // Dos turnos reales autorizados; la petición de resumen no cuenta turno ni dispara unauthorized_request.
  assert.equal(f.gate.turns, 2);
  assert.equal(f.engine.spent(), 5 + 5 + 27000 + 100 + 1500);
  const compaction = f.engine.usage().reports.find(report => report.kind === 'compaction');
  assert.deepEqual(compaction, { messageId: 'compaction_1', model: 'fake', provider: 'claude-code', tokens: { input: 27000, output: 1500, cache: { read: 29000, write: 100 } }, cost: null, kind: 'compaction' });
});

test('el gate niega la compactación con el presupuesto de tokens agotado', async t => {
  const f = await fixture(t, { steps: [turn('msg_1', { input_tokens: 50, output_tokens: 10 }), { type: 'compact', usage: { input_tokens: 1 } }] }, { budget: { maxTurns: 8, maxTools: 10, maxTokens: 40 } });
  f.gate.meter(() => f.engine.spent());
  await f.send();
  const events = (await f.capture()).events;
  assert.equal(events.find(e => e.endpoint === '/compacting').status, 403);
  assert.match(events.find(e => e.endpoint === '/compacting').body.error, /Presupuesto de tokens agotado/);
  assert.equal(events.some(e => e.endpoint === '/compacted'), false);
  assert.equal(f.gate.compactions.length, 0);
});

test('execute marca compacted y guarda el stderr de Claude Code en la evidencia', async t => {
  const f = await workspace(t);
  f.store = new Store(path.join(f.home, 'state', 'phantom.sqlite'));
  const task = f.store.create({ goal: 'Inspeccionar file.txt', lane: 'inspect', workspace: f.root, scope: [],
    budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', binary, artifacts: path.join(f.home, 'artifacts'),
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [turn(), { type: 'compact', usage: { input_tokens: 7, output_tokens: 3 } }, { type: 'stderr', text: 'aviso del motor\n' }] }) } });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  assert.equal(run.compacted, true);
  assert.ok(run.usage.reports.some(report => report.kind === 'compaction'));
  assert.equal(await readFile(path.join(run.artifacts, 'engine-stderr.txt'), 'utf8'), 'aviso del motor\n');
});

test('runtime persiste identidad nativa observada aunque Claude termine sin resultado', async t => {
  const f = await workspace(t);
  f.store = new Store(path.join(f.home, 'state', 'phantom.sqlite'));
  const task = f.store.create({ goal: 'Inspección interrumpida', lane: 'inspect', workspace: f.root, scope: [],
    budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', binary, artifacts: path.join(f.home, 'artifacts'),
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [turn(), { type: 'line', text: JSON.stringify({ type: 'system', subtype: 'init', session_id: 'native-interrupted' }) }], result: null }) } });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /claude_code_no_result/);
  const run = f.store.run(result.latestRun);
  assert.deepEqual(run.usage.nativeSessionIds, ['native-interrupted']);
  assert.notEqual(run.sessionId, 'native-interrupted');
});

test('spent incluye message_delta mientras el proceso sigue en curso', async t => {
  const f = await fixture(t, { steps: [turn(),
    { type: 'stream_event', event: { type: 'message_start', message: message('msg_1') } },
    { type: 'stream_event', event: { type: 'message_delta', usage: { output_tokens: 21 } } },
    { type: 'wait', ms: 10000 },
  ] });
  const controller = new AbortController();
  const rejected = assert.rejects(f.send('Esperar', {}, controller.signal), /Fin de observación/);
  try {
    for (let attempt = 0; attempt < 400 && f.engine.spent() !== 24; attempt++) await delay(10);
    assert.equal(f.engine.spent(), 24);
    assert.equal((await f.messages())[0].info.tokens.output, 21);
  } finally { controller.abort(new Error('Fin de observación')); await rejected; }
});

test('la ruta abort detiene el proceso activo y stop también funciona durante un mensaje', async t => {
  const f = await fixture(t, { steps: [{ type: 'wait', ms: 10000 }] });
  const rejected = assert.rejects(f.send(), /claude_code_no_result/);
  const observed = await captured(path.join(f.home, 'capture.json'));
  assert.equal(await f.engine.request('POST', `/session/${f.session.id}/abort`), true);
  await rejected;
  assert.throws(() => process.kill(f.engine.pid, 0), { code: 'ESRCH' });
  await rm(path.join(f.home, 'capture.json'));
  const stopped = assert.rejects(f.send(), /Claude Code detenido/);
  await captured(path.join(f.home, 'capture.json'));
  await f.engine.stop();
  await stopped;
  await assert.rejects(access(observed.pluginDir), { code: 'ENOENT' });
});
