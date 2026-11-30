import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, symlink, lstat, link, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { contract, lintContract, LINT_LIMITS } from '../src/contract.mjs';
import { hash } from '../src/workspace.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const files = count => Array.from({ length: count }, (_, i) => `file-${i}.mjs`);

test('lint rechaza un directorio existente como archivo de scope', async t => {
  const { root, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  const result = await lintContract({ ...spec, scope: ['src'] });
  assert.deepEqual(result.errors, ['scope src: se requiere un archivo exacto, no un directorio']);
});

test('lint rechaza scope directorio de hijo con diagnóstico de propietario', async t => {
  const { root, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  const result = await lintContract({ ...spec, lane: 'coordinated', scope: ['src'], coordination: { children: [
    { key: 'fix', goal: 'corregir', scope: ['src'], checks: spec.checks },
  ] } });
  assert.ok(result.errors.includes('fix: scope src: se requiere un archivo exacto, no un directorio'));
});

test('un contrato limpio no produce errores ni avisos; admite archivo nuevo con padre existente', async t => {
  const { root, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  const input = { ...spec, scope: ['src/new.mjs'], checks: [{ name: 'tests', argv: ['node', '--test', 'test.mjs'], timeoutMs: 60000 }] };
  assert.deepEqual(await lintContract(input, contract(input)), { errors: [], warnings: [] });
  assert.deepEqual(await lintContract(spec), { errors: [], warnings: [] });
});

test('lint admite padres faltantes sin crearlos y detecta rutas absolutas externas salvo el ejecutable', async t => {
  const { root, spec } = await fixture(t);
  const input = { ...spec, scope: ['rc/App.jsx'], checks: [{ name: 'proof', argv: [process.execPath, '/tmp/x/accept.mjs'] }] };
  const result = await lintContract(input);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /proof.*fuera del workspace.*\/tmp\/x\/accept.mjs/);
  await assert.rejects(lstat(path.join(root, 'rc')), { code: 'ENOENT' });
  const inside = { ...spec, checks: [{ name: 'proof', argv: [process.execPath, path.join(root, 'check.mjs')] }] };
  assert.deepEqual(await lintContract(inside), { errors: [], warnings: [] });
  const sibling = { ...spec, checks: [{ name: 'proof', argv: ['node', `${root}-other/accept.mjs`] }] };
  assert.equal((await lintContract(sibling)).errors.length, 1);
});

test('lint admite uno o varios padres ausentes sin crear archivos ni directorios', async t => {
  const { root, spec } = await fixture(t);
  const before = await readdir(root);
  for (const file of ['nuevo/file.mjs', 'nuevo/mas/profundo/file.mjs']) {
    assert.deepEqual(await lintContract({ ...spec, scope: [file] }), { errors: [], warnings: [] });
    await assert.rejects(lstat(path.join(root, file)), { code: 'ENOENT' });
  }
  await assert.rejects(lstat(path.join(root, 'nuevo')), { code: 'ENOENT' });
  assert.deepEqual(await readdir(root), before);
});

test('lint rechaza un archivo como padre aunque falten varios componentes', async t => {
  const { spec } = await fixture(t);
  for (const file of ['sum.mjs/new.mjs', 'sum.mjs/mas/new.mjs']) {
    const { errors } = await lintContract({ ...spec, scope: [file] });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /El directorio padre no es un directorio/);
  }
});

test('lint rechaza hardlinks y symlinks colgantes antes de padres ausentes', async t => {
  const { root, spec } = await fixture(t);
  await link(path.join(root, 'sum.mjs'), path.join(root, 'hard.mjs'));
  await symlink('inexistente', path.join(root, 'dangling'));
  for (const file of ['sum.mjs', 'hard.mjs', 'dangling', 'dangling/mas/new.mjs']) {
    const { errors } = await lintContract({ ...spec, scope: [file] });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /hardlinks|enlaces simbólicos/);
  }
});

