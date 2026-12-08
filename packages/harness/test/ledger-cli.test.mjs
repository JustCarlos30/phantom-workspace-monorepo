import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../src/store.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const timestamp = '2026-11-13T12:00:00.000Z';
const jsonl = (filename, lines) => writeFileSync(filename, lines.map(line => JSON.stringify(line)).join('\n') + '\n');

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'phantom-ledger-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data'), codex = path.join(root, 'codex'), claude = path.join(root, 'claude');
  const workspace = path.join(root, 'workspace');
  for (const directory of [codex, claude, workspace]) mkdirSync(directory);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const task = { id: 'task-fixture', latestRun: 'run-new', project: { id: 'project-fixture' }, contract: { workspace } };
    store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
    for (const run of [
      { id: 'run-old', sessionId: 'owned-old', startedAt: '2020-01-01T12:00:00.000Z', status: 'completed' },
      { id: 'run-new', sessionId: 'owned-new', startedAt: timestamp, status: 'failed', usage: { reports: [
        { provider: 'openai', model: 'gpt-6.1-sol', tokens: { input: 100, cache: { read: 20, write: 10 }, output: 30, reasoning: 5 }, cost: 0.1 },
      ] } },
    ]) store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(run.id, task.id, JSON.stringify(run));
  } finally { store.close(); }

  const opencode = path.join(root, 'opencode.db');
  const db = new DatabaseSync(opencode);
  try {
    db.exec(`CREATE TABLE session (id TEXT, parent_id TEXT, directory TEXT, time_created INTEGER,
      model TEXT, tokens_input INTEGER, tokens_cache_read INTEGER, tokens_cache_write INTEGER,
      tokens_output INTEGER, tokens_reasoning INTEGER);
      CREATE TABLE message (session_id TEXT, data TEXT);
      CREATE TABLE part (session_id TEXT, data TEXT);`);
    for (const [id, parent] of [['standalone', null], ['owned-new', null], ['owned-old', null], ['owned-child', 'owned-new']]) {
      db.prepare('INSERT INTO session VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, parent, path.join(workspace, 'child'), Date.parse(timestamp), JSON.stringify({ providerID: 'openai', id: 'gpt-6.1-sol' }), 200, 50, 10, 40, 5);
      db.prepare('INSERT INTO message VALUES (?,?)').run(id, JSON.stringify({ role: 'assistant', tokens: { input: 200, cache: { read: 50, write: 10 } } }));
    }
  } finally { db.close(); }

  jsonl(path.join(codex, 'session.jsonl'), [
    { type: 'session_meta', payload: { id: 'codex-session', timestamp, cwd: workspace } },
    { type: 'turn_context', payload: { model: 'gpt-6.1-sol', effort: 'high' } },
    { type: 'token_usage_record', payload: { usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100, reasoning_output_tokens: 25 } } },
    { type: 'event_msg', timestamp, payload: { type: 'token_count', rate_limits: { primary: { used_percent: 42, window_minutes: 10080, resets_at: 1795000000 }, plan_type: 'plus' } } },
  ]);
  jsonl(path.join(claude, 'session.jsonl'), [
    { type: 'assistant', timestamp, sessionId: 'claude-session', cwd: `${workspace}-neighbor`, message: {
      id: 'claude-message', model: 'claude-model', usage: { input_tokens: 300, cache_read_input_tokens: 100, cache_creation_input_tokens: 20, output_tokens: 50, output_tokens_details: { thinking_tokens: 15 } },
    } },
  ]);

  const run = (...args) => spawnSync(process.execPath, [cli, 'ledger', '--data', data,
    '--opencode-db', opencode, '--codex-dir', codex, '--claude-dir', claude, '--since', '2026-11-01', ...args],
  { encoding: 'utf8', timeout: 30000 });
  const json = (...args) => {
    const result = run('--json', ...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  return { root, data, opencode, codex, claude, workspace, run, json };
}

test('ledger --json agrupa las cuatro fuentes y conserva contadores y cuota reportados', t => {
  const { json } = fixture(t);
  const result = json('--by', 'source');
  assert.deepEqual(result.sources, ['phantom', 'opencode', 'codex', 'claude']);
  assert.deepEqual(result.rows.map(row => row.key), ['claude', 'codex', 'opencode', 'phantom']);
  assert.ok(result.rows.every(row => row.records === 1 && row.calls === 1));
  assert.deepEqual(result.rows.find(row => row.key === 'codex').tokens, { input: 600, cacheRead: 400, cacheWrite: 0, output: 100, reasoning: 25 });
  const phantom = result.rows.find(row => row.key === 'phantom');
  assert.equal(phantom.failed, 1);
  assert.equal(phantom.completed, 0);
  assert.equal(phantom.wastedTokens, 150);
  assert.deepEqual([phantom.knownOutcomes, phantom.unknownOutcomes, phantom.outcomeCoverage], [1, 0, 1]);
  const codex = result.rows.find(row => row.key === 'codex');
  assert.deepEqual([codex.knownOutcomes, codex.unknownOutcomes, codex.outcomeCoverage, codex.wastedTokens], [0, 1, 0, 0]);
  assert.equal(result.quota.usedPercent, 42);
  assert.equal(result.quota.windowMinutes, 10080);
  assert.equal(Object.hasOwn(result, 'alerts'), false);
});

test('ledger --by model reúne modelos canónicos de distintas fuentes y conserva thinking de Claude', t => {
  const { json } = fixture(t);
  const result = json('--by', 'model');
  assert.deepEqual(result.rows.map(row => row.key), ['anthropic/claude-model', 'openai/gpt-6.1-sol']);
  const openai = result.rows.find(row => row.key === 'openai/gpt-6.1-sol');
  assert.equal(openai.records, 3);
  assert.equal(openai.calls, 3);
  assert.deepEqual(openai.tokens, { input: 900, cacheRead: 470, cacheWrite: 20, output: 170, reasoning: 35 });
  const claude = result.rows.find(row => row.key === 'anthropic/claude-model');
  assert.equal(claude.records, 1);
  assert.equal(claude.tokens.reasoning, 15);
  assert.equal(claude.tokens.output, 50);
});

test('ledger --alerts devuelve alertas en vez de agregados y respeta los filtros', t => {
  const { json, workspace } = fixture(t);
  const result = json('--alerts');
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.alerts.map(item => item.type), ['high_effort', 'failed_run']);
  assert.deepEqual(json('--alerts', '--source', 'claude').alerts, []);
  assert.deepEqual(json('--alerts', '--since', '2026-11-14').alerts, []);
  assert.equal(json('--alerts', '--workspace', workspace).alerts.length, 2);
});

