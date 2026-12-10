import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadModule } from './load.mjs';
const { validateModelsFile, modelClient } = await loadModule('../src/shared/models-file.ts');
const { ModelsConfig, openRouterCatalog, DEFAULT_TITLE_MODEL } = await loadModule('../src/main/models-config.ts');

const root = new URL('../../../', import.meta.url);
const repoFile = JSON.parse(await readFile(new URL('phantom.models.json', root), 'utf8'));
const example = JSON.parse(await readFile(new URL('packages/harness/examples/phantom.models.example.json', root), 'utf8'));
const errors = file => validateModelsFile(file).filter(issue => issue.level === 'error');
const paths = file => errors(file).map(issue => issue.path);
const clone = value => structuredClone(value);

test('el phantom.models.json del repo y el ejemplo del harness son válidos', () => {
  assert.deepEqual(errors(repoFile), []);
  assert.deepEqual(errors(example), []);
  // El ejemplo escala directo hasta opus con judge sonnet: el harness lo eleva, la app solo avisa.
  assert.deepEqual(validateModelsFile(example).filter(issue => issue.level === 'warning').map(issue => issue.path), ['lanes.direct.judge.model']);
});

test('los casos que el harness rechaza al cargar se rechazan aquí con su ruta y en español', () => {
  const cases = [
    ['versión distinta de 1', file => { file.version = 2; }, 'version'],
    ['clave desconocida', file => { file.extra = true; }, ''],
    ['alias que no existe', file => { file.lanes.direct.judge.model = 'gpt'; }, 'lanes.direct.judge.model'],
    ['variante de Claude inválida', file => { file.planner.variant = 'turbo'; }, 'planner.variant'],
    ['escalera vacía', file => { file.lanes.direct.executor.ladder = []; }, 'lanes.direct.executor.ladder'],
    ['escalera que baja de tier', file => { file.lanes.direct.executor.ladder = [{ model: 'sonnet' }, { model: 'haiku' }]; }, 'lanes.direct.executor.ladder[1].model'],
    ['escalera que cambia de cliente', file => { file.models.flash = { id: 'openrouter/qwen3-flash', tier: 3 }; file.lanes.direct.executor.ladder.push({ model: 'flash' }); }, 'lanes.direct.executor.ladder[2].model'],
    ['start fuera de la escalera', file => { file.lanes.direct.executor.start.risk.high = 5; }, 'lanes.direct.executor.start.risk.high'],
    ['judge barato más fuerte que el del carril', file => { file.lanes.direct.judge.cascade.first = { model: 'opus' }; }, 'lanes.direct.judge.cascade.first.model'],
    ['cascada fuera de directo y coordinado', file => { file.lanes.live.judge.cascade = { first: { model: 'haiku' } }; }, 'lanes.live.judge.cascade'],
    ['judge automático fuera de directo', file => { file.lanes.coordinated.judge.auto = true; }, 'lanes.coordinated.judge.auto'],
    ['rechazo dirigido fuera de coordinado', file => { file.lanes.direct.judge.retryChildren = true; }, 'lanes.direct.judge.retryChildren'],
    ['rol que el carril no admite', file => { file.lanes.direct.children = file.lanes.direct.executor; }, 'lanes.direct.children'],
    ['Claude con proveedor directo por OpenCode', file => { file.models.haiku.id = 'anthropic/claude-haiku-5-5'; }, 'models.haiku.id'],
    ['id sin proveedor', file => { file.models.haiku.id = 'haiku'; }, 'models.haiku.id'],
    ['tier no entero', file => { file.models.haiku.tier = 1.5; }, 'models.haiku.tier'],
    ['precio negativo', file => { file.models.haiku.price.inputPerMTok = -1; }, 'models.haiku.price.inputPerMTok'],
    ['escalado fuera de rango', file => { file.escalation.maxSteps = 3; }, 'escalation.maxSteps'],
  ];
  for (const [name, change, path] of cases) {
    const file = clone(repoFile);
    change(file);
    assert.ok(paths(file).includes(path), `${name}: ${JSON.stringify(errors(file))}`);
    assert.ok(errors(file).every(issue => !/expected|invalid input/i.test(issue.message)), `${name}: mensaje en español`);
  }
});

