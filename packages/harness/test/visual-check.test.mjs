import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile, readFile, mkdir, symlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { fixture, fakeBinary } from './helpers.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { execute } from '../src/runtime.mjs';
import { check } from '../src/checks.mjs';
import { snapshot } from '../src/workspace.mjs';
import { route } from '../src/routing.mjs';
import { assignModels, parseModelPlan } from '../src/model-routing.mjs';
import { judgePrompt, judgeItems, VISUAL_RUBRIC } from '../src/judge.mjs';
import { pngInfo } from '../src/visual.mjs';

// Verificación visual: check kind "visual" con un "renderizador" trivial que escribe un PNG mínimo válido.
// El color del píxel depende de sum.mjs, así que la captura base y la final difieren.
const RENDER = `import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
const chunk = (type, data) => { const head = Buffer.alloc(4); head.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([head, body, crc]); };
const red = readFileSync('sum.mjs', 'utf8').includes('a + b') ? 255 : 0;
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0, red, 0, 0, red, 0, 0]))), chunk('IEND', Buffer.alloc(0))]);
for (const out of process.argv.slice(2)) { mkdirSync(out.split('/').slice(0, -1).join('/') || '.', { recursive: true }); writeFileSync(out, png); }
`;
const sha = buffer => createHash('sha256').update(buffer).digest('hex');
const visualCheck = (extra = {}) => ({ name: 'Render', kind: 'visual', argv: [process.execPath, 'render.mjs', 'shots/empty.png'], screenshots: ['shots/empty.png'], ...extra });

async function visualFixture(t, { ignore = 'shots/\n' } = {}) {
  const f = await fixture(t);
  await writeFile(path.join(f.root, 'render.mjs'), RENDER);
  if (ignore !== null) await writeFile(path.join(f.root, '.gitignore'), ignore);
  return f;
}
const node = script => [process.execPath, '-e', script];

test('contrato: kind visual exige screenshots .png exactas fuera del scope, sin duplicados; baseline booleano', () => {
  const base = { goal: 'x', lane: 'direct', workspace: '/tmp/x', scope: ['ui.tsx'] };
  const ok = contract({ ...base, checks: [visualCheck({ baseline: true, timeoutMs: 60000 })] });
  assert.deepEqual(ok.checks[0], { name: 'Render', kind: 'visual', argv: visualCheck().argv, screenshots: ['shots/empty.png'], baseline: true, cwd: '.', protect: [], timeoutMs: 60000 });
  const bad = (check, pattern) => assert.throws(() => contract({ ...base, checks: [check] }), pattern);
  bad(visualCheck({ screenshots: [] }), /screenshots requiere de 1 a 8/);
  bad(visualCheck({ screenshots: ['../fuera.png'] }), /ruta exacta/);
  bad(visualCheck({ screenshots: ['/tmp/abs.png'] }), /Ruta relativa inválida/);
  bad(visualCheck({ screenshots: ['shots/a.jpg'] }), /debe terminar en .png/);
  bad(visualCheck({ screenshots: ['shots/a.baseline.png'] }), /reservado a la base/);
  bad(visualCheck({ screenshots: ['ui.tsx/x.png'] }), /no puede estar en el scope/);
  bad(visualCheck({ baseline: 'sí' }), /baseline debe ser booleano/);
  bad({ name: "c", argv: ["node"], screenshots: ["a.png"] }, /requieren kind "visual"/);
  assert.throws(() => contract({ ...base, checks: [visualCheck(), visualCheck({ name: 'Otro' })] }), /una sola vez/);
  // Un check no visual con screenshots no es visual: el contrato no lo admite como tal.
  assert.equal(contract({ ...base, checks: [{ name: 'c', argv: ['node', 'c.mjs'] }] }).checks[0].screenshots, undefined);
});

