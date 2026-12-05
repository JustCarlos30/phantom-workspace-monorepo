import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, stat, utimes, rename, unlink, symlink, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { chunks, indexLimits } from '../src/source-index.mjs';
import { hash } from '../src/workspace.mjs';

async function withKnowledge(t, fn) {
  const f = await fixture(t), file = path.join(f.home, 'state/knowledge.sqlite'), k = new Knowledge(file);
  try { return await fn({ ...f, file, k }); } finally { k.close(); }
}
const rule = (body = 'Los errores se propagan al consumidor.') => ({ key: 'errors', kind: 'rule', title: 'Errores explícitos', body, scope: '.' });

test('memoria sobrevive reapertura; corrección versionada conserva historia y rechaza escrituras perdidas', async t => withKnowledge(t, async ({ root, k, file }) => {
  const a = await k.add(root, rule());
  const other = new Knowledge(file);
  try {
    assert.equal((await other.get(root, a.id)).body, a.body);
    const b = await k.edit(root, a.id, 1, rule('Propagar errores sin devolver listas vacías.'), 'decisión corregida');
    assert.equal(b.revision, 2);
    await assert.rejects(other.edit(root, a.id, 1, rule('Versión atrasada')), /memory_conflict/);
    const history = await other.history(root, a.id);
    assert.deepEqual(history.map(r => r.revision), [1, 2]);
    assert.equal(history[0].record.body, a.body); assert.equal(history[1].record.body, b.body);
    await assert.rejects(k.add(root, rule('Duplicado')), /UNIQUE/);
    assert.equal((await k.list(root)).length, 1);
  } finally { other.close(); }
}));

