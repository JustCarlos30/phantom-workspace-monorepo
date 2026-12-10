import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { CLAUDE_CONTEXT_CAP, assertClaudeModels, claudeFailure, claudeModel, claudeModelKnown, runClaudeCode, startClaudeCode } from '../src/claude-code.mjs';
import { classifyBlocker } from '../src/run-blockers.mjs';
import { startGate } from '../src/gate.mjs';
import { runJudge } from '../src/judge.mjs';
import { claudeCodeDialect } from '../integrations/claude-code-dialect.mjs';

const binary = [process.execPath, fileURLToPath(new URL('./fake-claude.mjs', import.meta.url))];
const message = (id, usage = { input_tokens: 3, output_tokens: 2 }) => ({ id, model: 'fake', usage });
const turn = (id, usage) => ({ type: 'turn', message: message(id, usage) });

async function fixture(t, budget = {}) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'phantom-claude-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'file.txt'), 'Evidencia local\n');
  const gate = await startGate({ root, dialect: claudeCodeDialect, spec: { lane: 'inspect', scope: [], budget: { maxTurns: 5, ...budget } } });
  t.after(() => gate.close());
  const run = (script, options = {}) => runClaudeCode({ root, gate, prompt: 'Evalúa el artefacto', model: 'fake', binary, timeoutMs: 5000,
    ...options, env: { FAKE_CLAUDE_SCRIPT: JSON.stringify(script), ...options.env },
  });
  return { root, gate, run };
}

test('Claude Code lee dentro del root y reporta dos mensajes para dos turnos', async t => {
  const { run, gate, root } = await fixture(t);
  const capture = path.join(root, 'capture.json');
  const result = await run({ capture, steps: [turn('msg_1', { input_tokens: 3, output_tokens: 2, cache_read_input_tokens: 7, cache_creation_input_tokens: 4 }),
    { type: 'tool', tool: 'Read', args: { file_path: path.join(root, 'file.txt') } }, turn('msg_2')],
  result: { result: 'Veredicto final', total_cost_usd: 0.25 } });
  assert.equal(result.text, 'Veredicto final');
  assert.match(result.sessionId, /^[0-9a-f-]{36}$/);
  assert.equal(gate.turns, 2);
  assert.equal(result.usage.source, 'claude_code_stream_usage');
  assert.deepEqual(result.usage.reports, [
    { messageId: 'msg_1', model: 'fake', provider: 'claude-code', tokens: { input: 3, output: 2, cache: { read: 7, write: 4 } }, cost: null },
    { messageId: 'msg_2', model: 'fake', provider: 'claude-code', tokens: { input: 3, output: 2, cache: { read: 0, write: 0 } }, cost: null },
  ]);
  assert.equal(result.usage.estimatedCost, 0.25);
  assert.equal(result.usage.note, 'Coste reportado por Claude Code; no acredita cargo de factura.');
  assert.equal(result.result.total_cost_usd, 0.25);
  const { events } = JSON.parse(await readFile(capture, 'utf8'));
  assert.deepEqual(events.filter(event => ['/before', '/after'].includes(event.endpoint)).map(event => event.status), [200, 200]);
});