test('contract conserva el rechazo de traversal en rutas anidadas exactas', async t => {
  const { spec } = await fixture(t);
  for (const file of ['../new.mjs', 'nuevo/../new.mjs', 'nuevo/./new.mjs', 'nuevo//new.mjs']) {
    assert.throws(() => contract({ ...spec, scope: [file] }), /ruta exacta/);
  }
});

test('lint rechaza directorios y symlinks en scope, conservando archivos nuevos', async t => {
  const { root, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  await symlink('src', path.join(root, 'linked'));
  await symlink('sum.mjs', path.join(root, 'linked.mjs'));
  for (const file of ['src', 'linked', 'linked/new.mjs', 'linked.mjs']) {
    const result = await lintContract({ ...spec, scope: [file] });
    assert.equal(result.errors.length, 1, file);
    assert.match(result.errors[0], /archivo exacto|enlaces simbólicos/);
    assert.doesNotMatch(result.errors[0], /EISDIR/);
  }
  assert.deepEqual((await lintContract({ ...spec, scope: ['src/new.mjs'] })).errors, []);
});

test('lint avisa de card sin hijos', async t => {
  const { spec } = await fixture(t);
  const result = await lintContract({ ...spec, lane: 'coordinated' });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, ['card sin plan de hijos: un solo agente ejecutará todo el alcance']);
});

test('lint distingue budget explícito y umbrales de alcance y reparaciones', async t => {
  const { spec } = await fixture(t);
  const { budget, ...raw } = spec;
  const large = { ...raw, scope: files(11) };
  assert.deepEqual((await lintContract(large, contract(large))).warnings, [
    'scope de más de 10 archivos sin budget explícito', 'maxRepairs 0 con más de 5 archivos en scope',
  ]);
  assert.deepEqual((await lintContract({ ...large, budget: { maxRepairs: 1 } })).warnings, []);
  assert.deepEqual((await lintContract({ ...large, budget: {} })).warnings, ['maxRepairs 0 con más de 5 archivos en scope']);
  assert.deepEqual((await lintContract({ ...raw, scope: files(10), budget: { maxRepairs: 1 } })).warnings, []);
  assert.deepEqual((await lintContract({ ...raw, scope: files(5) })).warnings, []);
  assert.deepEqual((await lintContract({ ...raw, scope: files(6) })).warnings, ['maxRepairs 0 con más de 5 archivos en scope']);
});

test('lint avisa de tests sin timeout explícito aunque el normalizado tenga default', async t => {
  const { spec } = await fixture(t);
  for (const argv of [['node', '--test', 'test.mjs'], [process.execPath, '--test', 'test.mjs'], ['npm', 'test'], ['npm', 'run', 'test'], ['npm', 'run', 'test:unit']]) {
    const input = { ...spec, checks: [{ name: 'tests', argv }] };
    assert.deepEqual((await lintContract(input, contract(input))).warnings, ['check tests: tests sin timeoutMs explícito (default 30 s)']);
    assert.deepEqual((await lintContract({ ...input, checks: [{ ...input.checks[0], timeoutMs: 30000 }] })).warnings, []);
  }
  assert.deepEqual((await lintContract({ ...spec, checks: [{ name: 'build', argv: ['npm', 'run', 'build'] }] })).warnings, []);
});

