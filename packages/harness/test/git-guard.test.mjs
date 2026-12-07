import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sharedCheckout, guardBash } from '../src/git-guard.mjs';
import { serveToolkitHttp, httpToken } from '../src/toolkit-http.mjs';
import { UsageLedger, usageSummary } from '../src/usage-ledger.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

async function repos(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-guard-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const main = path.join(home, 'main'), other = path.join(home, 'other'), linked = path.join(home, 'linked'), plain = path.join(home, 'plain');
  await mkdir(main); await mkdir(plain);
  git(main, 'init', '-q', '-b', 'main'); await writeFile(path.join(main, 'a.txt'), 'a\n'); git(main, 'add', '.'); git(main, 'commit', '-qm', 'base');
  git(main, 'worktree', 'add', '-q', '-b', 'feature', other);
  git(main, 'worktree', 'add', '-q', '--detach', linked);
  return { home, main, other, linked, plain };
}

test('sharedCheckout: solo la rama main; otra rama, HEAD separado y no-repo son false', async t => {
  const r = await repos(t);
  assert.equal(sharedCheckout(r.main), true);
  assert.equal(sharedCheckout(r.other), false);
  assert.equal(sharedCheckout(r.linked), false);
  assert.equal(sharedCheckout(r.plain), false);
  assert.equal(sharedCheckout(path.join(r.home, 'no-existe')), false);
});

test('worktree enlazado en main también es compartido', async t => {
  const r = await repos(t);
  git(r.main, 'switch', '-q', '-c', 'side'); git(r.linked, 'switch', '-q', 'main');
  assert.equal(sharedCheckout(r.linked), true);
  assert.ok(guardBash({ command: 'git reset --hard', cwd: r.linked }));
});

test('guardBash: deniega lo destructivo en main y deja pasar lo demás', async t => {
  const r = await repos(t), cwd = r.main;
  for (const command of ['git checkout -- a.txt', 'git checkout .', 'git restore a.txt', 'git reset --hard', 'git reset --hard HEAD~1', 'git clean -fd', 'git clean -xfd', 'git clean --force', 'git stash', 'git stash push', 'git stash -u',
    'rtk git reset --hard', 'echo hi && git reset --hard', 'ls | git clean -f', `cd ${r.main} && git restore .`, `git -C ${r.main} reset --hard`]) {
    const out = guardBash({ command, cwd: command.startsWith('cd ') || command.startsWith('git -C') ? r.plain : cwd });
    assert.match(out?.deny ?? '', /compartido.*git worktree add <tmp> HEAD.*git diff > parche/s, command);
  }
  for (const command of ['git checkout feature', 'git checkout -b x', 'git restore --staged a.txt', 'git reset --soft HEAD~1', 'git clean -n', 'git stash -m "mi cambio"', 'git stash push -m x', 'git stash list', 'git stash pop', 'git stash apply', 'git stash drop', 'git stash show', 'git status', 'ls; echo ok']) {
    assert.equal(guardBash({ command, cwd }), null, command);
  }
  assert.equal(guardBash({ command: 'git reset --hard', cwd: r.other }), null, 'otra rama');
  assert.equal(guardBash({ command: 'git reset --hard', cwd: r.plain }), null, 'no es repo');
  assert.equal(guardBash({ command: `cd ${r.other} && git reset --hard`, cwd }), null, 'cd a otro worktree');
  assert.equal(guardBash({ command: `git -C ${r.other} reset --hard`, cwd }), null, '-C a otro worktree');
  assert.ok(guardBash({ command: 'cd ../main && git reset --hard', cwd: r.other }), 'cd relativo a main');
});

test('PreToolUse: deniega por HTTP, registra hook.guard y nunca bloquea por fallo propio', async t => {
  const r = await repos(t), data = path.join(r.home, 'state');
  const served = await serveToolkitHttp({ data, port: 0, discovery: false }); t.after(() => served.close());
  const token = await httpToken(data, { create: false }), url = served.url.replace('/mcp', '/hooks/memory');
  const post = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: typeof body === 'string' ? body : JSON.stringify(body) }).then(res => res.json());
  const pre = (command, cwd) => post({ session_id: 'g', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  const denied = await pre('git reset --hard', r.main);
  assert.equal(denied.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(denied.hookSpecificOutput.permissionDecisionReason, /git worktree add/);
  assert.deepEqual(await pre('git status', r.main), {});
  assert.deepEqual(await pre('git reset --hard', r.other), {});
  assert.deepEqual(await pre('git reset --hard', path.join(r.home, 'no-existe')), {}, 'cwd inexistente');
  assert.deepEqual(await post({ session_id: 'g', cwd: r.main, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { command: 'git reset --hard' } }), {}, 'otra herramienta');
  const unreadable = await post('{no es json');
  assert.equal(unreadable.hookSpecificOutput, undefined, 'cuerpo ilegible no deniega');
  const ledger = new UsageLedger(path.join(data, 'usage.sqlite')); t.after(() => ledger.close());
  assert.ok(usageSummary(ledger, { since: '1h' }).tools['hook.guard'].calls >= 1);
});