test('el prompt viaja por stdin y el entorno solo hereda las variables permitidas', async t => {
  const { run, root } = await fixture(t);
  const sentinel = 'PHANTOM_CLAUDE_TEST_SENTINEL';
  const previous = process.env[sentinel];
  process.env[sentinel] = 'no heredar';
  t.after(() => { if (previous === undefined) delete process.env[sentinel]; else process.env[sentinel] = previous; });
  const capture = path.join(root, 'capture.json'), prompt = 'PROMPT PRIVADO ÚNICO';
  await run({ capture, steps: [turn('msg_1')] }, { prompt, env: { PHANTOM_CONTROL_URL: 'http://invalid', PHANTOM_CONTROL_TOKEN: 'invalid', PHANTOM_SESSION_ID: 'invalid' } });
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(observed.prompt, prompt);
  assert.equal(observed.argv.some(arg => arg.includes(prompt)), false);
  assert.equal(observed.envNames.includes(sentinel), false);
  assert.ok(observed.envNames.includes('PHANTOM_CONTROL_URL'));
  const expectedNames = [...['HOME', 'USER', 'PATH', 'LANG', 'TMPDIR'].filter(key => process.env[key] !== undefined), 'TERM',
    'CLAUDE_CODE_DISABLE_AUTO_MEMORY', 'ENABLE_CLAUDEAI_MCP_SERVERS', 'ENABLE_TOOL_SEARCH', 'CLAUDE_CODE_DISABLE_ADVISOR_TOOL',
    'DISABLE_TELEMETRY', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE', 'CLAUDE_CODE_DISABLE_BACKGROUND_TASKS',
    'CLAUDE_CODE_DISABLE_CRON', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_CODE_DISABLE_FILE_MENTIONS', 'PHANTOM_AGENT_POLICY_OFF', 'PHANTOM_AGENT_HOOKS_OFF',
    'FAKE_CLAUDE_SCRIPT', 'PHANTOM_CONTROL_URL', 'PHANTOM_CONTROL_TOKEN', 'PHANTOM_SESSION_ID'].sort();
  assert.deepEqual(observed.envNames, expectedNames);
  const native = observed.argv[observed.argv.indexOf('--session-id') + 1];
  assert.match(native, /^[0-9a-f-]{36}$/);
  assert.deepEqual(observed.argv, ['-p', '--model', 'fake', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--session-id', native,
    '--max-turns', '5', '--permission-mode', 'dontAsk', '--setting-sources', '', '--strict-mcp-config', '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep',
    '--disable-slash-commands', '--settings', '{}', '--plugin-dir', observed.pluginDir]);
});

test('la compactación usa la ventana del tope de contexto y ya no se desactiva', async t => {
  const { run, root } = await fixture(t);
  const capture = path.join(root, 'capture.json');
  await run({ capture, steps: [turn('msg_1')], printEnv: ['CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'DISABLE_COMPACT'] });
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(CLAUDE_CONTEXT_CAP, 140000);
  assert.deepEqual(observed.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '140000' });
});

test('--max-turns pasa al motor lo que queda del presupuesto de turnos', async t => {
  const { run, gate, root } = await fixture(t, { maxTurns: 3 });
  const capture = path.join(root, 'capture.json');
  await run({ capture, steps: [turn('msg_1'), turn('msg_2')] });
  const argv = JSON.parse(await readFile(capture, 'utf8')).argv;
  assert.equal(argv[argv.indexOf('--max-turns') + 1], '3');
  assert.equal(gate.turns, 2);
});

test('diagnostics añade --debug-file y conserva su log con el stderr', async t => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'phantom-claude-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const gate = await startGate({ root, dialect: claudeCodeDialect, spec: { lane: 'inspect', scope: [], budget: { maxTurns: 5 } } });
  t.after(() => gate.close());
  const capture = path.join(root, 'capture.json');
  const engine = await startClaudeCode({ root, gate, lane: 'inspect', model: 'fake', binary, diagnostics: true,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn('msg_1'), { type: 'stderr', text: 'aviso stderr\n' }], debugText: 'linea de depuracion' }) } });
  t.after(() => engine.stop());
  const session = await engine.request('POST', '/session');
  gate.bind(session.id);
  await engine.request('POST', `/session/${session.id}/message`, { parts: [{ type: 'text', text: 'Evalúa' }] });
  const argv = JSON.parse(await readFile(capture, 'utf8')).argv;
  assert.ok(argv[argv.indexOf('--debug-file') + 1].endsWith('debug.log'));
  await engine.stop();
  assert.match(engine.diagnostics, /aviso stderr[\s\S]*--- claude --debug-file ---\nlinea de depuracion/);
});

test('sin saludo falla cerrado aunque haya resultado', async t => {
  const { run } = await fixture(t);
  await assert.rejects(run({ hello: false, steps: [turn('msg_1')] }), /^Error: claude_code_mod_missing: Claude Code no confirmó el mod de control de Phantom/);
});

test('un mensaje real sin petición al gate se rechaza', async t => {
  const { run } = await fixture(t);
  await assert.rejects(run({ steps: [{ type: 'assistant', message: message('msg_rogue') }] }), /^Error: claude_code_unauthorized_request: 1 mensajes reales, 0 turnos/);
});

