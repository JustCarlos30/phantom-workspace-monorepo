import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { execute } from '../../src/runtime.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';

test('arranque y preflight se solapan; el modelo entra después de la admisión y con contexto compacto', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root); t.after(mock.close);
  await writeFile(path.join(f.root, 'check.mjs'), `await new Promise(resolve=>setTimeout(resolve,300));\n${await readFile(path.join(f.root, 'check.mjs'), 'utf8')}`);
  const task = f.store.create(f.spec);
  const result = await execute(f.store, task.id, { model: 'fixture/fixture-model', provider: mock.config, artifacts: path.join(f.home, 'artifacts'), startupMode: 'overlap', contextFormat: 'compact',
    env: { OPENCODE_DB: path.join(f.home, 'engine.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun), phases = run.timings.phases;
  assert.ok(run.timings.overlapMs > 0);
  assert.ok(phases.find(p => p.name === 'session_attach').startMs >= phases.find(p => p.name === 'preflight').endMs);
  const events = f.store.events(task.id);
  assert.ok(events.find(e => e.type === 'model.requested').seq > events.find(e => e.type === 'preflight.admitted').seq);
  assert.equal(mock.requests.length, 2, 'La comunicación breve no añade un paso de inferencia');
  assert.ok(run.timings.compactPromptBytes < run.timings.prettyPromptBytes);
});

async function failedPreflight(t, ready) {
  const f = await fixture(t), marker = path.join(f.home, 'started'), pidFile = path.join(f.home, 'engine-pid'), sessionFile = path.join(f.home, 'sessions');
  const executable = path.join(f.home, 'fake-opencode');
  const program = `#!${process.execPath}
import {writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
${ready ? `
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Content-Type','application/json');
 if(pathname==='/global/health'){res.end(JSON.stringify({healthy:true,version:'fixture'}));return;}
 if(pathname==='/agent'){
  for(const endpoint of ['/hello','/ready']) await fetch(process.env.PHANTOM_CONTROL_URL+endpoint,{method:'POST',headers:{Authorization:'Bearer '+process.env.PHANTOM_CONTROL_TOKEN},body:'{}'});
  writeFileSync(${JSON.stringify(marker)},'ready'); res.end('[]'); return;
 }
 if(pathname==='/session'){writeFileSync(${JSON.stringify(sessionFile)},'unexpected');res.end(JSON.stringify({id:'unexpected'}));return;}
 res.end('{}');
});
server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
` : `writeFileSync(${JSON.stringify(marker)},'started');setInterval(()=>{},1000);`}
`;
  await writeFile(executable, program, { mode: 0o755 });
  const checkFile = path.join(f.root, 'preflight.mjs');
  await writeFile(checkFile, ready ? `import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(${JSON.stringify(f.store.file)}, {readOnly:true});
for(let i=0;i<500;i++){const row=db.prepare('SELECT document FROM runs LIMIT 1').get();if(row&&JSON.parse(row.document).enginePid){db.close();process.exit(1);}await new Promise(r=>setTimeout(r,10));}
db.close();process.exit(2);
` : `import {access} from 'node:fs/promises';
for(let i=0;i<500;i++){try{await access(${JSON.stringify(marker)});process.exit(1);}catch{} await new Promise(r=>setTimeout(r,10));}
process.exit(2);
`);
  const task = f.store.create({ ...f.spec, checks: [{ name: 'Regresión previa', kind: 'regression', argv: [process.execPath, 'preflight.mjs'], timeoutMs: 10000 }] });
  const result = await execute(f.store, task.id, { model: 'fixture/model', binary: executable, knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'), startupMode: 'overlap' });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /regresión previa/);
  const run = f.store.run(result.latestRun);
  assert.equal(run.sessionId, null); assert.equal(run.turns, 0);
  if (ready) assert.equal(run.timings.phases.find(p => p.name === 'engine_startup').status, 'completed');
  await assert.rejects(readFile(sessionFile), error => error.code === 'ENOENT');
  const pid = Number(await readFile(pidFile, 'utf8'));
  assert.throws(() => process.kill(pid, 0), error => error.code === 'ESRCH');
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a - b/);
}

test('preflight fallido cancela un proceso que todavía no está listo', { timeout: 30000 }, async t => failedPreflight(t, false));
test('preflight fallido cierra un motor preparado sin crear sesión ejecutora', { timeout: 30000 }, async t => failedPreflight(t, true));