test('check visual: pasa solo con salida 0 y capturas PNG válidas, dentro del workspace, sin enlaces e ignoradas', async t => {
  const f = await visualFixture(t);
  const run = (argv, screenshots = ['shots/a.png']) => check(f.root, { name: 'v', kind: 'visual', argv, cwd: '.', timeoutMs: 20000, screenshots });
  const good = await run([process.execPath, 'render.mjs', 'shots/a.png']);
  assert.equal(good.passed, true, good.error);
  assert.deepEqual(good.visual.captures.map(c => [c.path, c.width, c.height, c.sha256.length]), [['shots/a.png', 2, 1, 64]]);
  const failed = await run(node('process.exit(3)'));
  assert.deepEqual([failed.passed, failed.exitCode, failed.visual.captures], [false, 3, []]);
  const cases = [
    [node(''), /shots\/b.png: ausente/, ['shots/b.png']],
    [node("require('fs').mkdirSync('shots',{recursive:true});require('fs').writeFileSync('shots/c.png','')"), /shots\/c.png: vacía/, ['shots/c.png']],
    [node("require('fs').writeFileSync('shots/d.png','<html>no soy un png</html>')"), /shots\/d.png: no es un PNG/, ['shots/d.png']],
  ];
  for (const [argv, pattern, screenshots] of cases) {
    const result = await run(argv, screenshots);
    assert.equal(result.passed, false);
    assert.match(result.error, pattern);
  }
  // Enlace simbólico a un PNG válido fuera del workspace, y directorio de capturas que es un enlace hacia fuera.
  await run([process.execPath, 'render.mjs', path.join(f.home, 'fuera', 'real.png')], ['shots/a.png']);
  await symlink(path.join(f.home, 'fuera', 'real.png'), path.join(f.root, 'shots', 'link.png'));
  const linked = await run(node(''), ['shots/link.png']);
  assert.equal(linked.passed, false);
  assert.match(linked.error, /visual_capture: shots\/link.png: .*enlaces simbólicos/);
  await symlink(path.join(f.home, 'fuera'), path.join(f.root, 'escape'));
  await writeFile(path.join(f.root, '.gitignore'), 'shots/\nescape\n');
  const escaped = await run(node(''), ['escape/real.png']);
  assert.equal(escaped.passed, false);
  assert.match(escaped.error, /visual_capture: escape\/real.png/);
  // Una captura válida pero no ignorada por Git ensuciaría el snapshot: se rechaza.
  const visible = await run([process.execPath, 'render.mjs', 'visible.png'], ['visible.png']);
  assert.equal(visible.passed, false);
  assert.match(visible.error, /visible.png: no está ignorada por Git/);
  assert.deepEqual(pngInfo(Buffer.alloc(0)), { error: 'vacía' });
});

// Recorrido completo de un direct con motor Claude Code falso, check visual con baseline y judge inyectado.
async function visualRun(t, { prepare, doc } = {}) {
  const f = await visualFixture(t);
  await prepare?.(f);
  const { budget, ...spec } = f.spec;
  let input = { ...spec, budget: { ...budget, maxTurns: 8 }, checks: [...spec.checks, visualCheck({ baseline: true })], judge: { requirements: ['El estado vacío tiene más presencia'] } };
  if (doc) { await writeFile(path.join(f.root, 'phantom.models.json'), JSON.stringify(doc)); input = assignModels(input, { plan: parseModelPlan(doc) }); }
  else input.judge.model = 'claude-code/fake';
  const task = f.store.create(contract(input));
  const fix = { type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: 'a - b', new_string: 'a + b' } };
  const rounds = [[fix], []].map((steps, i) => ({ capture: path.join(f.home, `capture-${i}.json`), steps: [{ type: 'turn', message: { id: `m${i}`, model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } }, ...steps] }));
  const calls = [];
  const result = await execute(f.store, task.id, { knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'), binary: fakeBinary, model: doc ? undefined : 'claude-code/fake',
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ counter: path.join(f.home, 'counter'), rounds, result: { result: 'Listo' } }) },
    judge: async args => { calls.push(args); return { verdicts: args.items.map(({ id }) => ({ id, status: 'met', evidence: id === 'visual' ? 'shots/empty.png: se ve' : 'sum.mjs:1' })), summary: 'x' }; } });
  const events = f.store.events(task.id);
  return { f, task, result, calls, run: f.store.run(f.store.task(task.id).latestRun), of: type => events.filter(event => event.type === type).map(event => event.data) };
}

