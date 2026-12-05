import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, symlink, utimes, stat } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { initialContext } from '../src/context-delivery.mjs';
import { skillManifest, skillHash, readSkillPackage } from '../src/skill-format.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { projectIdentity, hash, snapshot } from '../src/workspace.mjs';
import { prepareContext, deliveryFor, withoutBodies } from '../src/delegation-context.mjs';

const pointer = (object, value) => value.slice(2).split('/').reduce((v, key) => v[key], object);

test('el paquete inicial conserva cada instrucción exacta una vez y mantiene referencias/ámbitos distintos', async t => {
  const f = await fixture(t), body = '# Norma\nPreserva código:\n  x += 1;\n';
  await mkdir(path.join(f.root, 'docs')); await writeFile(path.join(f.root, 'docs/policy.md'), body);
  const input = { sources: [{ path: 'AGENTS.md', kind: 'explicit_instructions', hash: hash(body), text: body }], skills: { required: [
    { ref: { scope: 'global', id: 'a' }, body, bodySource: 'docs/policy.md', requiresTools: ['read'], resources: [] },
    { ref: { scope: 'project:example', id: 'b' }, body, requiresTools: ['edit'], resources: [] },
  ] } };
  const { profile, metrics } = await initialContext(f.root, input);
  assert.equal(profile.sources[0].text, body);
  for (const [index, skill] of profile.skills.required.entries()) {
    assert.equal(skill.body, undefined); assert.equal(pointer(profile, skill.bodyRef), body);
    assert.deepEqual(skill.ref, input.skills.required[index].ref); assert.deepEqual(skill.requiresTools, input.skills.required[index].requiresTools);
  }
  assert.equal(metrics.duplicateBodies, 2); assert.equal(metrics.duplicateBodyBytes, 2 * Buffer.byteLength(body));
  assert.equal(profile.contextFiles[0].path, 'docs/policy.md'); assert.equal(profile.contextFiles[0].hash, hash(body));
  assert.equal(pointer(profile, profile.contextFiles[0].contentRef), body);
  assert.equal(input.skills.required[0].body, body, 'La evidencia seleccionada no se mutila');
});

test('solo hashes actuales vinculan archivos; recursos lazy y fuentes cambiadas nunca figuran como entregados', async t => {
  const f = await fixture(t), body = 'Regla A\n', name = path.join(f.root, 'guide.md'); await writeFile(name, body);
  const input = { sources: [], skills: { required: [{ ref: { id: 'guide' }, body, bodySource: 'guide.md', resources: [{ name: 'more.md', sha256: hash('Otro cuerpo'), source: 'more.md' }] }] } };
  const first = await initialContext(f.root, input); assert.equal(first.metrics.verifiedFiles, 1);
  assert.equal(first.profile.contextFiles.some(f => f.path === 'more.md'), false);
  const before = await stat(name); await writeFile(name, 'Regla B\n'); await utimes(name, before.atime, before.mtime);
  const changed = await initialContext(f.root, input);
  assert.equal(changed.profile.contextFiles[0].status, 'different_from_package'); assert.equal(changed.profile.contextFiles[0].contentRef, undefined);
  assert.equal(changed.profile.skills.required[0].body, body);
  assert.equal(await readFile(name, 'utf8'), 'Regla B\n', 'El archivo sigue disponible para una lectura explícita');
  const off = await initialContext(f.root, input, { reuse: false }); assert.equal(off.profile.contextFiles, undefined); assert.equal(off.profile.skills.required[0].body, body);
});

test('bindings no atraviesan symlinks ni salen del repo', async t => {
  const f = await fixture(t), secret = path.join(f.home, 'outside.md'); await writeFile(secret, 'outside');
  await symlink(secret, path.join(f.root, 'link.md'));
  const { profile } = await initialContext(f.root, { skills: { required: [{ body: 'outside', bodySource: 'link.md' }] } });
  assert.equal(profile.contextFiles[0].status, 'unavailable'); assert.equal(profile.contextFiles[0].contentRef, undefined);
  const base = { id: 'a', version: '1.0.0', description: 'Test', actions: ['test.run'], body: 'Body' };
  assert.throws(() => skillManifest({ ...base, bodySource: '../outside.md' }));
  assert.throws(() => skillManifest({ ...base, resources: [{ name: 'x', content: 'x', source: '.git/config' }] }));
});

