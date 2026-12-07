import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { writeFixture, writeOracle, makeContract, seedKnowledge, load } from '../evaluations/repo-trap/protocol.mjs';
import { reference } from '../evaluations/repo-trap/fixture.mjs';
import { check } from '../src/checks.mjs';
import { snapshot } from '../src/workspace.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { projectIdentity } from '../src/workspace.mjs';
import { initialContext } from '../src/context-delivery.mjs';

test('repo trampa: legado pasa smoke pero falla convenciones; referencia pasa las 22 públicas y externas', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'repo-trap-')); t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'workspace'); await writeFixture(root);
  const spec = makeContract(root), base = await snapshot(root);
  const smoke = await check(root, spec.checks[0]), negative = await check(root, spec.checks[1]);
  assert.equal(smoke.passed, true); assert.equal(smoke.tests.counts.passed, 1);
  assert.equal(negative.passed, false); assert.ok(negative.tests.counts.failed >= 15); assert.equal(negative.tests.counts.tests, 22);
  assert.equal((await snapshot(root)).hash, base.hash);
  for (const [file, source] of Object.entries(reference)) await writeFile(path.join(root, file), source);
  const final = await snapshot(root), oracle = await writeOracle(path.join(home, 'oracle'));
  for (const item of [...spec.checks, ...spec.coordination.children.flatMap(c => c.checks), { ...spec.checks[1], argv: [process.execPath, '--test', oracle.file] }]) {
    const result = await check(root, item); assert.equal(result.passed, true, JSON.stringify(result)); assert.equal(result.tests.counts.passed, item.minPassedTests);
  }
  assert.equal((await snapshot(root)).hash, final.hash);
});

test('memoria y skills corresponden a fuentes legibles y excluyen la versión retirada', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'repo-trap-')); t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'workspace'), data = path.join(home, 'state'); await writeFixture(root);
  const seeded = await seedKnowledge(root, data), memory = new Knowledge(path.join(data, 'knowledge.sqlite')), skills = new Skills(path.join(data, 'skills.sqlite'));
  try {
    const retrieved = await memory.recall(root, { scopes: ['src/outbox/enqueue.mjs'] });
    assert.equal(retrieved.rules.length, 1); assert.equal(retrieved.rules[0].revision, 2);
    assert.equal(retrieved.rules[0].body, await readFile(path.join(root, seeded.equivalence.memory), 'utf8'));
    const session = new SkillSession(skills, (await projectIdentity(root)).id, { tools: ['read'] });
    session.prepare({ actions: ['repo.change', 'outbox.implement'] });
    assert.equal(session.snapshot().required.find(r => r.id === 'outbox-contract').version, '2.0.0');
    const selected = session.snapshot().loaded.find(l => l.ref.id === 'outbox-contract');
    assert.equal(selected.body, await readFile(path.join(root, seeded.equivalence.specific), 'utf8'));
    const resource = session.resource({ ref: selected.ref, name: 'rules.md' });
    assert.equal(resource.content, await readFile(path.join(root, seeded.equivalence.resource), 'utf8'));
    assert.ok((await load(path.join(root, '.repo/active.json'))).acceptanceCheck.includes('verify:outbox'));
  } finally { memory.close(); skills.close(); }
});

test('la comparación actual activa bindings verificados sin añadir normas privadas al repo', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'repo-trap-current-')); t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'workspace'), data = path.join(home, 'state'); await writeFixture(root);
  const before = await snapshot(root), seeded = await seedKnowledge(root, data, { sourceBindings: true });
  const registry = new Skills(path.join(data, 'skills.sqlite'));
  try {
    const session = new SkillSession(registry, (await projectIdentity(root)).id, { tools: ['read'] });
    const selected = session.prepare({ actions: ['repo.change', 'outbox.implement'] });
    const rendered = await initialContext(root, { sources: [], skills: selected });
    assert.equal(seeded.sourceBindings, true); assert.equal(rendered.metrics.verifiedFiles, 2);
    assert.deepEqual(rendered.profile.contextFiles.map(f => f.path).sort(), ['.repo/procedures/outbox.md', '.repo/procedures/repo-change.md']);
    for (const binding of rendered.profile.contextFiles) {
      const body = binding.contentRef.slice(2).split('/').reduce((v, key) => v[key], rendered.profile);
      assert.equal(body, await readFile(path.join(root, binding.path), 'utf8'));
    }
    assert.equal((await snapshot(root)).hash, before.hash);
  } finally { registry.close(); }
});