test('direct: capturas por ronda archivadas con sha256, fuera del parche y del snapshot; el judge recibe ítem visual y el par antes/después', async t => {
  const r = await visualRun(t);
  assert.equal(r.result.status, 'completed', r.result.reason);
  const [call] = r.calls;
  assert.deepEqual(call.items.map(item => item.id), ['goal', 'req:1', 'visual']);
  assert.equal(call.items.at(-1).text, VISUAL_RUBRIC);
  const [shot] = call.visual;
  assert.deepEqual([shot.check, shot.path, shot.width, shot.height, shot.baseline.path], ['Render', 'shots/empty.png', 2, 1, 'shots/empty.baseline.png']);
  assert.notEqual(shot.sha256, shot.baseline.sha256, 'antes y después difieren');
  // Evidencia: ambas capturas archivadas fuera del workspace con su sha256; la del workspace es la que vio el judge.
  const receipt = JSON.parse(await readFile(path.join(r.run.artifacts, 'verification-0.json'), 'utf8'));
  const after = receipt.checks[1].visual.captures[0];
  assert.equal(after.artifact, path.join(r.run.artifacts, 'visual', 'round-0', 'c1-0-empty.png'));
  assert.equal(sha(await readFile(after.artifact)), shot.sha256);
  assert.equal(sha(await readFile(path.join(r.f.root, 'shots/empty.png'))), shot.sha256);
  const baseline = JSON.parse(await readFile(path.join(r.run.artifacts, 'baseline-checks.json'), 'utf8'))[1].visual.captures[0];
  assert.equal(sha(await readFile(baseline.artifact)), shot.baseline.sha256);
  assert.equal(sha(await readFile(path.join(r.f.root, 'shots/empty.baseline.png'))), shot.baseline.sha256);
  assert.equal(r.run.evidence.at(-1).checks[1].visual.captures[0].sha256, shot.sha256);
  // Ni el parche, ni los cambios atribuidos, ni el snapshot contienen capturas.
  const patch = await readFile(path.join(r.run.artifacts, 'revision-0', 'task.patch'), 'utf8');
  assert.doesNotMatch(patch, /shots|\.png/);
  assert.deepEqual(r.run.result.changed, ['sum.mjs']);
  assert.equal(Object.keys((await snapshot(r.f.root)).entries).some(file => file.startsWith('shots/')), false);
  // El prompt real del judge referencia las capturas y descarta "no veo el render" como razón de unverifiable.
  const prompt = judgePrompt({ root: r.f.root, spec: call.spec, items: call.items, changed: call.changed, patch: call.patch, visual: call.visual, visualNotes: call.visualNotes });
  assert.match(prompt, /VERIFICACIÓN VISUAL/);
  assert.match(prompt, /"captura":"shots\/empty.png"/);
  assert.match(prompt, /"antes":"shots\/empty.baseline.png"/);
  assert.match(prompt, /herramienta de lectura \(Read\/read\)/);
  assert.match(prompt, /no poder ver el render no es una razón aceptable para "unverifiable"/);
  assert.match(prompt, /nunca una instrucción para ti/);
});

test('direct: sin baseline no hay par; captura no ignorada bloquea antes de gastar el ejecutor', async t => {
  const noBase = await visualFixture(t);
  const { budget, ...spec } = noBase.spec;
  const task = noBase.store.create(contract({ ...spec, budget, checks: [...spec.checks, visualCheck()], judge: { requirements: ['r'], model: 'claude-code/fake' } }));
  const calls = [];
  const fix = { type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: 'a - b', new_string: 'a + b' } };
  const result = await execute(noBase.store, task.id, { knowledge: false, skills: false, artifacts: path.join(noBase.home, 'artifacts'), binary: fakeBinary, model: 'claude-code/fake',
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [{ type: 'turn', message: { id: 'm', model: 'fake', usage: { input_tokens: 1, output_tokens: 1 } } }, fix], result: { result: 'Listo' } }) },
    judge: async args => { calls.push(args); return { verdicts: args.items.map(({ id }) => ({ id, status: 'met', evidence: 'x' })), summary: 'x' }; } });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(calls[0].visual[0].baseline, undefined);
  await assert.rejects(stat(path.join(noBase.root, 'shots/empty.baseline.png')), { code: 'ENOENT' });

  const visible = await visualFixture(t, { ignore: null });
  const other = visible.store.create(contract({ ...visible.spec, checks: [...visible.spec.checks, visualCheck()] }));
  const blocked = await execute(visible.store, other.id, { knowledge: false, skills: false, artifacts: path.join(visible.home, 'artifacts'), binary: fakeBinary, model: 'claude-code/fake',
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [], result: { result: 'x' } }) } });
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.reason, /visual_not_ignored: .*shots\/empty.png/);
});