test('ledger excluye sesiones OpenCode de todos los runs Phantom aunque no seleccione Phantom', t => {
  const { json } = fixture(t);
  const result = json('--source', 'opencode', '--by', 'session');
  assert.deepEqual(result.sources, ['opencode']);
  assert.deepEqual(result.rows.map(row => row.key), ['standalone']);
  assert.equal(result.rows[0].tokens.input, 200);
  assert.equal(result.quota, null);
});

test('ledger CLI Claude excluye solo identidad nativa acreditada de executor y juez históricos', t => {
  const { json, data, claude, workspace } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    for (const [id, patch] of [
      ['run-old', { usage: { source: 'claude_code_stream_usage', nativeSessionIds: ['native-owned', 'native-round'] },
        judge: { usage: { source: 'claude_code_stream_usage', nativeSessionIds: ['native-judge'] } } }],
      ['run-new', { usage: { source: 'opencode', nativeSessionIds: ['untrusted'] } }],
    ]) {
      const run = store.run(id);
      store.db.prepare('UPDATE runs SET document = ? WHERE id = ?').run(JSON.stringify({ ...run, ...patch }), id);
    }
  } finally { store.close(); }
  for (const id of ['native-owned', 'native-round', 'native-judge', 'native-owned-neighbor', 'native', 'owned-old', 'untrusted', 'independent']) {
    jsonl(path.join(claude, `${id}.jsonl`), [{ type: 'assistant', timestamp, sessionId: id, cwd: workspace,
      message: { id: `msg-${id}`, model: 'claude-model', usage: { input_tokens: 10, output_tokens: 2 } } }]);
  }
  const files = readdirSync(claude).map(name => path.join(claude, name));
  const before = files.map(file => readFileSync(file));
  const expected = ['claude-session', 'independent', 'native', 'native-owned-neighbor', 'owned-old', 'untrusted'];
  for (const source of ['claude', 'phantom,claude']) {
    const result = json('--source', source, '--by', 'session');
    assert.deepEqual(result.rows.filter(row => !row.key.startsWith('run-')).map(row => row.key).sort(), expected);
    assert.ok(result.rows.filter(row => expected.includes(row.key)).every(row => row.unknownOutcomes === 1));
  }
  for (const [index, file] of files.entries()) assert.deepEqual(readFileSync(file), before[index]);
});

