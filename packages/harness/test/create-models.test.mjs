import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, chmod } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { cliFile } from '../src/package-info.mjs';
import { fixture } from './helpers.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';
import { LIGHT_JUDGE_BUDGET } from '../src/model-routing.mjs';

// `phantom create` resuelve phantom.models.json como do/card. Un `claude` falso que falla al instante: nada llama a un proveedor.
const doc = {
  version: 1,
  models: { haiku: { id: 'claude-code/haiku', tier: 1 }, sonnet: { id: 'claude-code/sonnet', tier: 2 } },
  lanes: {
    direct: { executor: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }] }, judge: { model: 'sonnet', variant: 'low', auto: true } },
    coordinated: { children: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }] }, judge: { model: 'sonnet', variant: 'high', retryChildren: true } },
  },
  escalation: { maxSteps: 1, on: ['checks_exhausted', 'judge_rejected'], roundsPerStep: 1, carry: 'patch' },
};
const ESCALATION = { ladder: [{ model: 'claude-code/haiku', variant: 'medium', tier: 1 }, { model: 'claude-code/sonnet', variant: 'medium', tier: 2 }], maxSteps: 1, roundsPerStep: 1, on: ['checks_exhausted', 'judge_rejected'], carry: 'patch' };

async function cli(home) {
  const bin = path.join(home, 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'claude'), '#!/bin/sh\n[ "$1" = "--version" ] && { echo \'9.9.9 (Fake Claude)\'; exit 0; }\nexit 1\n');
  await chmod(path.join(bin, 'claude'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PHANTOM_SWEEP: '0' };
  return (...args) => {
    try { return { ok: true, stdout: execFileSync(process.execPath, [cliFile, ...args, '--data', path.join(home, 'state')], { encoding: 'utf8', stdio: 'pipe', env }) }; }
    catch (error) { return { ok: false, stdout: error.stdout, stderr: error.stderr }; }
  };
}
const create = async (run, home, spec, ...flags) => {
  const file = path.join(home, `contract-${Math.random().toString(36).slice(2)}.json`);
  await writeFile(file, JSON.stringify(spec));
  const result = run('create', file, ...flags);
  assert.ok(result.ok, result.stderr);
  return JSON.parse(result.stdout).contract;
};

test('create direct: sin archivo no cambia; con archivo escribe model, variant, escalation y judge ligero; lo declarado se respeta', async t => {
  const f = await fixture(t), run = await cli(f.home);
  const plain = await create(run, f.home, f.spec);
  assert.deepEqual([plain.model, plain.escalation, plain.judge], [undefined, undefined, undefined], 'sin phantom.models.json, como hoy');
  await writeFile(path.join(f.root, 'phantom.models.json'), JSON.stringify(doc));
  const routed = await create(run, f.home, f.spec);
  assert.deepEqual([routed.model, routed.variant, routed.escalation], ['claude-code/haiku', 'medium', ESCALATION]);
  assert.deepEqual(routed.judge, { requirements: [], budget: { ...LIGHT_JUDGE_BUDGET }, model: 'claude-code/sonnet', variant: 'low' });
  const pinned = await create(run, f.home, { ...f.spec, model: 'claude-code/sonnet' });
  assert.deepEqual([pinned.model, pinned.escalation, pinned.judge], ['claude-code/sonnet', undefined, undefined], 'model declarado: el contrato queda tal cual');
  const judged = await create(run, f.home, { ...f.spec, judge: { requirements: ['Suma'] } });
  assert.deepEqual([judged.judge.requirements, judged.judge.model, judged.judge.variant], [['Suma'], 'claude-code/sonnet', 'low']);
  // Con judgeRequired en la política no se añade el ligero (la admisión decide como hoy).
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['sum.mjs'] }));
  await writeFile(path.join(f.home, 'c.json'), JSON.stringify(f.spec));
  const required = run('create', path.join(f.home, 'c.json'));
  assert.equal(required.ok, false);
  assert.match(required.stderr, /judge obligatorio por política/);
});

test('create --models: usa el archivo indicado', async t => {
  const f = await fixture(t), run = await cli(f.home);
  const file = path.join(f.home, 'models.json');
  await writeFile(file, JSON.stringify(doc));
  const routed = await create(run, f.home, f.spec, '--models', file);
  assert.deepEqual([routed.model, routed.escalation?.ladder.length], ['claude-code/haiku', 2]);
});

test('create card: cada hijo sin model recibe escalera; el que la declara se respeta; judge y retryChildren del carril', async t => {
  const f = await coordinationFixture(t), run = await cli(f.home);
  await writeFile(path.join(f.root, 'phantom.models.json'), JSON.stringify(doc));
  const children = f.spec.coordination.children.map(child => child.key === 'client' ? { ...child, model: 'claude-code/sonnet', variant: 'low' } : child);
  const card = await create(run, f.home, { ...f.spec, judge: { requirements: ['Juntos'] }, coordination: { ...f.spec.coordination, children } });
  const [api, client] = card.coordination.children;
  assert.deepEqual([api.model, api.variant, api.escalation], ['claude-code/haiku', 'medium', ESCALATION]);
  assert.deepEqual([client.model, client.variant, client.escalation], ['claude-code/sonnet', 'low', undefined]);
  assert.deepEqual([card.judge.model, card.judge.variant], ['claude-code/sonnet', 'high']);
  assert.deepEqual(card.coordination.retryChildren, { maxRounds: 1 });
});

test('run ID: un contrato registrado sin escalera no se reescribe; se avisa de la escalera del archivo', async t => {
  const f = await fixture(t), run = await cli(f.home);
  const registered = await create(run, f.home, f.spec);
  assert.equal(registered.escalation, undefined);
  await writeFile(path.join(f.root, 'phantom.models.json'), JSON.stringify(doc));
  const id = JSON.parse(run('list', '--json').stdout).at(-1).id;
  const result = run('run', id, '--json');
  assert.match(result.stderr ?? '', /el contrato no lleva escalation/);
  const after = JSON.parse(run('list', '--json').stdout).at(-1);
  assert.equal(after.contract.escalation, undefined);
  assert.equal(after.contract.model, undefined);
});
