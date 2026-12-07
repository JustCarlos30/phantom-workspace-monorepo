import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { claudeHooks } from '../src/claude-hooks.mjs';
import { serveToolkitHttp, httpToken } from '../src/toolkit-http.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { UsageLedger, usageSummary } from '../src/usage-ledger.mjs';

const ORIGINAL = `{
  "model": "opus",
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [ { "type": "command", "command": "echo ajeno" } ] }
    ],
    "Stop": [ { "hooks": [ { "type": "command", "command": "echo stop" } ] } ]
  }
}
`;

test('claude-hooks: instala solo su entrada, es idempotente y desinstalar deja el archivo como estaba', async t => {
  const f = await fixture(t), home = path.join(f.home, 'h'), data = path.join(f.home, 'state'), file = path.join(home, '.claude/settings.json');
  await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, ORIGINAL);
  const env = {};
  assert.equal((await claudeHooks('status', { data, home, env })).installed, false);
  const first = await claudeHooks('install', { data, home, env, port: 47999 });
  assert.equal(first.changed, true); assert.equal(await readFile(first.backup, 'utf8'), ORIGINAL);
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(parsed.hooks.UserPromptSubmit.length, 2);
  assert.equal(parsed.hooks.UserPromptSubmit[0].hooks[0].command, 'echo ajeno', 'el hook ajeno se conserva');
  const ours = parsed.hooks.UserPromptSubmit[1].hooks[0];
  assert.equal(ours.url, 'http://127.0.0.1:47999/hooks/memory?client=claude');
  assert.equal(ours.headers.Authorization, `Bearer ${await httpToken(data, { create: false })}`);
  assert.equal(parsed.hooks.Stop.length, 2, 'Stop conserva el ajeno y añade la compuerta');
  assert.deepEqual(parsed.hooks.Stop[0], JSON.parse(ORIGINAL).hooks.Stop[0]);
  assert.deepEqual(parsed.hooks.Stop[1].hooks[0], ours);
  assert.equal(parsed.hooks.PreToolUse.length, 1);
  assert.equal(parsed.hooks.PreToolUse[0].matcher, 'Bash');
  assert.deepEqual(parsed.hooks.PreToolUse[0].hooks[0], ours, 'misma URL y token');
  assert.equal((await claudeHooks('install', { data, home, env, port: 47999 })).changed, false, 'idempotente');
  assert.equal((await claudeHooks('status', { data, home, env })).installed, true);
  await claudeHooks('uninstall', { data, home, env });
  assert.equal(await readFile(file, 'utf8'), ORIGINAL, 'desinstalar restaura byte a byte');
});

test('hook de memoria: inyecta normas y hechos en el primer prompt de la sesión, queda en el ledger y nunca bloquea', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const k = new Knowledge(path.join(data, 'knowledge.sqlite'));
  await k.add(f.root, { key: 'docs-es', kind: 'decision', space: 'project', title: 'Idioma', body: 'Documentos en español.', scope: '.' });
  await k.add(f.root, { key: 'bug.sum', kind: 'fact', space: 'project', title: 'sum resta', body: 'Bug conocido.', scope: 'sum.mjs', evidence: ['sum.mjs'] });
  k.close();
  const served = await serveToolkitHttp({ data, port: 0, discovery: false }); t.after(() => served.close());
  const token = await httpToken(data, { create: false }), url = served.url.replace('/mcp', '/hooks/memory');
  const post = (body, auth = token) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}` }, body: JSON.stringify(body) });
  const res = await post({ session_id: 's1', cwd: f.root, hook_event_name: 'UserPromptSubmit', prompt: 'hola' });
  assert.equal(res.status, 200);
  const out = await res.json(), text = out.hookSpecificOutput.additionalContext;
  assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.deepEqual(await (await post({ session_id: 's1', cwd: f.root, hook_event_name: 'UserPromptSubmit', prompt: 'otra' })).json(), {}, 'solo el primer prompt');
  assert.match(text, /docs-es: Idioma\. Documentos en español\./);
  assert.match(text, /bug\.sum/); assert.match(text, /mcp__phantom__memory_query/);
  assert.deepEqual(await (await post({ session_id: 's2', cwd: '/', hook_event_name: 'UserPromptSubmit' })).json(), {}, 'fuera de un repo no inyecta nada');
  assert.equal((await post({ cwd: f.root }, 'x'.repeat(43))).status, 401);
  const ledger = new UsageLedger(path.join(data, 'usage.sqlite')); t.after(() => ledger.close());
  const summary = usageSummary(ledger, { since: '1h' });
  assert.equal(summary.tools['hook.memory'].calls, 2);
});

test('compuerta Stop: bloquea una vez si cambió código sin decidir la memoria, y nunca con stop_hook_active', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state'), roots = path.join(f.home, 'projects');
  await mkdir(path.join(roots, 'p'), { recursive: true });
  const transcript = path.join(roots, 'p/s.jsonl');
  await writeFile(transcript, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Edit', input: { file_path: path.join(f.root, 'sum.mjs') } }] } }) + '\n');
  const served = await serveToolkitHttp({ data, port: 0, discovery: false, transcriptRoots: [roots] }); t.after(() => served.close());
  const token = await httpToken(data, { create: false }), url = served.url.replace('/mcp', '/hooks/memory');
  const stop = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ hook_event_name: 'Stop', cwd: f.root, transcript_path: transcript, ...body }) }).then(r => r.json());
  assert.deepEqual(await stop({ session_id: 'a', stop_hook_active: true }), {}, 'si ya sigue por un Stop, deja cerrar');
  assert.deepEqual(await stop({ session_id: 'b', last_assistant_message: 'Listo.\nmemoria: noop (sin hallazgos)' }), {}, 'justificado en el último mensaje');
  const blocked = await stop({ session_id: 'c', last_assistant_message: 'Listo.' });
  assert.equal(blocked.decision, 'block'); assert.match(blocked.reason, /sum\.mjs/); assert.match(blocked.reason, /memoria: noop/);
  assert.deepEqual(await stop({ session_id: 'c', last_assistant_message: 'Listo.' }), {}, 'una sola vez por sesión');
  assert.deepEqual(await stop({ session_id: 'd', transcript_path: '/etc/passwd.jsonl' }), {}, 'transcript fuera de las raíces: no lee');
  const ledger = new UsageLedger(path.join(data, 'usage.sqlite')); t.after(() => ledger.close());
  assert.equal(usageSummary(ledger, { since: '1h' }).tools['hook.stop'].calls, 2, 'solo las evaluadas');
});