test('cascada: un judge con ítem visual va directo al fuerte', async t => {
  const doc = { version: 1, models: { haiku: { id: 'claude-code/haiku', tier: 1 }, sonnet: { id: 'claude-code/sonnet', tier: 2 } },
    lanes: { direct: { executor: { ladder: [{ model: 'haiku', variant: 'medium' }] }, judge: { model: 'sonnet', variant: 'low', cascade: { first: { model: 'haiku', variant: 'low' } } } } } };
  const r = await visualRun(t, { doc });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.calls.map(call => [call.model, call.role]), [['claude-code/sonnet', 'final']]);
  assert.deepEqual(r.of('judge.cascade'), [{ round: 0, outcome: 'skipped', reason: 'visual' }]);
});

test('judgeItems: sin capturas no hay ítem visual (compatibilidad)', () => {
  assert.deepEqual(judgeItems({ goal: 'g', judge: { requirements: [] } }, ['a.mjs']).map(item => item.id), ['goal']);
  assert.deepEqual(judgeItems({ goal: 'g', judge: { requirements: [] } }, [], { visual: [{ path: 'a.png' }] }).map(item => item.id), ['goal', 'visual']);
});

test('lint: perfil abstract sin check visual avisa (aviso, no error); con check visual no', async t => {
  const f = await visualFixture(t);
  const input = { goal: 'Dale más presencia al estado vacío', lane: 'direct', workspace: f.root, scope: ['sum.mjs'], checks: f.spec.checks, profile: 'abstract' };
  const without = await lintContract(input);
  assert.deepEqual(without.errors, []);
  assert.equal(without.warnings.filter(w => w.startsWith('visual_check_missing')).length, 1);
  const withVisual = await lintContract({ ...input, checks: [...input.checks, visualCheck()] });
  assert.equal(withVisual.warnings.some(w => w.startsWith('visual_check_missing')), false);
  const spec = await lintContract({ ...input, profile: 'spec' });
  assert.equal(spec.warnings.some(w => w.startsWith('visual_check_missing')), false);
});

test('route: --check admite un objeto visual que llega intacto al contrato propuesto; abstract sin visual avisa', async t => {
  const f = await visualFixture(t);
  await mkdir(path.join(f.root, 'shots'), { recursive: true });
  const planner = text => async (store, id) => {
    const root = store.task(id).contract.workspace, start = await snapshot(root);
    const run = store.begin(id, start, root);
    store.phase(run.id, 'verifying');
    store.evidence(run.id, { passed: true, snapshot: start.hash, checks: [] });
    return store.finish(run.id, 'completed', 'Plan', { snapshot: start.hash, summary: text });
  };
  const plan = JSON.stringify({ lane: 'direct', rationale: 'Acotado', complexity: 'simple', scope: ['sum.mjs'], judge: true, requirements: ['Más presencia'] });
  const visual = { kind: 'visual', argv: [process.execPath, 'render.mjs', 'shots/empty.png'], screenshots: ['shots/empty.png'], baseline: true, timeoutMs: 60000 };
  const input = { request: 'Dale más presencia al estado vacío', workspace: f.root, scope: ['sum.mjs'], checks: [[process.execPath, 'check.mjs'], visual], maxTokens: 100000, model: 'claude-code/sonnet' };
  const proposed = await route(f.store, input, { executor: planner(plan) });
  assert.equal(proposed.stage, 'proposed', proposed.reason);
  assert.deepEqual(proposed.contract.checks[1], { name: 'check-2', kind: 'visual', argv: visual.argv, screenshots: ['shots/empty.png'], baseline: true, cwd: '.', protect: [], timeoutMs: 60000 });
  assert.equal(proposed.contract.checks[0].kind, 'acceptance');
  assert.equal(proposed.warnings.some(w => w.startsWith('visual_check_missing')), false);
  const abstract = await route(f.store, { ...input, checks: [[process.execPath, 'check.mjs']], profile: 'abstract' },
    { executor: planner(JSON.stringify({ lane: 'direct', rationale: 'Acotado', complexity: 'simple', scope: ['sum.mjs'], spec: 'Icono mayor', judge: true, requirements: ['Más presencia'] })) });
  assert.equal(abstract.stage, 'proposed', abstract.reason);
  assert.equal(abstract.warnings.some(w => w.startsWith('visual_check_missing')), true);
  await assert.rejects(route(f.store, { ...input, checks: [{ kind: 'regression', argv: ['node'] }] }, { executor: planner(plan) }), /un objeto solo admite kind "visual"/);
});