test('all correlaciona Claude por sessionId explícito, conserva fuente individual y no deduplica por tiempo/modelo', t => {
  const { json, data, claude, workspace } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const run = store.run('run-new');
    run.requestedModel = 'claude-code/fake'; run.sessionId = 'claude-session';
    run.workspace = path.join(workspace, 'observed');
    store.saveRun(run);
  } finally { store.close(); }
  jsonl(path.join(claude, 'unlinked.jsonl'), [{ type: 'assistant', timestamp, sessionId: 'unlinked', cwd: workspace, message: {
    id: 'same-message', model: 'claude-model', usage: { input_tokens: 300, output_tokens: 50 },
  } }]);
  const individual = json('--source', 'claude', '--by', 'session');
  assert.deepEqual(individual.rows.map(row => row.key), ['claude-session', 'unlinked']);
  const combined = json('--by', 'session');
  assert.equal(combined.rows.some(row => row.key === 'claude-session'), false);
  assert.equal(combined.rows.find(row => row.key === 'unlinked').tokens.input, 300);
  assert.equal(combined.rows.some(row => row.key === 'owned-new'), true, 'un ID de otro motor no excluye OpenCode');
  const attributed = json('--source', 'phantom', '--by', 'project');
  assert.deepEqual(attributed.rows.map(row => row.key), [path.join(workspace, 'observed')]);
});

test('all excluye sesión del judge directo explícita y cuenta su consumo en Phantom', t => {
  const { json, data, claude } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const run = store.run('run-new');
    run.judge = { model: 'claude-code/fake', sessionId: 'claude-session', usage: { reports: [
      { provider: 'anthropic', model: 'claude-model', tokens: { input: 300, output: 50 }, cost: 0.2 },
    ] } };
    store.saveRun(run);
  } finally { store.close(); }
  const combined = json('--by', 'source');
  assert.equal(combined.rows.some(row => row.key === 'claude'), false);
  assert.equal(combined.rows.find(row => row.key === 'phantom').tokens.input, 400);
  assert.equal(json('--source', 'claude', '--by', 'source').rows[0].tokens.input, 300);
  assert.ok(readFileSync(path.join(claude, 'session.jsonl')).length);
});

test('CLI combinada no suma otra vez el rollup de un hijo con sesión y mensaje explícitos', t => {
  const { json, data, workspace } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const child = store.run('run-new'); child.usage.reports[0].messageId = 'child-message'; store.saveRun(child);
    const parent = { id: 'run-rollup', taskId: 'task-fixture', sessionId: null, startedAt: timestamp, status: 'completed', workspace,
      usage: { source: 'coordinated_children', reports: [{ ...child.usage.reports[0], runId: child.id }], estimatedCost: 0.1 } };
    store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(parent.id, parent.taskId, JSON.stringify(parent));
  } finally { store.close(); }
  const individual = json('--source', 'phantom', '--by', 'source').rows[0];
  assert.equal(individual.tokens.input, 200); assert.equal(individual.calls, 2);
  const combined = json('--by', 'source').rows.find(row => row.key === 'phantom');
  assert.equal(combined.tokens.input, 100); assert.equal(combined.calls, 1);
  assert.equal(combined.records, 2, 'las filas y outcomes de runs conservan su semántica');
});