test('dos turnos con maxTurns uno producen rechazo del gate', async t => {
  const { run } = await fixture(t, { maxTurns: 1 });
  await assert.rejects(run({ steps: [turn('msg_1'), turn('msg_2')] }), /claude_code_refused: PHANTOM_GATE_REFUSED: Presupuesto de turnos agotado/);
});

test('Read fuera del root recibe 403 del gate real', async t => {
  const { run, root } = await fixture(t);
  const capture = path.join(root, 'capture.json');
  await run({ capture, steps: [turn('msg_1'), { type: 'tool', tool: 'Read', args: { file_path: path.join(root, '..', 'outside.txt') } }] });
  const { events } = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(events.find(event => event.endpoint === '/before').status, 403);
  assert.match(events.find(event => event.endpoint === '/before').body.error, /Ruta fuera del ámbito permitido/);
  assert.equal(events.some(event => event.endpoint === '/after'), false);
});

test('Edit en inspect recibe 403', async t => {
  const { run, root } = await fixture(t);
  const capture = path.join(root, 'capture.json');
  await run({ capture, steps: [turn('msg_1'), { type: 'tool', tool: 'Edit', args: { file_path: 'file.txt', old_string: 'local', new_string: 'intrusión' } }] });
  const { events } = JSON.parse(await readFile(capture, 'utf8'));
  assert.deepEqual(events.find(event => event.endpoint === '/before'), { endpoint: '/before', status: 403, body: { error: 'El mandato solo permite lectura' } });
  assert.equal(await readFile(path.join(root, 'file.txt'), 'utf8'), 'Evidencia local\n');
});

test('result is_error se convierte en claude_code_error', async t => {
  const { run } = await fixture(t);
  await assert.rejects(run({ steps: [turn('msg_1')], result: { is_error: true, subtype: 'error_during_execution', result: 'falló' } }), /claude_code_error: error_during_execution falló/);
});

test('sin result falla cerrado con la cola de stderr', async t => {
  const { run } = await fixture(t);
  await assert.rejects(run({ steps: [turn('msg_1'), { type: 'stderr', text: 'diagnóstico final' }], result: null }), /claude_code_no_result: diagnóstico final/);
});

test('el medidor vivo rechaza el segundo turno tras gastar maxTokens', async t => {
  const { run, gate } = await fixture(t, { maxTokens: 9 });
  let meterCalls = 0, meter;
  await assert.rejects(run({ steps: [turn('msg_1', { input_tokens: 3, cache_creation_input_tokens: 4, output_tokens: 2, cache_read_input_tokens: 100 }),
    { type: 'wait', ms: 50 }, turn('msg_2')] }, { onMeter(fn) { meterCalls++; meter = fn; assert.equal(fn(), 0); gate.meter(fn); } }),
  /claude_code_refused: PHANTOM_GATE_REFUSED: Presupuesto de tokens agotado/);
  assert.equal(meterCalls, 1);
  assert.equal(meter(), 9);
});

test('runJudge selecciona Claude Code y devuelve veredicto válido y usage', async t => {
  const { root } = await fixture(t);
  const text = JSON.stringify({ verdicts: [{ id: 'goal', status: 'met', evidence: 'file.txt:1 acredita el objetivo.' }], summary: 'Acreditado' });
  const capture = path.join(root, 'judge-capture.json');
  const result = await runJudge({ root, spec: { goal: 'Evaluar', judge: { budget: { maxTurns: 2, timeoutMs: 5000, maxTokens: 100 } } },
    items: [{ id: 'goal', text: 'Evaluar' }], changed: ['file.txt'], patch: '+Evidencia local', truncated: false,
    model: 'claude-code/fake', variant: 'variante-solo-retorno', binary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn('msg_1')], result: { result: text } }) },
  });
  assert.equal(result.passed, true);
  assert.equal(result.model, 'claude-code/fake');
  assert.equal(result.variant, null); // lo realmente ejecutado: la variante heredada por parámetro se ignora
  assert.equal(result.usage.source, 'claude_code_stream_usage');
  assert.equal(result.response, text);
  assert.match(result.prompt, /Eres el judge de Phantom/);
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.equal(observed.prompt, result.prompt);
  assert.equal(observed.argv.includes('variante-solo-retorno'), false);
  assert.equal(observed.argv.includes('--effort'), false);
});

