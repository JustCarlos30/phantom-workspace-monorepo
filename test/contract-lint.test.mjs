import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, symlink, lstat, link, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { contract, lintContract } from '../src/contract.mjs';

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

test('lint admite padre inexistente y rechaza rutas absolutas externas salvo el ejecutable', async t => {
  const { root, spec } = await fixture(t);
  const input = { ...spec, scope: ['rc/App.jsx'], checks: [{ name: 'proof', argv: [process.execPath, '/tmp/x/accept.mjs'] }] };
  const result = await lintContract(input);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /proof.*fuera del workspace.*\/tmp\/x\/accept.mjs/);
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
    assert.match(errors[0], /componente padre no es un directorio/);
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