test('ledger omite fuentes ausentes con aviso y no crea estado nuevo', t => {
  const { run, json, root, data } = fixture(t);
  const missing = path.join(root, 'missing');
  const result = run('--json', '--data', missing, '--opencode-db', path.join(missing, 'opencode.db'),
    '--codex-dir', path.join(missing, 'codex'), '--claude-dir', path.join(missing, 'claude'));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { rows: [], quota: null, sources: [] });
  for (const source of ['phantom', 'opencode', 'codex', 'claude']) assert.match(result.stderr, new RegExp(`fuente ${source} ausente`));
  assert.ok(!readdirSync(root).includes('missing'));
  assert.equal(json('--by', 'source', '--claude-dir', missing).rows.length, 3);
  assert.ok(readdirSync(data).includes('phantom.sqlite'));
});

test('ledger filtra prefijos de ruta por directorio y aplica fecha inclusiva a todas las fuentes', t => {
  const { json, workspace } = fixture(t);
  assert.deepEqual(json('--by', 'source', '--workspace', path.join(workspace, '.', 'child', '..')).rows.map(row => row.key), ['codex', 'opencode', 'phantom']);
  assert.equal(json('--by', 'source', '--since', '2026-11-13').rows.length, 4);
  assert.deepEqual(json('--by', 'source', '--since', '2026-11-14').rows, []);
  assert.deepEqual(json('--source', 'codex,claude,codex', '--by', 'source').sources, ['codex', 'claude']);
});

test('ledger presenta tabla alineada, abreviaturas y cuota compartida; texto de alertas', t => {
  const { run } = fixture(t);
  const result = run('--by', 'source');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^key\s+records\s+calls\s+completed\s+failed\s+input\s+cacheRead\s+cacheWrite\s+output\s+reasoning\s+unknown\s+wasted\s+maxContext/m);
  assert.match(result.stdout, /n\/d/);
  assert.match(result.stdout, /Aviso: cobertura parcial de desenlaces/);
  assert.match(result.stdout, /1k/);
  assert.match(result.stdout, /Cuota semanal Codex\/OpenAI: 42%/);
  assert.match(result.stdout, /comparten Codex, OpenCode y Phantom.*misma cuenta OpenAI/);
  const resultAlerts = run('--alerts');
  assert.equal(resultAlerts.status, 0, resultAlerts.stderr);
  assert.match(resultAlerts.stdout, /failed_run/);
  assert.doesNotMatch(resultAlerts.stdout, /completed\s+failed/);
});

test('ledger tabla: sin desenlaces conocidos muestra wasted n/d y sin aviso cuando la cobertura es total', t => {
  const { run } = fixture(t);
  const unknown = run('--source', 'codex', '--by', 'source');
  assert.equal(unknown.status, 0, unknown.stderr);
  assert.match(unknown.stdout, /^codex\s.*\sn\/d\s/m);
  assert.match(unknown.stdout, /cobertura parcial/);
  const full = run('--source', 'phantom', '--by', 'source');
  assert.equal(full.status, 0, full.stderr);
  assert.doesNotMatch(full.stdout, /n\/d|cobertura parcial/);
});

test('ledger no altera las bases ni los transcripts consultados', t => {
  const { json, data, opencode, codex, claude } = fixture(t);
  const files = [path.join(data, 'phantom.sqlite'), opencode, path.join(codex, 'session.jsonl'), path.join(claude, 'session.jsonl')];
  const before = files.map(file => readFileSync(file));
  json('--by', 'source');
  json('--alerts');
  for (const [index, file] of files.entries()) assert.deepEqual(readFileSync(file), before[index]);
});

test('ledger rechaza opciones inválidas aun sin fuentes presentes', t => {
  const { run, root } = fixture(t);
  for (const args of [['--source', 'invalid'], ['--source', ''], ['--by', 'invalid'], ['--since', '2026-02-30'], ['--since', 'ayer']]) {
    const result = run('--data', path.join(root, 'missing'), ...args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /source|by|YYYY-MM-DD/);
  }
});