test('claudeModel extrae solo sufijos Claude Code no vacíos', () => {
  assert.equal(claudeModel('claude-code/haiku'), 'haiku');
  assert.equal(claudeModel('openai/x'), null);
  assert.throws(() => claudeModel('claude-code/'), /sin nombre/);
  assert.equal(claudeModel(undefined), null);
});

test('el plugin temporal contiene el mod exacto y se elimina al terminar', async t => {
  const { run, root } = await fixture(t);
  const capture = path.join(root, 'capture.json'), copyMod = path.join(root, 'mod-copy.mjs');
  await run({ capture, copyMod, steps: [turn('msg_1')] });
  const observed = JSON.parse(await readFile(capture, 'utf8'));
  assert.deepEqual(await readFile(copyMod), await readFile(new URL('../integrations/claude-code-mod.mjs', import.meta.url)));
  assert.deepEqual(observed.plugin, { name: 'phantom', version: '0.1.0', description: 'Control de Phantom', author: { name: 'phantom' } });
  assert.deepEqual(observed.hooks, { description: 'Phantom gate', modules: ['./register.js'] });
  assert.ok(path.basename(observed.pluginDir).startsWith('phantom-claude-'));
  await assert.rejects(access(observed.pluginDir), { code: 'ENOENT' });
});

test('deduplica mensajes conservando el último usage e ignora sintéticos y líneas no JSON', async t => {
  const { run } = await fixture(t);
  let meter;
  const result = await run({ steps: [turn('msg_1', { input_tokens: 1 }), { type: 'line', text: 'ruido no JSON' },
    { type: 'assistant', message: message('msg_1', { input_tokens: 5, output_tokens: 3, cache_read_input_tokens: 100, cache_creation_input_tokens: 2 }) },
    { type: 'assistant', message: message('msg_hook_synthetic', { input_tokens: 9999 }) }] }, { onMeter(fn) { meter = fn; } });
  assert.equal(result.usage.reports.length, 1);
  assert.deepEqual(result.usage.reports[0].tokens, { input: 5, output: 3, cache: { read: 100, write: 2 } });
  assert.equal(result.usage.estimatedCost, null);
  assert.equal(meter(), 10);
});

test('un subtipo fallido o un texto vacío se rechazan', async t => {
  await t.test('subtipo', async t => {
    const { run } = await fixture(t);
    await assert.rejects(run({ steps: [turn('msg_1')], result: { subtype: 'error_during_execution', result: 'fallo' } }), /claude_code_error: error_during_execution fallo/);
  });
  await t.test('error_max_turns', async t => {
    const { run } = await fixture(t);
    await assert.rejects(run({ steps: [turn('msg_1')], result: { subtype: 'error_max_turns', result: 'límite' } }), /claude_code_error: Presupuesto de turnos agotado en el motor/);
  });
  await t.test('modelo desconocido es permanente', async t => {
    const { run } = await fixture(t);
    await assert.rejects(run({ steps: [turn('msg_1')], result: { is_error: true, api_error_status: 404, result: "There's an issue with the selected model (claude-nope). It may not exist" } }),
      error => error.code === 'provider_permanent' && /model_request_permanent/.test(error.message));
  });
  await t.test('vacío', async t => {
    const { run } = await fixture(t);
    await assert.rejects(run({ steps: [turn('msg_1')], result: { result: '  ' } }), /claude_code_empty/);
  });
});