test('el contexto compartido se deduplica contra sources y skills conservando rutas, hashes y referencias resolubles', async t => {
  const f = await fixture(t), body = 'Regla común\n  indentada\n'; await writeFile(path.join(f.root, 'shared.md'), body);
  const input = { sources: [{ path: 'AGENTS.md', kind: 'explicit_instructions', hash: hash(body), text: body }],
    delegation: { key: 'api', context: { sources: [
      { path: 'shared.md', sha256: hash(body), bytes: Buffer.byteLength(body), status: 'delivered', text: body },
      { path: 'stale.md', sha256: hash('base'), bytes: 4, status: 'changed', delivered: false, currentSha256: hash('actual') },
    ] } },
    skills: { required: [{ ref: { id: 'a' }, body, requiresTools: ['read'], resources: [] }] } };
  const { profile, metrics } = await initialContext(f.root, input);
  const [shared, stale] = profile.delegation.context.sources;
  assert.equal(shared.text, undefined); assert.equal(shared.textRef, '#/sources/0/text'); assert.equal(pointer(profile, shared.textRef), body);
  assert.equal(shared.path, 'shared.md'); assert.equal(shared.sha256, hash(body)); assert.equal(shared.status, 'delivered');
  assert.equal(profile.skills.required[0].bodyRef, '#/sources/0/text'); assert.deepEqual(profile.skills.required[0].ref, { id: 'a' });
  assert.equal(metrics.duplicateBodies, 2); assert.equal(metrics.sharedSources, 1);
  assert.deepEqual(profile.contextFiles, [{ path: 'shared.md', hash: hash(body), contentRef: '#/sources/0/text', origin: 'delegation.context' }]);
  assert.equal(stale.text, undefined); assert.equal(stale.textRef, undefined); assert.equal(profile.contextFiles.some(file => file.path === 'stale.md'), false);
  assert.equal(input.delegation.context.sources[0].text, body, 'La evidencia original no se muta');
});

test('un cuerpo compartido solo se vincula al archivo del worktree si coincide; sin reuse conserva el texto y no crea alias', async t => {
  const f = await fixture(t), body = 'Hallazgo exacto\n', file = path.join(f.root, 'finding.md'); await writeFile(file, body);
  const input = { delegation: { key: 'api', context: { sources: [{ path: 'finding.md', sha256: hash(body), bytes: 16, status: 'delivered', text: body }] } } };
  const first = await initialContext(f.root, input);
  assert.equal(first.profile.delegation.context.sources[0].text, body); assert.equal(first.profile.contextFiles[0].contentRef, '#/delegation/context/sources/0/text');
  await writeFile(file, 'Otro hallazgo\n');
  const altered = await initialContext(f.root, input);
  assert.deepEqual(altered.profile.contextFiles, [{ path: 'finding.md', status: 'different_from_package', origin: 'delegation.context' }]);
  assert.equal(altered.profile.delegation.context.sources[0].text, body); assert.equal(altered.metrics.staleFiles, 1);
  await symlink(path.join(f.home, 'outside.md'), path.join(f.root, 'link.md'));
  const linked = await initialContext(f.root, { delegation: { context: { sources: [{ path: 'link.md', sha256: hash(body), status: 'delivered', text: body }] } } });
  assert.equal(linked.profile.contextFiles[0].status, 'unavailable'); assert.equal(linked.profile.contextFiles[0].contentRef, undefined);
  const off = await initialContext(f.root, input, { reuse: false }); assert.equal(off.profile.contextFiles, undefined); assert.equal(off.profile.delegation.context.sources[0].text, body);
});

test('el paquete se prepara desde el snapshot base y rechaza fuentes ignoradas, symlinks, hashes viejos y exceso sin truncar', async t => {
  const f = await fixture(t); await writeFile(path.join(f.root, '.gitignore'), 'ignored.txt\n'); await writeFile(path.join(f.root, 'ignored.txt'), 'ignorada\n');
  await symlink('sum.mjs', path.join(f.root, 'alias.mjs'));
  const base = await snapshot(f.root), sum = hash(await readFile(path.join(f.root, 'sum.mjs')));
  const plan = sources => ({ context: { summary: 'Resumen del planificador', sources } });
  const prepared = await prepareContext(f.root, plan([{ path: 'sum.mjs', sha256: sum }]), base);
  assert.equal(prepared.bodies[0].text, 'export const sum = (a, b) => a - b;\n');
  assert.equal(prepared.manifest.base, base.hash); assert.equal(prepared.manifest.metrics.sources, 1); assert.equal(prepared.manifest.metrics.bodyBytes, prepared.bodies[0].bytes);
  assert.equal(JSON.stringify(prepared.manifest).includes('a - b'), false, 'El manifiesto no contiene cuerpos');
  assert.match(prepared.manifest.notice, /no ahorro de razonamiento/);
  for (const [sources, pattern] of [
    [[{ path: 'ignored.txt', sha256: hash('ignorada\n') }], /context_source_missing.*ignorada/], [[{ path: 'alias.mjs', sha256: sum }], /context_source_symlink/],
    [[{ path: 'sum.mjs', sha256: 'f'.repeat(64) }], /context_source_stale/], [[{ path: 'nada.mjs', sha256: sum }], /context_source_missing/],
  ]) await assert.rejects(prepareContext(f.root, plan(sources), base), pattern);
  const parts = [];
  for (let i = 0; i < 5; i++) { const text = String(i).repeat(7000); await writeFile(path.join(f.root, `p${i}.txt`), text); parts.push({ path: `p${i}.txt`, sha256: hash(text) }); }
  await writeFile(path.join(f.root, 'big.txt'), 'x'.repeat(8193));
  const grown = await snapshot(f.root);
  await assert.rejects(prepareContext(f.root, plan(parts), grown), /context_budget_exceeded.*32768/);
  await assert.rejects(prepareContext(f.root, plan([{ path: 'big.txt', sha256: hash('x'.repeat(8193)) }]), grown), /context_budget_exceeded.*8192/);
  assert.equal((await prepareContext(f.root, plan(parts.slice(0, 4)), grown)).manifest.metrics.bodyBytes, 28000);
});