const prices = { version: 1, models: {}, prices: { 'openai/gpt-6.1-sol': { inputPerMTok: 2, outputPerMTok: 10, cacheReadPerMTok: 0.5, cacheWritePerMTok: 1 } } };
// 100 input, 20 cacheRead, 10 cacheWrite, 30 output + 5 reasoning (a tarifa de salida).
const expectedCost = (100 * 2 + 20 * 0.5 + 10 * 1 + 35 * 10) / 1e6;

test('ledger --models añade listCost a filas y salida de texto; sin tabla la salida no lo tiene', t => {
  const { root, run, json } = fixture(t);
  const file = path.join(root, 'prices.json');
  writeFileSync(file, JSON.stringify(prices));
  const without = json('--by', 'source', '--source', 'phantom');
  assert.ok(without.rows.every(row => !Object.hasOwn(row, 'listCost')));
  assert.doesNotMatch(run('--source', 'phantom').stdout, /listCost/);
  const priced = json('--by', 'source', '--models', file);
  assert.ok(Math.abs(priced.rows.find(row => row.key === 'phantom').listCost - expectedCost) < 1e-12);
  // Las demás fuentes no se tarifan: null, nunca un número parcial.
  assert.equal(priced.rows.find(row => row.key === 'codex').listCost, null);
  const text = run('--source', 'phantom', '--models', file);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /listCost/);
  assert.match(text.stdout, /\$0\.0006/);
  const missing = run('--models', path.join(root, 'no-existe.json'));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /models_invalid/);
});

test('ledger usa <workspace>/phantom.models.json si existe y --models tiene prioridad', t => {
  const { root, workspace, json } = fixture(t);
  assert.ok(json('--workspace', workspace, '--source', 'phantom').rows.every(row => !Object.hasOwn(row, 'listCost')));
  writeFileSync(path.join(workspace, 'phantom.models.json'), JSON.stringify(prices));
  const fromWorkspace = json('--workspace', workspace, '--source', 'phantom');
  assert.ok(Math.abs(fromWorkspace.rows[0].listCost - expectedCost) < 1e-12);
  const other = path.join(root, 'other.json');
  writeFileSync(other, JSON.stringify({ ...prices, prices: { 'openai/gpt-6.1-sol': { inputPerMTok: 0, outputPerMTok: 0, cacheReadPerMTok: 0, cacheWritePerMTok: 0 } } }));
  assert.equal(json('--workspace', workspace, '--source', 'phantom', '--models', other).rows[0].listCost, 0);
});

test('ledger agrupa por lane, finalModel y escalated con runs de ruteo y antiguos', t => {
  const { data, json } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const task = { id: 'task-routed', latestRun: 'run-routed', project: { id: 'project-fixture' }, contract: { lane: 'direct', workspace: '/tmp/routed' } };
    store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
    const run = { id: 'run-routed', status: 'completed', startedAt: timestamp, requestedModel: 'claude-code/haiku', finalModel: 'claude-code/sonnet', escalations: 1, rung: 1 };
    store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(run.id, task.id, JSON.stringify(run));
  } finally { store.close(); }
  const keys = by => Object.fromEntries(json('--source', 'phantom', '--by', by).rows.map(row => [row.key, row.records]));
  assert.deepEqual(keys('lane'), { null: 1, direct: 1 });
  assert.deepEqual(keys('finalModel'), { null: 1, 'claude-code/sonnet': 1 });
  assert.deepEqual(keys('escalated'), { no: 1, 'sí': 1 });
});

test('ledger --source phantom limita la salida al almacén de --data (sin OpenCode, Codex, Claude ni cuota)', t => {
  const { json } = fixture(t);
  assert.deepEqual(json('--by', 'source').sources, ['phantom', 'opencode', 'codex', 'claude']);
  const only = json('--by', 'source', '--source', 'phantom');
  assert.deepEqual(only.sources, ['phantom']);
  assert.equal(only.quota, null);
  assert.deepEqual(only.rows.map(row => row.key), ['phantom']);
});