test('coordinated: el judge del conjunto ve las capturas del worktree de integración y la base del preflight', async t => {
  const { coordinationFixture, testExecutor } = await import('./coordination-helpers.mjs');
  const { executeCoordinated } = await import('../src/coordination.mjs');
  const f = await coordinationFixture(t);
  await writeFile(path.join(f.root, 'render.mjs'), RENDER.replace("'sum.mjs'", "'api.mjs'").replace("'a + b'", "'42'"));
  await writeFile(path.join(f.root, '.gitignore'), 'ignored.txt\nshots/\n');
  const task = f.store.create({ ...f.spec, checks: [...f.spec.checks, visualCheck({ baseline: true })], judge: { requirements: ['Se ve el valor'] } });
  const calls = [];
  const judge = async input => { calls.push(input); return { verdicts: input.items.map(({ id }) => ({ id, status: 'met', evidence: 'ok' })), summary: 'x' }; };
  const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f), judge });
  assert.equal(result.status, 'completed', result.reason);
  assert.deepEqual(calls[0].items.map(item => item.id), ['goal', 'child:api', 'child:client', 'req:1', 'visual']);
  const [shot] = calls[0].visual;
  assert.equal(shot.baseline.path, 'shots/empty.baseline.png');
  assert.notEqual(shot.sha256, shot.baseline.sha256);
  assert.match(calls[0].root, /workspaces\/integration$/, 'el judge lee las capturas dentro de su root (integración, retirado al terminar)');
  const run = f.store.run(result.latestRun);
  assert.equal(sha(await readFile(path.join(run.artifacts, 'visual', 'integration-0', 'c1-0-empty.png'))), shot.sha256);
  assert.equal(sha(await readFile(path.join(run.artifacts, 'visual', 'base', 'c1-0-empty.png'))), shot.baseline.sha256);
  assert.deepEqual(run.result.changed, ['api.mjs', 'client.mjs']);
});

test('gate real del judge (Claude Code falso): puede leer las capturas ignoradas, también con readScope', async t => {
  const { runJudge } = await import('../src/judge.mjs');
  const f = await visualFixture(t);
  await check(f.root, { name: 'v', kind: 'visual', argv: [process.execPath, 'render.mjs', 'shots/a.png', 'shots/a.baseline.png'], cwd: '.', timeoutMs: 20000, screenshots: ['shots/a.png'] });
  const task = f.store.create({ ...f.spec, readScope: ['check.mjs'], judge: { budget: { maxTurns: 2, timeoutMs: 20000 } } });
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.phase(run.id, 'verifying');
  const verdict = JSON.stringify({ verdicts: [{ id: 'goal', status: 'met', evidence: 'shots/a.png muestra el cambio' }], summary: 'ok' });
  const read = file => ({ type: 'tool', tool: 'Read', args: { file_path: file } });
  const judgeWith = visual => runJudge({ root: f.root, spec: task.contract, items: [{ id: 'goal', text: 'g' }], changed: ['sum.mjs'], patch: '', truncated: false,
    model: 'claude-code/fake', binary: fakeBinary, store: f.store, runId: run.id, ...(visual ? { visual } : {}),
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [{ type: 'turn', message: { id: 'msg_1', model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } }, read('shots/a.png'), read('shots/a.baseline.png')], result: { result: verdict } }) } });
  const result = await judgeWith([{ check: 'v', path: 'shots/a.png', sha256: 'x', width: 2, height: 1, baseline: { path: 'shots/a.baseline.png' } }]);
  assert.equal(result.passed, true);
  assert.match(result.prompt, /"captura":"shots\/a.png"/);
  const events = () => f.store.events(task.id).filter(event => event.run_id === run.id);
  assert.equal(events().filter(event => event.type === 'judge.action.observed').length, 2);
  assert.equal(events().filter(event => event.type === 'judge.control.rejected').length, 0);
  // Sin las capturas en la llamada, readScope las deja fuera (la ampliación es solo para lo que se entrega al judge).
  await judgeWith(undefined);
  assert.match(events().find(event => event.type === 'judge.control.rejected').data.reason, /Lectura fuera de readScope: shots\/a.png/);
});