test('cada hijo recibe solo su selección y una fuente alterada por un antecesor se marca changed sin cuerpo base', async t => {
  const f = await fixture(t), base = await snapshot(f.root);
  const sources = [{ path: 'sum.mjs', sha256: base.entries['sum.mjs'].hash, children: ['api'] }, { path: 'check.mjs', sha256: base.entries['check.mjs'].hash }];
  const prepared = await prepareContext(f.root, { context: { summary: 'Plan', sources } }, base);
  const api = deliveryFor(prepared, 'api', base), client = deliveryFor(prepared, 'client', base);
  assert.deepEqual(api.sources.map(s => [s.path, s.status]), [['sum.mjs', 'delivered'], ['check.mjs', 'delivered']]);
  assert.deepEqual(client.sources.map(s => s.path), ['check.mjs']); assert.equal(JSON.stringify(client).includes('a - b'), false, 'El hermano no ve fuentes que no seleccionó');
  assert.equal(client.summary, 'Plan'); assert.equal(client.manifest, prepared.manifest.hash); assert.deepEqual(client.snapshot, { base: base.hash, input: base.hash });
  const changedEntries = { ...base.entries, 'sum.mjs': { hash: hash('export const sum = (a, b) => a + b;\n'), mode: 0o644 } };
  const input = { ...base, entries: changedEntries, hash: hash(JSON.stringify(changedEntries)) };
  const later = deliveryFor(prepared, 'api', input);
  assert.deepEqual(later.sources[0], { path: 'sum.mjs', sha256: base.entries['sum.mjs'].hash, bytes: prepared.bodies[0].bytes, status: 'changed', delivered: false, currentSha256: changedEntries['sum.mjs'].hash, reason: later.sources[0].reason });
  assert.equal(later.sources[0].text, undefined); assert.equal(later.sources[1].status, 'delivered'); assert.equal(later.metrics.changed, 1);
  assert.equal(later.metrics.deliveredBytes, prepared.bodies[1].bytes); assert.equal(later.snapshot.input, input.hash);
  const removed = deliveryFor(prepared, 'api', { ...input, entries: { 'check.mjs': base.entries['check.mjs'] } });
  assert.equal(removed.sources[0].currentSha256, null);
  assert.equal(withoutBodies(api).sources.some(s => 'text' in s), false); assert.match(api.notice, /no norma ni prueba de corrección/);
  const { profile } = await initialContext(f.root, { delegation: { key: 'api', context: later } });
  assert.equal(profile.contextFiles.some(file => file.path === 'sum.mjs'), false, 'Sin alias para cuerpos obsoletos');
});

test('paquetes previos conservan hash; source es opcional, versionado e importable con bodyFile', async t => {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite'));
  try {
    const legacy = { id: 'old', version: '1.0.0', description: 'Antiguo', actions: ['test.run'], body: 'Texto íntegro.', requiresTools: [], resources: [] };
    const document = JSON.stringify(legacy), digest = skillHash(document);
    registry.db.prepare('INSERT INTO skill_versions VALUES(?,?,?,?,?,?,?)').run('global', legacy.id, legacy.version, digest, 'published', document, new Date().toISOString());
    const republished = await registry.publish(null, legacy); assert.equal(republished.created, false); assert.equal(republished.ref.sha256, digest);
    await assert.rejects(registry.publish(null, { ...legacy, bodySource: 'old.md' }), /skill_immutable/);
    const packageDir = path.join(f.home, 'package'); await mkdir(packageDir);
    await writeFile(path.join(packageDir, 'body.md'), 'Texto íntegro.');
    await writeFile(path.join(packageDir, 'skill.json'), JSON.stringify({ ...legacy, version: '2.0.0', body: undefined, bodyFile: 'body.md', bodySource: 'docs/body.md' }));
    const imported = await readSkillPackage(path.join(packageDir, 'skill.json')); assert.equal(imported.bodySource, 'docs/body.md');
    const published = await registry.publish(f.root, imported), session = new SkillSession(registry, (await projectIdentity(f.root)).id);
    session.prepare({ required: [published.ref] });
    assert.equal(session.load({ ref: published.ref, reload: true }).body, imported.body, 'La recarga devuelve el cuerpo completo');
  } finally { registry.close(); }
});