test('ids: Claude Code, OpenRouter con autor y :free (también Claude o Codex de OpenRouter); Claude o Codex con proveedor directo no', () => {
  assert.equal(modelClient('claude-code/sonnet'), 'claude-code');
  assert.equal(modelClient('openrouter/google/gemini-3.1-flash-lite'), 'opencode');
  assert.equal(modelClient('openrouter/google/gemma-4-26b-a4b-it:free'), 'opencode');
  assert.equal(modelClient('openrouter/anthropic/claude-sonnet-5-5'), 'opencode');
  assert.equal(modelClient('openrouter/openai/codex-mini'), 'opencode');
  assert.equal(modelClient('anthropic/claude-sonnet-5-5'), null);
  assert.equal(modelClient('openai/codex-mini'), null);
  const file = clone(repoFile);
  file.models.flash = { id: 'openrouter/google/gemini-3.1-flash-lite', tier: 1 };
  file.lanes.inspect.executor.ladder = [{ model: 'flash', variant: 'low' }];
  assert.deepEqual(errors(file), []);
  assert.deepEqual(validateModelsFile(file).filter(issue => issue.level === 'warning').map(issue => issue.path), [], 'el harness ejecuta ids de OpenRouter con dos barras');
});

test('la regla de ids de la app es la misma que executionRoute del harness', async () => {
  const { executionRoute } = await import('../../../packages/harness/src/engine-rules.mjs');
  const ids = ['claude-code/haiku', 'claude-code/claude-opus-5-5', 'openrouter/google/gemini-3.1-flash-lite', 'openrouter/google/gemma-4-26b-a4b-it:free',
    'openrouter/anthropic/claude-sonnet-5-5', 'openrouter/openai/codex-mini', 'openrouter/~anthropic/claude-latest', 'anthropic/claude-sonnet-5-5',
    'openai/gpt-5-codex', 'openai/gpt-6.1-sol', 'google/gemini-3-pro', 'a/b/c', 'sin-barra', 'claude-code/', '', `x/${'y'.repeat(170)}`];
  for (const id of ids) assert.equal(modelClient(id), executionRoute(id)?.client ?? null, id);
});

const catalogFixture = {
  openrouter: { models: {
    'google/gemini-3.1-flash-lite': { id: 'google/gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', reasoning: true, reasoning_options: [{ type: 'effort', values: ['low', 'high'] }], attachment: true, modalities: { input: ['text', 'image'] }, limit: { context: 1048576, output: 65536 }, cost: { input: 0.25, output: 1.5, cache_read: 0.025 } },
    'anthropic/claude-haiku-5-5': { name: 'Claude Haiku', limit: { context: 200000 }, cost: { input: 1, output: 5 } },
    'old/model': { name: 'Viejo', status: 'deprecated' },
    'z-ai/glm-5.2': { name: 'GLM', reasoning_options: [{ type: 'toggle' }], modalities: { input: ['text'] }, limit: { context: 1000000 } },
  } },
};

test('catálogo: OpenRouter con ventana, precio, variantes e imágenes; sin obsoletos', () => {
  const models = openRouterCatalog(catalogFixture);
  assert.deepEqual(models.map(entry => entry.id), ['openrouter/anthropic/claude-haiku-5-5', 'openrouter/google/gemini-3.1-flash-lite', 'openrouter/z-ai/glm-5.2']);
  models.shift();
  assert.deepEqual(models[0], { id: 'openrouter/google/gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', provider: 'openrouter', context: 1048576, output: 65536, price: { input: 0.25, output: 1.5, cacheRead: 0.025 }, reasoning: true, images: true, variants: ['low', 'high'] });
  assert.deepEqual([models[1].variants, models[1].images, models[1].price], [[], false, undefined]);
});

