import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startOpenCode, engineEnv, openCodePermission, assertModelAvailable } from '../src/opencode.mjs';
import { claudeTools } from '../src/claude-code.mjs';
import { CONTEXT_CAP, executionRoute, spentFromTokens, variantRank } from '../src/engine-rules.mjs';
import { cappedLimit, contextCapConfig, overflowThreshold, acceptsImages, defaultCatalogFile, readOpenCodeCatalog } from '../src/opencode-catalog.mjs';
import { resultText, rateLimited, limitReset } from '../src/engine-connection.mjs';
import { defaultVariant } from '../src/communication.mjs';
import { parseLimitWait } from '../src/waiting.mjs';
import { classifyBlocker } from '../src/run-blockers.mjs';
import { blindReason, spentFromUsage } from '../src/judge.mjs';
import { judgeFor } from '../src/model-routing.mjs';

async function temp(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'phantom-parity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// Motor falso: vuelca entorno y configuración y anuncia una URL; no habla con ningún proveedor.
async function fakeEngine(dir) {
  const dump = path.join(dir, 'dump.json'), binary = path.join(dir, 'opencode');
  await writeFile(binary, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(dump)}, JSON.stringify(process.env));\nconsole.log('listening on http://127.0.0.1:4999');\nsetInterval(() => {}, 1000);\n`);
  await chmod(binary, 0o755);
  return { binary, read: async () => JSON.parse(await readFile(dump, 'utf8')) };
}

const gate = { url: 'http://127.0.0.1:1', token: 'tok', capabilities: { knowledge: false, skills: false, bash: false } };

test('CONTEXT_CAP es 140000 y la fórmula de tokens excluye cache read', () => {
  assert.equal(CONTEXT_CAP, 140000);
  assert.equal(spentFromTokens({ input: 10, output: 5, reasoning: 2, cache: { read: 1000, write: 7 } }), 24);
  assert.equal(spentFromTokens({ input: 3, output: 1, cache: { read: 9, write: 4 } }), 8, 'forma de Claude Code (sin reasoning)');
  assert.equal(spentFromTokens({}), null);
  assert.equal(spentFromUsage({ reports: [{ tokens: { input: 1, output: 1, cache: { read: 50, write: 3 } } }, { tokens: { input: 2, reasoning: 4 } }] }), 11);
});

test('executionRoute: openrouter/* es OpenCode aunque el modelo sea claude o codex; claude/codex directos no', () => {
  for (const model of ['openrouter/anthropic/claude-sonnet-4.5', 'openrouter/openai/gpt-5-codex', 'openrouter/qwen/qwen3-coder:free', 'openrouter/~anthropic/claude-opus-latest']) {
    assert.deepEqual(executionRoute(model), { client: 'opencode', model }, model);
  }
  for (const model of ['anthropic/claude-3', 'codex/default', 'openrouter/a/b/c', 'openrouter/anthropic/claude sonnet']) assert.equal(executionRoute(model), null, model);
  assert.deepEqual(executionRoute('claude-code/opus'), { client: 'claude-code', model: 'claude-code/opus' });
});

test('el entorno del motor es una lista blanca: credenciales de OpenRouter, rutas XDG y OPENCODE_* del operador', () => {
  const source = { HOME: '/h', PATH: '/bin', USER: 'u', XDG_DATA_HOME: '/h/.local/share', XDG_CACHE_HOME: '/h/.cache', OPENROUTER_API_KEY: 'sk-or',
    ANTHROPIC_API_KEY: 'sk-ant', AWS_SECRET_ACCESS_KEY: 'aws', GITHUB_TOKEN: 'gh', OPENCODE_DB: '/tmp/x.db', OPENCODE_CONFIG: '/evil.json',
    OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX: '4000', PHANTOM_CONTROL_TOKEN: 'viejo' };
  const env = engineEnv(source, { DEEPSEEK_API_KEY: 'sk-ds' });
  assert.deepEqual(Object.keys(env).sort(), ['DEEPSEEK_API_KEY', 'HOME', 'OPENCODE_DB', 'OPENROUTER_API_KEY', 'PATH', 'USER', 'XDG_CACHE_HOME', 'XDG_DATA_HOME']);
});

test('permisos de OpenCode por carril: edición solo en direct, nada en conversation (igual que claudeTools)', () => {
  for (const lane of ['inspect', 'direct', 'coordinated', 'conversation']) {
    const permission = openCodePermission({ lane, capabilities: { bash: true } }), tools = claudeTools({ lane, capabilities: { bash: true } }).builtin;
    assert.equal(permission.edit === 'allow', tools.includes('Edit'), lane);
    assert.equal(permission.bash === 'allow', tools.includes('Bash'), lane);
    assert.equal(permission.read === 'allow', tools.includes('Read'), lane);
    assert.equal(permission['*'], 'deny');
  }
});

test('cappedLimit: OpenCode compacta con el contexto en 140k o antes, sin subir la ventana ni el output real', () => {
  const big = cappedLimit({ context: 1000000, output: 64000 });
  assert.deepEqual(big, { context: CONTEXT_CAP + 32000, output: 64000 });
  assert.equal(overflowThreshold(big), CONTEXT_CAP);
  const small = cappedLimit({ context: 131072, output: 16384 });
  assert.deepEqual(small, { context: 131072, output: 16384 }, 'una ventana menor no se agranda');
  assert.ok(overflowThreshold(small) <= CONTEXT_CAP);
  const withInput = cappedLimit({ context: 400000, input: 272000, output: 128000 });
  assert.equal(withInput.input, CONTEXT_CAP + 20000);
  assert.equal(overflowThreshold(withInput), CONTEXT_CAP);
  assert.equal(cappedLimit({ context: 0, output: 1 }), null);
});

test('contextCapConfig escribe provider.<p>.models.<id>.limit por cada modelo y conserva la configuración del operador', () => {
  const catalog = { openrouter: { models: { 'anthropic/claude-sonnet-4.5': { limit: { context: 1000000, output: 64000 } }, 'qwen/qwen3': { limit: { context: 32768, output: 8192 } } } } };
  const { provider, caps } = contextCapConfig(['openrouter/anthropic/claude-sonnet-4.5', 'openrouter/qwen/qwen3', 'openrouter/x/missing', 'claude-code/opus'], catalog,
    { base: { openrouter: { options: { timeout: 1 } } } });
  assert.deepEqual(provider.openrouter.options, { timeout: 1 });
  assert.deepEqual(provider.openrouter.models['anthropic/claude-sonnet-4.5'].limit, { context: 172000, output: 64000 });
  assert.deepEqual(provider.openrouter.models['qwen/qwen3'].limit, { context: 32768, output: 8192 });
  assert.deepEqual(caps.map(c => [c.model, c.applied]), [['openrouter/anthropic/claude-sonnet-4.5', true], ['openrouter/qwen/qwen3', true], ['openrouter/x/missing', false]]);
  assert.equal(caps[0].compactsAt, CONTEXT_CAP);
});

test('el catálogo por omisión es la caché de OpenCode y admite ruta propia', async t => {
  assert.equal(defaultCatalogFile({}, '/home/u'), '/home/u/.cache/opencode/models.json');
  assert.equal(defaultCatalogFile({ XDG_CACHE_HOME: '/c' }, '/home/u'), '/c/opencode/models.json');
  assert.equal(defaultCatalogFile({ PHANTOM_OPENCODE_MODELS: '/m.json' }, '/home/u'), '/m.json');
  const dir = await temp(t);
  assert.equal(await readOpenCodeCatalog(path.join(dir, 'no.json')), null);
});

test('startOpenCode: entorno filtrado, permisos del carril y tope de contexto en la configuración del motor', async t => {
  const dir = await temp(t), engine = await fakeEngine(dir), catalogFile = path.join(dir, 'models.json');
  await writeFile(catalogFile, JSON.stringify({ openrouter: { models: { 'anthropic/claude-sonnet-4.5': { limit: { context: 1000000, output: 64000 } }, 'qwen/qwen3': { limit: { context: 262144, output: 8192 } } } } }));
  const saved = process.env.AWS_SECRET_ACCESS_KEY;
  process.env.AWS_SECRET_ACCESS_KEY = 'no-debe-pasar';
  t.after(() => { if (saved === undefined) delete process.env.AWS_SECRET_ACCESS_KEY; else process.env.AWS_SECRET_ACCESS_KEY = saved; });
  const started = await startOpenCode({ root: dir, gate, budget: { maxTurns: 3 }, binary: engine.binary, lane: 'inspect', catalogFile,
    model: 'openrouter/anthropic/claude-sonnet-4.5', models: ['openrouter/qwen/qwen3'], env: { OPENROUTER_API_KEY: 'sk-or-test' } });
  t.after(() => started.stop());
  const env = await engine.read();
  assert.equal(env.AWS_SECRET_ACCESS_KEY, undefined);
  assert.equal(env.OPENROUTER_API_KEY, 'sk-or-test');
  assert.equal(env.HOME, process.env.HOME, 'auth.json de OpenCode sigue en ~/.local/share/opencode');
  const config = JSON.parse(env.OPENCODE_CONFIG_CONTENT);
  assert.equal(config.agent.phantom.permission.edit, undefined, 'inspect no edita');
  assert.deepEqual(config.provider.openrouter.models['anthropic/claude-sonnet-4.5'].limit, { context: 172000, output: 64000 });
  assert.deepEqual(config.provider.openrouter.models['qwen/qwen3'].limit, { context: 172000 - 32000 + 8192, output: 8192 });
  assert.equal(overflowThreshold(config.provider.openrouter.models['qwen/qwen3'].limit), CONTEXT_CAP);
  assert.deepEqual(started.contextCaps.map(cap => cap.applied), [true, true]);
});

test('assertModelAvailable valida la variante contra las del modelo en /provider', async () => {
  const engine = { request: async () => ({ connected: ['openrouter'], all: [{ id: 'openrouter', models: {
    'anthropic/claude-sonnet-4.5': { variants: { low: {}, high: {} }, capabilities: { input: { image: true } } }, 'qwen/qwen3': { variants: {} } } }] }) };
  const info = await assertModelAvailable(engine, 'openrouter/anthropic/claude-sonnet-4.5', undefined, { variant: 'high' });
  assert.equal(acceptsImages(info), true);
  await assert.rejects(assertModelAvailable(engine, 'openrouter/anthropic/claude-sonnet-4.5', undefined, { variant: 'max' }), /model_variant_unavailable: .*admite low\|high/);
  await assert.rejects(assertModelAvailable(engine, 'openrouter/qwen/qwen3', undefined, { variant: 'low' }), /model_variant_unavailable: .*no declara variantes/);
  await assertModelAvailable(engine, 'openrouter/qwen/qwen3');
});

test('defaultVariant: low en direct solo con Claude Code; OpenCode usa la del modelo', () => {
  assert.equal(defaultVariant('direct', undefined, 'claude-code/sonnet'), 'low');
  assert.equal(defaultVariant('direct', undefined, 'openrouter/qwen/qwen3'), undefined);
  assert.equal(defaultVariant('direct', 'high', 'openrouter/qwen/qwen3'), 'high');
  assert.equal(defaultVariant('inspect', undefined, 'claude-code/sonnet'), undefined);
});

test('judgeFor ordena variantes con el orden común y no toca variantes sin rango', () => {
  const plan = { models: { a: { id: 'openrouter/x/y', tier: 2 } } };
  assert.ok(variantRank('minimal') < variantRank('low') && variantRank('xhigh') < variantRank('max'));
  assert.equal(judgeFor({ plan, configured: { model: 'openrouter/x/y', variant: 'low' }, executor: { model: 'openrouter/x/y', variant: 'high' } }).variant, 'high');
  assert.equal(judgeFor({ plan, configured: { model: 'openrouter/x/y', variant: 'thinking' }, executor: { model: 'openrouter/x/y', variant: 'high' } }).variant, 'thinking');
  assert.equal(judgeFor({ plan, configured: { model: 'openrouter/x/y', variant: 'high' }, executor: { model: 'openrouter/x/y', variant: 'thinking' } }).variant, 'high');
});

test('un 429 de OpenRouter queda como límite del proveedor con hora de reinicio para waiting y la cola de cuota', () => {
  const now = Date.parse('2026-12-10T12:00:00Z'), reset = now + 3600000;
  const error = { name: 'APIError', data: { message: 'Rate limit exceeded: free-models-per-day', statusCode: 429, isRetryable: true, responseHeaders: { 'X-RateLimit-Reset': String(reset) } } };
  assert.equal(rateLimited(error), true);
  assert.equal(limitReset(error.data.responseHeaders, now), new Date(reset).toISOString());
  assert.equal(limitReset({ 'retry-after': '30' }, now), new Date(now + 30000).toISOString());
  let failure;
  try { resultText({ info: { providerID: 'openrouter', error: { ...error, data: { ...error.data, responseHeaders: { 'x-ratelimit-reset': String(Date.now() + 3600000) } } } } }); }
  catch (caught) { failure = caught; }
  assert.match(failure.message, /^rate_limit: openrouter respondió 429/);
  assert.equal(failure.statusCode, 429);
  assert.ok(failure.retryAt);
  const wait = parseLimitWait(failure.message);
  assert.equal(wait.resetsAt, failure.retryAt);
  assert.equal(classifyBlocker(failure).category, 'quota');
  assert.equal(classifyBlocker(failure).retryAt, failure.retryAt);
});

test('judge visual en OpenCode: sin visión el ítem visual no se pide al modelo', async () => {
  assert.equal(await blindReason('openrouter/x/y', { capabilities: { input: { image: true } } }), null);
  assert.match(await blindReason('openrouter/x/y', { modalities: { input: ['text'] } }), /no admite imágenes/);
  assert.match(await blindReason('openrouter/x/y', {}, { catalog: { openrouter: { models: { 'x/y': { modalities: { input: ['text'] } } } } } }), /no admite imágenes/);
  assert.equal(await blindReason('openrouter/x/y', {}, { catalog: {} }), null, 'sin dato no se decide');
});

test('limits y waiting: los 429 de OpenRouter guardados por OpenCode aparecen como aviso del proveedor', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const { openRouterLimitHits } = await import('../src/ledger-sources.mjs');
  const { limitsStatus } = await import('../src/limits.mjs');
  const dir = await temp(t), db = path.join(dir, 'opencode.db'), now = Date.parse('2026-12-10T12:00:00Z');
  const sqlite = new DatabaseSync(db);
  sqlite.exec('CREATE TABLE message (id text primary key, session_id text, time_created integer, time_updated integer, data text)');
  const insert = sqlite.prepare('INSERT INTO message VALUES (?, ?, ?, ?, ?)');
  const error = (statusCode, headers = {}) => ({ name: 'APIError', data: { message: 'Rate limit exceeded: free-models-per-min', statusCode, responseHeaders: headers } });
  insert.run('m1', 's1', now - 3600000, now, JSON.stringify({ role: 'assistant', providerID: 'openrouter', modelID: 'qwen/qwen3', error: error(429, { 'X-RateLimit-Reset': String(now + 600000) }) }));
  insert.run('m2', 's1', now - 1800000, now, JSON.stringify({ role: 'assistant', providerID: 'openai', modelID: 'gpt-5', error: error(429) }));
  insert.run('m3', 's1', now - 1700000, now, JSON.stringify({ role: 'assistant', providerID: 'openrouter', modelID: 'x/y', error: error(400) }));
  insert.run('m4', 's1', now - 30 * 86400000, now, JSON.stringify({ role: 'assistant', providerID: 'openrouter', modelID: 'x/y', error: error(429) }));
  sqlite.close();
  const hits = await openRouterLimitHits(db, { since: '2026-12-09' });
  assert.deepEqual(hits.map(hit => [hit.class, hit.model, hit.resetsAt]), [['rate', 'openrouter/qwen/qwen3', new Date(now + 600000).toISOString()]]);
  const { providers } = await limitsStatus({ codexDir: path.join(dir, 'no'), claudeDir: path.join(dir, 'no'), opencodeDb: db, now });
  assert.deepEqual(providers.find(p => p.id === 'openrouter'), { id: 'openrouter', label: 'OpenRouter', connected: true,
    notices: [{ kind: 'rate', count: 1, resetsAt: new Date(now + 600000).toISOString(), active: true }] });
  assert.equal((await limitsStatus({ codexDir: dir, claudeDir: dir, now })).providers.some(p => p.id === 'openrouter'), false, 'sin opencodeDb no se lee');
});