test('hechos obsoletos y expirados quedan fuera del contexto; una norma conserva autoridad declarada', async t => withKnowledge(t, async ({ root, k }) => {
  await k.add(root, { ...rule(), evidence: ['sum.mjs'] });
  const fact = await k.add(root, { key: 'implementation', kind: 'fact', title: 'Implementación sum', body: 'sum resta sus argumentos.', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  await k.add(root, { key: 'old', kind: 'hypothesis', title: 'Hipótesis vencida', body: 'Una hipótesis antigua sobre sum', expiresAt: '2000-01-01T00:00:00Z' });
  const before = await stat(path.join(root, 'sum.mjs'));
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  await utimes(path.join(root, 'sum.mjs'), before.atime, before.mtime);
  const packet = await k.recall(root, { query: 'sum', scopes: ['sum.mjs'] });
  assert.equal(packet.rules.length, 1); assert.equal(packet.rules[0].validity.changedEvidence.length, 1);
  assert.equal(packet.observations.length, 0); assert.equal(packet.omittedCount, 2);
  assert.equal((await k.get(root, fact.id)).validity.status, 'stale');
  assert.doesNotMatch(JSON.stringify(packet), /sum resta/);
}));

test('retirar elimina recuperación, conserva auditoría y no permite resurrección implícita', async t => withKnowledge(t, async ({ root, k }) => {
  const a = await k.add(root, rule());
  await k.retire(root, a.id, 1, 'norma retirada');
  const packet = await k.recall(root, { query: 'errores' });
  assert.equal(packet.rules.length, 0); assert.equal(packet.observations.length, 0);
  assert.equal((await k.history(root, a.id)).at(-1).record.state, 'retired');
  await assert.rejects(k.edit(root, a.id, 2, rule()), /retirada/);
}));

test('dos proyectos llamados api están aislados; un alias de la misma raíz conserva identidad', async t => withKnowledge(t, async ({ home, k }) => {
  const a = path.join(home, 'a/api'), b = path.join(home, 'b/api');
  for (const root of [a, b]) { await mkdir(root, { recursive: true }); execFileSync('git', ['init', '--quiet', root]); }
  const one = await k.add(a, rule('Regla de A')), two = await k.add(b, rule('Regla de B'));
  assert.notEqual(one.workspaceId, two.workspaceId);
  assert.equal((await k.recall(a)).rules[0].body, 'Regla de A');
  await assert.rejects(k.get(b, one.id), /desconocida/);
  const alias = path.join(home, 'alias'); await symlink(a, alias);
  assert.equal((await k.get(alias, one.id)).workspaceId, one.workspaceId);
}));

test('worktrees comparten decisiones explícitas del proyecto, pero no hechos ni citas del otro workspace', async t => withKnowledge(t, async ({ root, home, k }) => {
  const other = path.join(home, 'review');
  execFileSync('git', ['worktree', 'add', '--orphan', '-b', 'review', other], { cwd: root, stdio: 'pipe' });
  await writeFile(path.join(other, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  const shared = await k.add(root, { ...rule('Acuerdo del repositorio'), space: 'project' });
  await k.add(root, { key: 'implementation', kind: 'fact', title: 'sum en la rama original', body: 'sum resta aquí', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  const packet = await k.recall(other, { query: 'sum', scopes: ['sum.mjs'] });
  assert.equal(packet.rules[0].id, shared.id); assert.equal(packet.observations.length, 0);
  assert.equal((await k.workspace(root)).projectId, (await k.workspace(other)).projectId);
  await assert.rejects(k.add(other, { ...rule('No sobrescribir'), space: 'project' }), /UNIQUE/);
  await k.index(root); const citation = (await k.search(root, 'sum', { refresh: false })).hits.find(h => h.path === 'sum.mjs').citation;
  assert.equal((await k.source(other, citation)).status, 'not_found');
  const stamp = await k.policyStamp(root, ['sum.mjs']);
  await k.edit(other, shared.id, 1, { ...rule('Corrección compartida'), space: 'project' });
  assert.equal((await k.get(root, shared.id)).revision, 2);
  await assert.rejects(k.assertPolicy(root, ['sum.mjs'], stamp), /policy_changed/);
}));

test('reutilizar una ruta de worktree para otro repositorio no hereda sus recuerdos', async t => withKnowledge(t, async ({ root, home, k }) => {
  const target = path.join(home, 'reused');
  execFileSync('git', ['worktree', 'add', '--orphan', '-b', 'first', target], { cwd: root, stdio: 'pipe' });
  await k.add(target, rule('Solo para el primer repositorio'));
  await rm(target, { recursive: true });
  const second = path.join(home, 'second'); await mkdir(second); execFileSync('git', ['init', '--quiet', second]);
  execFileSync('git', ['worktree', 'add', '--orphan', '-b', 'second', target], { cwd: second, stdio: 'pipe' });
  await assert.rejects(k.recall(target), /workspace_reassigned/);
}));

test('normas contradictorias con la misma clave no se sobrescriben por prioridad implícita', async t => withKnowledge(t, async ({ root, k }) => {
  await k.add(root, { ...rule('Global'), space: 'project' });
  await k.add(root, { ...rule('Local contradictoria'), space: 'workspace' });
  await assert.rejects(k.get(root, 'errors'), /ambiguous/);
  await assert.rejects(k.recall(root, { scopes: ['sum.mjs'] }), /memory_conflict/);
}));

test('la migración preserva recuerdos e historia v1 sin convertirlos en acuerdos compartidos', async t => withKnowledge(t, async ({ root, home }) => {
  const file = path.join(home, 'legacy.sqlite'), db = new DatabaseSync(file), workspaceId = hash(root);
  const record = { ...rule('Histórico'), id: 'mem_legacy', workspaceId, revision: 1, state: 'active', evidence: [], expiresAt: null };
  db.exec(`CREATE TABLE knowledge_workspaces(id TEXT PRIMARY KEY,root TEXT UNIQUE,generation INTEGER,index_state TEXT);
    CREATE TABLE memories(rowid INTEGER PRIMARY KEY,id TEXT UNIQUE,workspace_id TEXT,key TEXT,revision INTEGER,kind TEXT,scope TEXT,title TEXT,body TEXT,active INTEGER,document TEXT,UNIQUE(workspace_id,key));
    CREATE TABLE memory_revisions(memory_id TEXT REFERENCES memories(id),revision INTEGER,document TEXT,reason TEXT,at TEXT,PRIMARY KEY(memory_id,revision));
    PRAGMA user_version=1;`);
  db.prepare('INSERT INTO knowledge_workspaces VALUES(?,?,0,?)').run(workspaceId, root, '{"status":"not_indexed"}');
  db.prepare('INSERT INTO memories VALUES(1,?,?,?,?,?,?,?,?,?,?)').run(record.id, workspaceId, record.key, 1, record.kind, record.scope, record.title, record.body, 1, JSON.stringify(record));
  db.prepare('INSERT INTO memory_revisions VALUES(?,1,?,?,?)').run(record.id, JSON.stringify(record), 'created', '2026-11-01'); db.close();
  const migrated = new Knowledge(file);
  try {
    assert.equal(migrated.db.prepare('PRAGMA user_version').get().user_version, 2);
    assert.equal(migrated.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    assert.equal((await migrated.get(root, record.id)).space, 'workspace');
    assert.deepEqual((await migrated.history(root, record.id))[0].record, record);
    await migrated.edit(root, record.id, 1, rule('Corregido'));
    assert.equal((await migrated.get(root, record.id)).space, 'workspace');
    assert.equal((await migrated.history(root, record.id)).length, 2);
  } finally { migrated.close(); }
}));

test('cambios de normas o AGENTS invalidan el intento, cambios de hechos no cambian su autoridad', async t => withKnowledge(t, async ({ root, k }) => {
  const a = await k.add(root, rule()); const stamp = await k.policyStamp(root, ['sum.mjs']);
  await k.add(root, { ...rule('Otra zona'), key: 'unrelated', scope: 'other/file.mjs' });
  await k.assertPolicy(root, ['sum.mjs'], stamp);
  await k.add(root, { key: 'guess', kind: 'hypothesis', title: 'Hipótesis', body: 'Quizá sum necesita revisión', scope: 'sum.mjs' });
  await k.assertPolicy(root, ['sum.mjs'], stamp);
  await k.edit(root, a.id, 1, rule('Nueva norma'));
  await assert.rejects(k.assertPolicy(root, ['sum.mjs'], stamp), /policy_changed/);
  const next = await k.policyStamp(root, ['sum.mjs']);
  await writeFile(path.join(root, 'AGENTS.md'), 'Una instrucción nueva\n');
  await assert.rejects(k.assertPolicy(root, ['sum.mjs'], next), /policy_changed/);
}));

test('un fallo de evidencia no guarda una memoria incompleta', async t => withKnowledge(t, async ({ root, k }) => {
  await assert.rejects(k.add(root, { key: 'bad', kind: 'fact', title: 'No comprobado', body: 'Algo', evidence: ['missing.mjs'] }), /ENOENT/);
  assert.deepEqual(await k.list(root), []);
}));

test('una corrección durante la captura del contexto no asocia texto viejo con versión nueva', async t => withKnowledge(t, async ({ root, k }) => {
  const memory = await k.add(root, rule('Primera versión'));
  const recall = k.recall.bind(k);
  k.recall = async (...args) => {
    const old = await recall(...args);
    await k.edit(root, memory.id, 1, rule('Corrección concurrente'));
    return old;
  };
  await assert.rejects(k.prepareContext(root, { goal: 'sum', scope: ['sum.mjs'] }), /policy_changed/);
  assert.equal((await k.get(root, memory.id)).revision, 2);
}));

test('la caducidad exige UTC explícito y rechaza fechas normalizadas por desbordamiento', async t => withKnowledge(t, async ({ root, k }) => {
  for (const expiresAt of ['12', '2026-11-10', '2026-02-31T00:00:00Z']) await assert.rejects(k.add(root, { ...rule(), expiresAt }), /ISO UTC/);
  assert.deepEqual(await k.list(root), []);
}));

test('corregir el texto no amplía silenciosamente el ámbito ni elimina la caducidad', async t => withKnowledge(t, async ({ root, k }) => {
  const a = await k.add(root, { ...rule(), scope: 'sum.mjs', space: 'project', expiresAt: '2099-01-01T00:00:00Z' });
  const input = { key: a.key, kind: a.kind, title: a.title, body: 'Texto corregido' };
  const b = await k.edit(root, a.id, 1, input);
  assert.equal(b.scope, a.scope); assert.equal(b.space, a.space); assert.equal(b.expiresAt, a.expiresAt);
  const c = await k.edit(root, a.id, 2, { ...input, expiresAt: null });
  assert.equal(c.expiresAt, null); assert.equal(c.scope, 'sum.mjs');
}));

test('una coincidencia lexical no salta el ámbito solicitado de una observación', async t => withKnowledge(t, async ({ root, k }) => {
  await k.add(root, { key: 'other', kind: 'hypothesis', title: 'sum en otro módulo', body: 'Una hipótesis sobre sum en otro módulo', scope: 'other.mjs' });
  assert.equal((await k.recall(root, { query: 'sum', scopes: ['sum.mjs'] })).observations.length, 0);
  assert.equal((await k.recall(root, { query: 'sum', scopes: ['.'] })).observations.length, 1);
}));

test('la selección comprueba fuentes pertinentes sin releer observaciones de otros ámbitos', async t => withKnowledge(t, async ({ root, k }) => {
  await writeFile(path.join(root, 'other.mjs'), 'const unrelated = true;\n');
  await k.add(root, { key: 'other', kind: 'fact', title: 'sum en otro ámbito', body: 'sum fuera del ámbito pedido', scope: 'other.mjs', evidence: ['other.mjs'] });
  await k.add(root, { key: 'sum', kind: 'fact', title: 'sum pertinente', body: 'sum en su archivo', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  const packet = await k.recall(root, { query: 'sum', scopes: ['sum.mjs'] });
  assert.equal(packet.observations.length, 1); assert.equal(packet.metrics.sourcesChecked, 1);
}));

test('el presupuesto no omite normas; acota observaciones y cuenta bytes reales', async t => withKnowledge(t, async ({ root, k }) => {
  await k.add(root, rule('Una norma breve'));
  await k.add(root, { key: 'large', kind: 'hypothesis', title: 'sum', body: 'detalle '.repeat(600), scope: 'sum.mjs' });
  const packet = await k.recall(root, { scopes: ['sum.mjs'], maxBytes: 2000 });
  assert.equal(packet.rules.length, 1); assert.equal(packet.observations.length, 0); assert.equal(packet.metrics.droppedForBudget, 1);
  assert.equal(packet.metrics.bytes, Buffer.byteLength(JSON.stringify(packet))); assert.ok(packet.metrics.bytes <= 2000);
  await k.add(root, { ...rule('Una norma extensa '.repeat(150)), key: 'huge-rule' });
  await assert.rejects(k.recall(root, { scopes: ['sum.mjs'], maxBytes: 2000 }), /memory_budget/);
}));

test('FTS cubre flechas, líneas largas, Unicode y separadores sin colisiones de chunk', async t => withKnowledge(t, async ({ root, k }) => {
  const text = `export class A { save() {} }; const x = '${'padding '.repeat(220)}autenticación foo/bar'; const arrow=()=> 'arrowUnique';\n`;
  await writeFile(path.join(root, 'long.mjs'), text);
  const receipt = await k.index(root); assert.equal(receipt.status, 'ready');
  const parts = chunks(text); assert.ok(parts.length > 1); assert.equal(parts.map(c => c.body).join(''), text);
  for (const query of ['autenticación', 'autenticacion', 'foo/bar', 'arrowUnique']) {
    const result = await k.search(root, query, { refresh: false });
    assert.ok(result.hits.some(h => h.path === 'long.mjs'), query);
    const citation = result.hits.find(h => h.path === 'long.mjs');
    assert.equal((await k.source(root, citation.citation)).status, 'current');
  }
  assert.equal((await k.search(root, 'foobar', { refresh: false })).hits.length, 0);
  assert.equal((await k.index(root)).changedFiles, 0);
}));

test('una cita vieja no mezcla metadata con bytes nuevos, aun preservando tamaño y mtime', async t => withKnowledge(t, async ({ root, k }) => {
  await k.index(root); const hit = (await k.search(root, 'sum', { refresh: false })).hits.find(h => h.path === 'sum.mjs');
  const before = await stat(path.join(root, 'sum.mjs'));
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n'); await utimes(path.join(root, 'sum.mjs'), before.atime, before.mtime);
  const stale = await k.source(root, hit.citation); assert.equal(stale.status, 'stale'); assert.equal(stale.body, undefined);
  const cached = await k.search(root, 'sum', { refresh: false }); assert.equal(cached.status.status, 'stale'); assert.ok(cached.stale.some(s => s.path === 'sum.mjs'));
  const fresh = (await k.search(root, 'sum')).hits.find(h => h.path === 'sum.mjs');
  assert.notEqual(fresh.citation, hit.citation); assert.match((await k.source(root, fresh.citation)).body, /a \+ b/);
}));

test('reconciliación persistente elimina renombrados/borrados y todas las conexiones aplican FK', async t => withKnowledge(t, async ({ root, k, file }) => {
  await writeFile(path.join(root, 'old.txt'), 'uniqueNeedle\n'); await k.index(root);
  const old = (await k.search(root, 'uniqueNeedle', { refresh: false })).hits[0];
  const other = new Knowledge(file);
  try {
    assert.equal(k.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    assert.equal(other.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    await rename(path.join(root, 'old.txt'), path.join(root, 'new.txt')); await other.index(root);
    const result = await other.search(root, 'uniqueNeedle', { refresh: false }); assert.equal(result.hits[0].path, 'new.txt');
    assert.equal((await k.source(root, old.citation)).status, 'not_found');
    await unlink(path.join(root, 'new.txt')); await k.index(root);
    assert.equal((await other.search(root, 'uniqueNeedle', { refresh: false })).hits.length, 0);
  } finally { other.close(); }
}));

test('reconstruir el índice recupera derivados sin perder ni reactivar memorias', async t => withKnowledge(t, async ({ root, k }) => {
  const kept = await k.add(root, rule('Conservar esta norma'));
  const retired = await k.add(root, { ...rule('Norma retirada'), key: 'retired' }); await k.retire(root, retired.id, 1);
  await k.index(root);
  k.db.exec("INSERT INTO source_blob_fts(source_blob_fts) VALUES('delete-all'); INSERT INTO memory_fts(memory_fts) VALUES('delete-all');");
  assert.equal((await k.search(root, 'sum', { refresh: false })).hits.length, 0);
  await k.index(root, undefined, { force: true });
  assert.ok((await k.search(root, 'sum', { refresh: false })).hits.length);
  assert.equal((await k.get(root, kept.id)).revision, 1);
  assert.deepEqual((await k.recall(root)).rules.map(r => r.id), [kept.id]);
  assert.equal((await k.history(root, retired.id)).length, 2);
}));

test('una indexación cancelada no publica una generación parcial como completada', async t => withKnowledge(t, async ({ root, k }) => {
  await k.index(root); const before = await k.indexStatus(root);
  await assert.rejects(k.index(root, undefined, { signal: AbortSignal.abort(new Error('stop')) }), /stop/);
  assert.equal((await k.indexStatus(root)).generation, before.generation);
}));

test('cobertura parcial y exclusiones son visibles; la búsqueda por ámbito filtra antes del ranking', async t => withKnowledge(t, async ({ root, k }) => {
  await writeFile(path.join(root, '.env'), 'SECRET_NEVER_INDEX\n');
  await writeFile(path.join(root, 'blob.bin'), Buffer.from([0, 1, 2]));
  const partial = await k.index(root, { ...indexLimits, maxFiles: 2 });
  assert.equal(partial.status, 'partial'); assert.equal(partial.budgetExceeded, true);
  assert.equal((await k.search(root, 'sum', { refresh: false })).status.status, 'partial');
  const complete = await k.index(root); assert.equal(complete.excluded, 2);
  assert.equal((await k.search(root, 'SECRET_NEVER_INDEX', { refresh: false })).hits.length, 0);
  assert.ok((await k.search(root, 'sum', { within: 'sum.mjs', refresh: false })).hits.every(h => h.path === 'sum.mjs'));
  await assert.rejects(k.search(root, 'sum', { within: '..' }), /fuera/);
}));

test('las exclusiones también respetan el límite de inventario procesado', async t => withKnowledge(t, async ({ root, k }) => {
  await writeFile(path.join(root, '.env.a'), 'A=1'); await writeFile(path.join(root, '.env.b'), 'B=1');
  const result = await k.index(root, { ...indexLimits, maxFiles: 1 });
  assert.equal(result.excluded, 1); assert.equal(result.indexed, 0); assert.equal(result.status, 'partial');
}));

test('consultas paralelas del mismo workspace no compiten entre sus propias publicaciones', async t => withKnowledge(t, async ({ root, k }) => {
  const [one, two] = await Promise.all([
    k.search(root, 'sum', { within: 'sum.mjs' }),
    k.search(root, 'assert', { within: 'check.mjs' }),
  ]);
  assert.ok(one.hits.some(h => h.path === 'sum.mjs'));
  assert.ok(two.hits.some(h => h.path === 'check.mjs'));
  assert.equal(one.stale.length, 0); assert.equal(two.stale.length, 0);
}));

test('índice por contenido: dos worktrees del mismo código comparten fragmentos y cada uno resuelve sus citas', async t => withKnowledge(t, async ({ root, k, home }) => {
  execFileSync('git', ['add', '-A'], { cwd: root }); execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base', '--allow-empty'], { cwd: root });
  const twin = path.join(home, 'twin');
  execFileSync('git', ['worktree', 'add', '-q', twin], { cwd: root });
  const a = await k.index(root);
  const blobs = k.db.prepare('SELECT count(*) n FROM source_blob_chunks').get().n;
  const b = await k.index(twin);
  assert.equal(k.db.prepare('SELECT count(*) n FROM source_blob_chunks').get().n, blobs, 'el gemelo no duplica cuerpos');
  assert.equal(b.sharedFiles, a.indexed);
  assert.equal(k.db.prepare('SELECT count(*) n FROM source_chunks').get().n, 0);
  const hitA = (await k.search(root, 'sum', { refresh: false })).hits[0], hitB = (await k.search(twin, 'sum', { refresh: false })).hits[0];
  assert.ok(hitA && hitB); assert.notEqual(hitA.citation, hitB.citation, 'cada worktree tiene su cita');
  assert.equal((await k.source(root, hitA.citation)).status, 'current');
  assert.equal((await k.source(root, hitB.citation)).status, 'not_found', 'la cita de otro worktree no se resuelve aquí');
  // Un cambio en el gemelo no altera el original y libera el contenido que ya nadie usa.
  await writeFile(path.join(twin, 'sum.mjs'), 'export const sum = (a, b) => a + b + 0; // gemelo\n');
  await k.index(twin);
  assert.equal((await k.source(root, hitA.citation)).status, 'current');
  assert.match((await k.search(twin, 'gemelo', { refresh: false })).hits[0].path, /sum\.mjs/);
  assert.equal((await k.search(root, 'gemelo', { refresh: false })).hits.length, 0);
  // Borrar el worktree y limpiar: se quitan su inventario y los cuerpos que solo él usaba.
  execFileSync('git', ['worktree', 'remove', '--force', twin], { cwd: root });
  const dry = (await import('../src/source-index.mjs')).collectIndexGarbage(k, { dryRun: true });
  assert.equal(dry.missingWorkspaces, 1); assert.equal(dry.removedChunks, 1);
  const done = (await import('../src/source-index.mjs')).collectIndexGarbage(k, { vacuum: true });
  assert.equal(done.removedChunks, 1); assert.equal(done.after.chunks, blobs);
  assert.equal((await k.source(root, hitA.citation)).status, 'current');
}));

test('migración: cuerpos del esquema anterior pasan a fragmentos por contenido y el índice sigue sirviendo', async t => withKnowledge(t, async ({ root, k, file }) => {
  await k.index(root);
  const before = (await k.search(root, 'sum', { refresh: false })).hits.length;
  // Simula un archivo escrito por un harness anterior: cuerpos en source_chunks y recibo con formato 1.
  const blobs = k.db.prepare('SELECT * FROM source_blob_chunks').all(), ws = k.db.prepare('SELECT id, index_state FROM knowledge_workspaces').get();
  k.db.exec('DELETE FROM source_blob_chunks');
  const legacy = k.db.prepare('INSERT INTO source_chunks(citation,workspace_id,path,ordinal,source_hash,start_char,end_char,start_line,end_line,body) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const b of blobs) legacy.run(`c${b.id}`, ws.id, b.path, b.ordinal, b.hash, b.start_char, b.end_char, b.start_line, b.end_line, b.body);
  k.db.prepare('UPDATE knowledge_workspaces SET index_state=? WHERE id=?').run(JSON.stringify({ ...JSON.parse(ws.index_state), chunkVersion: 1 }), ws.id);
  k.close();
  const reopened = new Knowledge(file);
  try {
    assert.equal(reopened.db.prepare('SELECT count(*) n FROM source_chunks').get().n, 0);
    assert.equal(reopened.db.prepare('SELECT count(*) n FROM source_blob_chunks').get().n, blobs.length);
    assert.equal((await reopened.search(root, 'sum', { refresh: false })).hits.length, before);
    assert.equal((await reopened.index(root)).chunkVersion, 2);
  } finally { reopened.close(); }
  // withKnowledge cierra k al final: se reabre para que ese cierre no falle.
  Object.assign(k, new Knowledge(file));
}));

test('una docena de normas con evidencia cabe en context: el paquete no arrastra hashes ni raíces', async t => withKnowledge(t, async ({ root, k }) => {
  for (let i = 0; i < 12; i++) await k.add(root, { key: `norma-${i}`, kind: 'rule', title: `Norma ${i}`, body: 'Texto de norma de tamaño realista. '.repeat(12), scope: '.', evidence: ['sum.mjs'] });
  const packet = await k.contextPacket(root, { query: 'sum', within: '.', scopes: ['.'], maxBytes: 14000 });
  assert.equal(packet.memory.rules.length, 12);
  assert.deepEqual(packet.memory.rules[0].evidence, ['sum.mjs']);
  assert.equal(packet.memory.rules[0].validity.status, 'current');
  assert.ok(packet.memory.rules[0].revision >= 1 && packet.memory.rules[0].id);
  // assertPolicy sigue funcionando con el paquete compacto.
  const stamp = await k.policyStamp(root, ['sum.mjs']);
  await k.assertPolicy(root, ['sum.mjs'], stamp);
}));

test('un fact de proyecto (un bug) lo ve otro worktree con el mismo código y queda stale donde el archivo difiere', async t => withKnowledge(t, async ({ root, home, k }) => {
  execFileSync('git', ['add', '-A'], { cwd: root }); execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base', '--allow-empty'], { cwd: root });
  const same = path.join(home, 'same'), changed = path.join(home, 'changed');
  execFileSync('git', ['worktree', 'add', '-q', same], { cwd: root });
  execFileSync('git', ['worktree', 'add', '-q', changed], { cwd: root });
  const bug = await k.add(root, { key: 'bug.sum-resta', kind: 'fact', space: 'project', title: 'Bug: sum resta', body: 'sum devuelve a - b; las pruebas de suma fallan.', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  assert.equal(bug.space, 'project');
  // Otro worktree con los mismos bytes: el hecho vale y entra en el contexto.
  assert.equal((await k.get(same, bug.id)).validity.status, 'current');
  assert.deepEqual((await k.recall(same, { query: 'sum', scopes: ['sum.mjs'] })).observations.map(o => o.id), [bug.id]);
  // Un worktree donde el archivo cambió: el hecho existe pero no se presenta como vigente.
  await writeFile(path.join(changed, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  assert.equal((await k.get(changed, bug.id)).validity.status, 'stale');
  assert.equal((await k.recall(changed, { query: 'sum', scopes: ['sum.mjs'] })).observations.length, 0);
  // Borrar el worktree de origen no deja el hecho stale para los demás.
  execFileSync('git', ['worktree', 'add', '-q', path.join(home, 'origin2')], { cwd: root });
  const fromOrigin2 = await k.add(path.join(home, 'origin2'), { key: 'bug.sum-2', kind: 'fact', space: 'project', title: 'Bug 2', body: 'Igual.', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  execFileSync('git', ['worktree', 'remove', '--force', path.join(home, 'origin2')], { cwd: root });
  assert.equal((await k.get(same, fromOrigin2.id)).validity.status, 'current');
  // Sin evidencia no se comparte.
  await assert.rejects(k.add(root, { key: 'h', kind: 'hypothesis', space: 'project', title: 'h', body: 'h' }), /requiere evidencia/);
}));