test('lint aplica errores y avisos a hijos con prefijo de key', async t => {
  const { root, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  const scope = ['src', ...files(10)];
  const input = { ...spec, lane: 'coordinated', scope, budget: { maxRepairs: 0 }, coordination: { children: [
    { key: 'frontend', goal: 'implementar', scope, checks: [{ name: 'tests', argv: ['node', '--test', '/tmp/x/accept.mjs'] }] },
  ] } };
  const result = await lintContract(input);
  const errors = result.errors.filter(message => message.startsWith('frontend: '));
  const warnings = result.warnings.filter(message => message.startsWith('frontend: '));
  assert.equal(errors.length, 2);
  assert.ok(errors.some(message => /scope src:.*archivo exacto.*directorio/.test(message)));
  assert.ok(errors.some(message => /tests.*fuera del workspace/.test(message)));
  assert.equal(warnings.length, 3);
  assert.ok(warnings.some(message => message.includes('timeoutMs')));
  assert.ok(warnings.some(message => message.includes('sin budget explícito')));
  assert.ok(warnings.some(message => message.includes('maxRepairs 0')));
});

test('create con errores de admisión no registra ninguna tarea', async t => {
  const { home, root, store, spec } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  for (const input of [{ ...spec, scope: ['src'] }, { ...spec, checks: [{ name: 'external', argv: ['node', '/tmp/x/accept.mjs'] }] }]) {
    const file = path.join(home, 'contract.json');
    await writeFile(file, JSON.stringify(input));
    const result = spawnSync(process.execPath, [cli, 'create', file, '--data', path.join(home, 'state')], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Admisión de contrato/);
    assert.deepEqual(store.list(), []);
  }
});

test('create y card imprimen y conservan los avisos en el documento de tarea', async t => {
  const { home, root, store, spec } = await fixture(t);
  const file = path.join(home, 'contract.json');
  await writeFile(file, JSON.stringify({ ...spec, lane: 'coordinated' }));
  const commands = [ ['create', file], ['card', 'objetivo', '--workspace', root, '--scope', 'sum.mjs'] ];
  for (const command of commands) {
    const result = spawnSync(process.execPath, [cli, ...command, '--data', path.join(home, 'state')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /aviso: card sin plan de hijos/);
    const task = JSON.parse(result.stdout);
    assert.deepEqual(task.admissionWarnings, ['card sin plan de hijos: un solo agente ejecutará todo el alcance']);
    assert.deepEqual(store.task(task.id).admissionWarnings, task.admissionWarnings);
  }
});

test('do y card rechazan scope erróneo antes de registrar o ejecutar', async t => {
  const { home, root, store } = await fixture(t);
  await mkdir(path.join(root, 'src'));
  for (const command of ['do', 'card']) {
    const result = spawnSync(process.execPath, [cli, command, 'objetivo', '--workspace', root, '--scope', 'src',
      '--check', '["node","check.mjs"]', '--model', 'test/model', '--data', path.join(home, 'state')], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /archivo exacto.*directorio/);
    assert.deepEqual(store.list(), []);
  }
});

const withContext = (f, context) => { const spec = structuredClone(f.spec); spec.coordination.context = context; return spec; };

test('coordination.context rechaza campos, rutas, hashes, duplicados, selecciones y límites inválidos', async t => {
  const f = await coordinationFixture(t), sha = 'a'.repeat(64), valid = { summary: 'Contexto breve', sources: [{ path: 'api.mjs', sha256: sha, children: ['api'] }] };
  assert.deepEqual(contract(withContext(f, valid)).coordination.context, valid);
  const source = extra => ({ sources: [{ path: 'api.mjs', sha256: sha, ...extra }] });
  for (const bad of [
    { ...valid, extra: 1 }, { summary: 5 }, { summary: '   ' }, { summary: 'x'.repeat(8001) }, { summary: 'é'.repeat(4001) }, {}, { sources: [] }, null, [],
    source({ content: 'x' }), source({ sha256: 'ABC' }), source({ sha256: 'A'.repeat(64) }), { sources: [{ path: 'api.mjs' }] }, source({ children: ['ghost'] }), source({ children: [] }), source({ children: 'api' }),
    ...['src/*.mjs', '../x', '/etc/passwd', '.git/config', '.phantom/x', 'a\\b', 'a//b', './api.mjs', 'a/?.txt'].map(file => source({ path: file })),
    { sources: [{ path: 'api.mjs', sha256: sha }, { path: 'api.mjs', sha256: sha }] },
    { sources: Array.from({ length: 17 }, (_, i) => ({ path: `f${i}.txt`, sha256: sha })) },
  ]) assert.throws(() => contract(withContext(f, bad)), undefined, JSON.stringify(bad)?.slice(0, 80));
  assert.equal(contract(withContext(f, { summary: 'é'.repeat(4000) })).coordination.context.summary.length, 4000);
  assert.equal(contract(withContext(f, { sources: Array.from({ length: 16 }, (_, i) => ({ path: `f${i}.txt`, sha256: sha })) })).coordination.context.sources.length, 16);
});

test('contratos antiguos sin context no cambian y la normalización del contexto es idempotente', async t => {
  const f = await coordinationFixture(t), old = contract(f.spec);
  assert.equal(Object.hasOwn(old.coordination, 'context'), false); assert.deepEqual(contract(old), old);
  const input = withContext(f, { summary: '  Hallazgos previos  ', sources: [{ path: 'api.mjs', sha256: 'b'.repeat(64), children: ['api', 'api'] }, { path: 'client.mjs', sha256: 'c'.repeat(64) }] });
  const normalized = contract(input);
  assert.deepEqual(normalized.coordination.context, { summary: 'Hallazgos previos', sources: [{ path: 'api.mjs', sha256: 'b'.repeat(64), children: ['api'] }, { path: 'client.mjs', sha256: 'c'.repeat(64) }] });
  assert.deepEqual(contract(normalized), normalized);
  assert.deepEqual(contract(structuredClone(normalized)).coordination.context, normalized.coordination.context);
});

test('la admisión verifica hash, symlinks, existencia y presupuesto de cuerpos sin truncar', async t => {
  const f = await coordinationFixture(t), digest = async file => hash(await readFile(path.join(f.root, file)));
  const lint = async sources => (await lintContract(withContext(f, { sources }))).errors.filter(e => e.startsWith('coordination.context'));
  assert.deepEqual(await lint([{ path: 'api.mjs', sha256: await digest('api.mjs') }, { path: 'client.mjs', sha256: await digest('client.mjs'), children: ['client'] }]), []);
  assert.match((await lint([{ path: 'api.mjs', sha256: 'd'.repeat(64) }]))[0], /context_source_stale.*api\.mjs/);
  assert.match((await lint([{ path: 'missing.mjs', sha256: 'd'.repeat(64) }]))[0], /context_source_missing/);
  await symlink('api.mjs', path.join(f.root, 'alias.mjs'));
  assert.match((await lint([{ path: 'alias.mjs', sha256: await digest('api.mjs') }]))[0], /context_source_symlink/);
  await writeFile(path.join(f.root, '.env'), 'TOKEN=secreto\n');
  assert.match((await lint([{ path: '.env', sha256: await digest('.env') }]))[0], /context_source_excluded/);
  await writeFile(path.join(f.root, 'big.txt'), 'x'.repeat(8193));
  assert.match((await lint([{ path: 'big.txt', sha256: await digest('big.txt') }]))[0], /context_budget_exceeded.*no se trunca/);
  const sources = [];
  for (let i = 0; i < 5; i++) { await writeFile(path.join(f.root, `part-${i}.txt`), String(i).repeat(7000)); sources.push({ path: `part-${i}.txt`, sha256: await digest(`part-${i}.txt`) }); }
  assert.deepEqual((await lint(sources.slice(0, 4))), []);
  assert.match((await lint(sources)).at(-1), /context_budget_exceeded.*35000.*32768/);
});

const card = (spec, children, parent) => ({ ...spec, lane: 'coordinated', scope: children.map((_, i) => `f${i}.mjs`), ...(parent ? { budget: parent } : { budget: undefined }),
  coordination: { children: children.map((budget, i) => ({ key: `c${i}`, goal: 'x', scope: [`f${i}.mjs`], checks: spec.checks, ...(budget ? { budget } : {}) })) } });

test('direct, inspect e hijos admiten hasta 1000 turnos y 5000 herramientas; más se rechaza', async t => {
  const { spec } = await fixture(t);
  assert.deepEqual(contract({ ...spec, budget: { maxTurns: 1000, maxTools: 5000 } }).budget, { timeoutMs: 180000, maxTurns: 1000, maxTools: 5000, maxRepairs: 0 });
  assert.equal(contract({ ...spec, budget: {} }).budget.maxTurns, 8);
  assert.equal(contract({ ...spec, budget: {} }).budget.maxTools, 40);
  assert.equal(contract({ ...spec, scope: [], checks: [], lane: 'inspect', budget: { maxTurns: 101, maxTools: 501 } }).budget.maxTurns, 101);
  assert.throws(() => contract({ ...spec, budget: { maxTurns: 1001 } }), /maxTurns debe estar entre 1 y 1000/);
  assert.throws(() => contract({ ...spec, budget: { maxTools: 5001 } }), /maxTools debe estar entre 1 y 5000/);
  assert.throws(() => contract({ ...spec, budget: { maxTurns: 1.5 } }), /maxTurns/);
  const child = contract(card(spec, [{ maxTurns: 1000, maxTools: 5000 }, null]));
  assert.equal(child.coordination.children[0].budget.maxTurns, 1000);
  assert.throws(() => contract(card(spec, [{ maxTurns: 1001 }, null])), /maxTurns debe estar entre 1 y 1000/);
  assert.throws(() => contract(card(spec, [{ maxTools: 5001 }, null])), /maxTools debe estar entre 1 y 5000/);
});

test('el padre sin límites explícitos deriva la suma de sus hijos y la normalización es idempotente', async t => {
  const { spec } = await fixture(t);
  const input = card(spec, [{ maxTurns: 300, maxTools: 900 }, { maxTurns: 120, maxTools: 4000 }, null]);
  const normalized = contract(input);
  assert.equal(normalized.budget.maxTurns, 300 + 120 + 8);
  assert.equal(normalized.budget.maxTools, 900 + 4000 + 40);
  assert.deepEqual(contract(normalized), normalized);
  assert.deepEqual(contract({ ...normalized, lane: 'coordinated', coordination: { maxConcurrency: 2, children: normalized.coordination.children } }), normalized);
  const max = contract(card(spec, Array.from({ length: 8 }, () => ({ maxTurns: 1000, maxTools: 5000 }))));
  assert.equal(max.budget.maxTurns, 8000); assert.equal(max.budget.maxTools, 40000);
  assert.deepEqual((await lintContract(input, normalized)).warnings.filter(w => /tope agregado/.test(w)), []);
});

test('un límite explícito del padre inferior a la suma se respeta, no se infla y se advierte; el techo del padre es 8000/40000', async t => {
  const { spec } = await fixture(t);
  const input = card(spec, [{ maxTurns: 30, maxTools: 100 }, { maxTurns: 30, maxTools: 100 }], { maxTurns: 40, maxTools: 150 });
  const normalized = contract(input);
  assert.equal(normalized.budget.maxTurns, 40); assert.equal(normalized.budget.maxTools, 150);
  const { warnings, errors } = await lintContract(input, normalized);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.filter(w => /tope agregado/.test(w)), [
    'maxTurns: tope agregado compartido de 40 turnos inferior a la capacidad local total de los hijos (60); los hijos compartirán ese límite del padre',
    'maxTools: tope agregado compartido de 150 herramientas inferior a la capacidad local total de los hijos (200); los hijos compartirán ese límite del padre',
  ]);
  assert.equal(contract(card(spec, [null, null], { maxTurns: 8000, maxTools: 40000 })).budget.maxTools, 40000);
  assert.throws(() => contract(card(spec, [null, null], { maxTurns: 8001 })), /maxTurns debe estar entre 1 y 8000/);
  assert.throws(() => contract(card(spec, [null, null], { maxTools: 40001 })), /maxTools debe estar entre 1 y 40000/);
});

// Avisos de coste: base limpia de estos avisos (hijo con check propio, modelo del contrato).
const own = { name: 'own', argv: ['node', '--test', 'other.mjs'], timeoutMs: 60000 };
const costCard = (spec, { child = {}, ...top } = {}) => ({ ...spec, lane: 'coordinated', model: 'p/m', ...top, coordination: { children: [
  { key: 'a', goal: 'x', scope: ['sum.mjs'], checks: [own], ...child }] } });
const codes = async input => (await lintContract(input)).warnings.filter(w => /^(heavy_check_per_child|long_goal|model_undeclared|budget_oversized):/.test(w));

test('LINT_LIMITS exporta los umbrales', () => {
  assert.deepEqual(LINT_LIMITS, { goalChars: 1500, maxTokens: 1000000 });
});

test('heavy_check_per_child: argv idéntico al del conjunto avisa', async t => {
  const { spec } = await fixture(t);
  const [warning] = await codes(costCard(spec, { child: { checks: spec.checks } }));
  assert.match(warning, /^heavy_check_per_child:.*hijo a.*Suma correcta.*ya lo cubre una vez/);
});

test('heavy_check_per_child: argv distinto no avisa', async t => {
  const { spec } = await fixture(t);
  assert.deepEqual(await codes(costCard(spec)), []);
});

test('long_goal: judge con goal largo avisa; sin judge o en el límite no', async t => {
  const { spec } = await fixture(t);
  const judge = { requirements: ['ok'] };
  const long = 'x'.repeat(LINT_LIMITS.goalChars + 1);
  assert.match((await codes({ ...spec, goal: long, judge }))[0], /^long_goal:.*judge\.requirements/);
  assert.deepEqual(await codes({ ...spec, goal: long }), []);
  assert.deepEqual(await codes({ ...spec, goal: 'x'.repeat(LINT_LIMITS.goalChars), judge }), []);
});

test('long_goal: un hijo con goal largo avisa y nombra al hijo; uno corto no', async t => {
  const { spec } = await fixture(t);
  const [warning] = await codes(costCard(spec, { child: { goal: 'x'.repeat(LINT_LIMITS.goalChars + 1) } }));
  assert.match(warning, /^long_goal:.*hijo a/);
  assert.deepEqual(await codes(costCard(spec, { child: { goal: 'x'.repeat(LINT_LIMITS.goalChars) } })), []);
});

test('model_undeclared: hijo sin model y contrato sin model avisa; con alguno no', async t => {
  const { spec } = await fixture(t);
  const [warning] = await codes(costCard(spec, { model: undefined }));
  assert.match(warning, /^model_undeclared:.*hijo a/);
  assert.deepEqual(await codes(costCard(spec)), []);
  assert.deepEqual(await codes(costCard(spec, { model: undefined, child: { model: 'p/m' } })), []);
});

test('budget_oversized: maxTokens sobre el umbral en direct avisa; en el umbral no', async t => {
  const { spec } = await fixture(t);
  const over = LINT_LIMITS.maxTokens + 1;
  assert.match((await codes({ ...spec, budget: { ...spec.budget, maxTokens: over } }))[0], /^budget_oversized:/);
  assert.deepEqual(await codes({ ...spec, budget: { ...spec.budget, maxTokens: LINT_LIMITS.maxTokens } }), []);
});

test('budget_oversized: un hijo con maxTokens sobre el umbral avisa y nombra al hijo', async t => {
  const { spec } = await fixture(t);
  const [warning] = await codes(costCard(spec, { child: { budget: { maxTokens: LINT_LIMITS.maxTokens + 1 } } }));
  assert.match(warning, /^budget_oversized:.*hijo a/);
  assert.deepEqual(await codes(costCard(spec, { child: { budget: { maxTokens: LINT_LIMITS.maxTokens } } })), []);
});

test('un contrato con los cuatro avisos de coste sigue sin errores', async t => {
  const { spec } = await fixture(t);
  const input = costCard(spec, { model: undefined, goal: 'x'.repeat(LINT_LIMITS.goalChars + 1), judge: { requirements: ['ok'] },
    child: { checks: spec.checks, budget: { maxTokens: LINT_LIMITS.maxTokens + 1 } } });
  const result = await lintContract(input);
  assert.deepEqual(result.errors, []);
  for (const code of ['heavy_check_per_child', 'long_goal', 'model_undeclared', 'budget_oversized']) {
    assert.ok(result.warnings.some(w => w.startsWith(`${code}:`)), code);
  }
  assert.doesNotThrow(() => contract(input));
});