test('abort escala a SIGKILL, conserva el motivo y elimina el plugin', async t => {
  const { run, root } = await fixture(t);
  const capture = path.join(root, 'capture.json');
  const controller = new AbortController(), reason = new Error('cancelación solicitada');
  const running = run({ capture, ignoreTerm: true, steps: [{ type: 'wait', ms: 10000 }] }, { signal: controller.signal });
  let observed;
  try {
    for (let attempt = 0; attempt < 200 && !observed; attempt++) {
      try { observed = JSON.parse(await readFile(capture, 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
      if (!observed) await delay(10);
    }
  } finally { controller.abort(reason); }
  await assert.rejects(running, error => error === reason);
  assert.ok(observed, 'el proceso debe haber iniciado antes del abort');
  await assert.rejects(access(observed.pluginDir), { code: 'ENOENT' });
});

test('timeout detiene Claude Code mientras espera', async t => {
  const { run } = await fixture(t);
  await assert.rejects(run({ steps: [{ type: 'wait', ms: 10000 }] }, { timeoutMs: 200 }), { name: 'TimeoutError' });
});

test('un error de parseVerdict en Claude Code conserva prompt y response', async t => {
  const { root } = await fixture(t);
  await assert.rejects(runJudge({ root, spec: { goal: 'Evaluar', judge: { budget: { maxTurns: 2, timeoutMs: 5000 } } },
    items: [{ id: 'goal', text: 'Evaluar' }], changed: [], patch: '', model: 'claude-code/fake', binary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [turn('msg_1')], result: { result: 'no es un veredicto' } }) },
  }), error => {
    assert.match(error.message, /judge_invalid_verdict/);
    assert.match(error.prompt, /Eres el judge de Phantom/);
    assert.equal(error.response, 'no es un veredicto');
    return true;
  });
});

test('claudeModelKnown acepta alias e ids completos y assertClaudeModels rechaza el resto como permanente', () => {
  for (const name of ['haiku', 'sonnet', 'opus', 'fable', 'claude-code/opus', 'claude-code/sonnet[1m]', 'claude-opus-5-5', 'claude-code/claude-haiku-4-5-20251001']) assert.equal(claudeModelKnown(name), true, name);
  for (const name of ['sonnet.', 'barato', 'claude-code/M', 'gpt-5', 'claude-', '', undefined]) assert.equal(claudeModelKnown(name), false, String(name));
  assert.doesNotThrow(() => assertClaudeModels(['claude-code/haiku', 'openai/gpt-5', undefined, 'claude-code/claude-sonnet-5-5']));
  assert.throws(() => assertClaudeModels(['claude-code/opus', 'claude-code/sonnet.']),
    error => error.code === 'provider_permanent' && /claude_code_model_unknown: model_request_permanent: Claude Code no reconoce claude-code\/sonnet\./.test(error.message));
});

test('claudeFailure separa permanentes, límites del proveedor y transitorios', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  for (const [result, assistant] of [
    [{ is_error: true, subtype: 'success', api_error_status: 401, result: 'Invalid API key · Please run /login' }, {}],
    [{ is_error: true, subtype: 'success', result: 'API Error' }, { error: 'authentication_failed' }],
    [{ is_error: true, subtype: 'success', api_error_type: 'not_found_error', result: 'model: claude-nope' }, {}],
    [{ is_error: true, subtype: 'success', result: "There's an issue with the selected model (x). It may not exist or you may not have access to it." }, {}],
  ]) {
    const error = claudeFailure(result, assistant);
    assert.equal(error.code, 'provider_permanent', error.message);
    assert.match(error.message, /^claude_code_error: model_request_permanent/);
    assert.equal(classifyBlocker(error, {}, now).category, 'other');
  }
  const limited = claudeFailure({ is_error: true, subtype: 'success', api_error_status: 429, result: "You've hit your limit · resets 3pm (UTC)" });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.code, undefined);
  assert.equal(classifyBlocker(limited, {}, now).category, 'quota');
  assert.equal(claudeFailure({ is_error: true, subtype: 'success', result: 'x' }, { error: 'rate_limit' }).statusCode, 429);
  const overloaded = claudeFailure({ is_error: true, subtype: 'success', api_error_status: 529, api_error_type: 'overloaded_error', result: 'Overloaded' });
  assert.equal(overloaded.statusCode, 529);
  assert.equal(overloaded.code, undefined);
  assert.match(claudeFailure({ subtype: 'error_max_turns' }).message, /Presupuesto de turnos agotado/);
  assert.equal(classifyBlocker(claudeFailure({ subtype: 'error_max_turns' }), {}, now).category, 'budget');
});