async function setup(t, { file, stored = { coordinator: null, titleModel: null }, claude = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'phantom-models-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const repo = join(dir, 'repo'); await mkdir(repo);
  if (file !== undefined) await writeFile(join(repo, 'phantom.models.json'), typeof file === 'string' ? file : JSON.stringify(file, null, 2));
  const catalogFile = join(dir, 'models.json'); await writeFile(catalogFile, JSON.stringify(catalogFixture));
  let project = { id: 'p1', name: 'repo', path: repo, branch: 'main' };
  const config = new ModelsConfig({ project: () => project, stored: () => stored, catalogFile, claudeAvailable: async () => claude });
  return { config, repo, dir, setProject: value => { project = value; } };
}

test('leer: el archivo del proyecto con su huella, el catálogo con Claude Code y OpenRouter, el tope y los modelos de la app', async t => {
  const { config, repo, setProject } = await setup(t, { file: repoFile });
  const snapshot = await config.read();
  assert.equal(snapshot.state, 'ready');
  assert.equal(snapshot.file, join(repo, 'phantom.models.json'));
  assert.deepEqual(snapshot.document, repoFile, 'lo que no se edita (prices, escalation, profiles) se conserva');
  assert.match(snapshot.revision, /^[0-9a-f]{64}$/);
  assert.equal(snapshot.contextCap, 140_000);
  assert.ok(snapshot.catalog.models.some(entry => entry.id === 'claude-code/sonnet'));
  assert.ok(snapshot.catalog.models.some(entry => entry.id === 'openrouter/google/gemini-3.1-flash-lite'));
  assert.deepEqual(snapshot.app, { coordinator: { provider: 'claude', model: 'haiku' }, titleModel: DEFAULT_TITLE_MODEL, defaults: { coordinator: true, titleModel: true } });
  setProject(null);
  assert.equal((await config.read()).state, 'no-project');
});

test('modelos de la app: sin Claude Code la isla va con OpenCode; el planificador de OpenRouter es el modelo ligero', async t => {
  const file = clone(repoFile);
  file.models.flash = { id: 'openrouter/z-ai/glm-5.2', tier: 1 };
  file.planner = { model: 'flash' };
  const { config } = await setup(t, { file, claude: false });
  assert.deepEqual(await config.coordinator(), { provider: 'opencode', model: 'openrouter/z-ai/glm-5.2' });
  assert.equal(await config.titleModel(), 'openrouter/z-ai/glm-5.2');
  const stored = await setup(t, { file, stored: { coordinator: { provider: 'claude', model: 'sonnet' }, titleModel: 'openrouter/google/gemini-3.1-flash-lite' } });
  assert.deepEqual(await stored.config.coordinator(), { provider: 'claude', model: 'sonnet' }, 'lo guardado manda');
  assert.equal(await stored.config.titleModel(), 'openrouter/google/gemini-3.1-flash-lite');
});

test('guardar: un archivo válido se escribe de forma atómica; uno con errores no toca el disco; otro cambio en disco se respeta', async t => {
  const { config, repo, setProject } = await setup(t, { file: repoFile });
  const target = join(repo, 'phantom.models.json');
  const before = await config.read();
  const next = clone(before.document);
  next.lanes.live.judge.variant = 'high';
  const saved = await config.save({ document: next, revision: before.revision });
  assert.equal(saved.saved, true);
  assert.equal(JSON.parse(await readFile(target, 'utf8')).lanes.live.judge.variant, 'high');
  assert.deepEqual(await readdir(repo), ['phantom.models.json'], 'no quedan temporales');

  const bad = clone(next); bad.lanes.direct.judge.cascade.first = { model: 'opus' };
  const rejected = await config.save({ document: bad, revision: saved.snapshot.revision });
  assert.equal(rejected.saved, false);
  assert.deepEqual(rejected.issues.map(issue => issue.path), ['lanes.direct.judge.cascade.first.model']);
  assert.equal(JSON.parse(await readFile(target, 'utf8')).lanes.direct.judge.cascade.first.model, 'haiku', 'un archivo inválido nunca se escribe');

  await writeFile(target, JSON.stringify(repoFile));
  const stale = await config.save({ document: next, revision: saved.snapshot.revision });
  assert.equal(stale.saved, false);
  assert.match(stale.message, /cambió fuera de la app/);

  assert.equal((await config.save({ nope: 1 })).saved, false);
  setProject(null);
  assert.match((await config.save({ document: next, revision: null })).message, /Abre un proyecto/);
});

test('guardar sin archivo lo crea; un archivo ilegible se informa y no se edita', async t => {
  const { config, repo } = await setup(t);
  const missing = await config.read();
  assert.deepEqual([missing.state, missing.document, missing.revision], ['missing', null, null]);
  const document = { version: 1, models: { haiku: { id: 'claude-code/haiku', tier: 1 } }, planner: { model: 'haiku', variant: 'low' } };
  assert.equal((await config.save({ document, revision: null })).saved, true);
  assert.deepEqual(JSON.parse(await readFile(join(repo, 'phantom.models.json'), 'utf8')), document);

  const broken = await setup(t, { file: '{ no es json' });
  const snapshot = await broken.config.read();
  assert.equal(snapshot.state, 'unreadable');
  assert.match(snapshot.problem, /no es JSON válido/);
  const odd = await setup(t, { file: { version: 1, models: {}, otra: 1 } });
  assert.match((await odd.config.read()).problem, /corrígelo a mano/);
});

test('sin catálogo de OpenCode se ofrecen solo los de Claude Code y se dice cómo traerlo', async t => {
  const { config, dir } = await setup(t, { file: repoFile });
  await rm(join(dir, 'models.json'));
  const { catalog } = await config.read();
  assert.ok(catalog.models.every(entry => entry.provider === 'claude'));
  assert.match(catalog.problem, /opencode models/);
});
