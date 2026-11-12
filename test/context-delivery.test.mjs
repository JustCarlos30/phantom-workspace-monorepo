import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, symlink, utimes, stat } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { initialContext } from '../src/context-delivery.mjs';
import { skillManifest, skillHash, readSkillPackage } from '../src/skill-format.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { projectIdentity, hash } from '../src/workspace.mjs';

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
