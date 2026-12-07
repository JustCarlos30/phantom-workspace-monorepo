import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { createQuotaQueue, decideRoute, MAX_INHIBIT_MS, MAX_REROUTES, WAIT_MARGIN_MS } from '../src/quota-queue.mjs';

const at = Date.parse('2026-11-27T20:00:00Z');
const iso = offset => new Date(at + offset).toISOString();
const source = { client: 'claude-code', model: 'claude-code/opus' };
const target = { client: 'opencode', model: 'fixture/model' };
const healthy = { available: true, status: 'healthy', windows: [{ percent: 10 }] };
const enabledEngines = ['claude-code', 'opencode', 'codex'];
const choose = options => decideRoute({ task: source, blocker: { category: 'quota' }, providers: { opencode: healthy },
  enabledEngines, reroutes: 0, now: at, equivalents: { 'claude-code:claude-code/opus': [target] }, ...options });

test('reroutes only to an explicitly equivalent enabled healthy executor', () => {
  assert.deepEqual(choose(), { action: 'reroute', to: target });
  assert.notEqual(choose({ equivalents: undefined }).action, 'reroute');
  assert.notEqual(choose({ enabledEngines: ['claude-code'] }).action, 'reroute');
});

test('unknown, unavailable and exhausted providers are not healthy', () => {
  for (const opencode of [{ ...healthy, status: 'unknown' }, { ...healthy, available: false },
    { ...healthy, windows: [{ percent: 100 }] }, { ...healthy, windows: [{ percent: null }] }]) {
    assert.equal(choose({ providers: { opencode } }).action, 'notify');
  }
});

test('never dispatches Codex or a Claude model through OpenCode', () => {
  const equivalents = { 'claude-code:claude-code/opus': [
    { client: 'codex', model: 'codex/fixture' }, { client: 'opencode', model: 'anthropic/claude-sonnet' },
    { client: 'opencode', model: 'unqualified' },
  ] };
  assert.equal(choose({ equivalents, providers: { codex: healthy, opencode: healthy } }).action, 'notify');
  assert.equal(choose({ task: { client: 'codex', model: 'fixture' }, blocker: { category: 'quota', retryAt: iso(3600_000) } }).action, 'notify');
});

test('stops at three reroutes and never revisits an engine, even through a different model', () => {
  const blocker = { category: 'quota', retryAt: iso(60_000) };
  assert.equal(MAX_REROUTES, 3);
  assert.equal(choose({ reroutes: MAX_REROUTES, blocker }).action, 'wait');
  assert.equal(choose({ task: { ...source, visited: [{ ...target, model: 'fixture/previous' }] }, blocker }).action, 'wait');
});

test('waits for the latest exhausted window plus the safety margin and the advertised retry', () => {
  const windows = [{ percent: 100, resetsAt: iso(60_000) }, { percent: 105, resetsAt: iso(600_000) }, { percent: 99, resetsAt: iso(900_000) }];
  const providers = { 'claude-code': { status: 'limited', windows } };
  assert.equal(WAIT_MARGIN_MS, 120_000);
  assert.deepEqual(choose({ providers, blocker: { category: 'quota', retryAt: iso(700_000) } }),
    { action: 'wait', notBefore: iso(720_000), inhibit: true });
  assert.deepEqual(choose({ providers, blocker: { category: 'quota', retryAt: iso(800_000) } }),
    { action: 'wait', notBefore: iso(800_000), inhibit: true });
});

test('waits without sleep inhibition past twelve hours', () => {
  assert.equal(MAX_INHIBIT_MS, 43_200_000);
  const retryAt = iso(MAX_INHIBIT_MS + 1000);
  assert.deepEqual(choose({ equivalents: undefined, blocker: { category: 'quota', retryAt } }),
    { action: 'wait', notBefore: retryAt, inhibit: false });
});

test('notifies for unknown exhaustion deadlines, unrelated blockers or a disabled source', () => {
  const blocker = { category: 'quota', retryAt: iso(600_000) };
  assert.equal(choose({ equivalents: undefined, providers: { 'claude-code': { windows: [{ percent: 100 }] } }, blocker }).action, 'notify');
  assert.equal(choose({ blocker: { category: 'budget', retryAt: iso(600_000) } }).action, 'notify');
  assert.equal(choose({ equivalents: undefined, enabledEngines: [], blocker }).action, 'notify');
  assert.equal(choose({ equivalents: undefined, blocker: { category: 'quota', retryAt: iso(-1000) } }).action, 'notify');
});

function queueFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'phantom-quota-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'quota-queue.json');
}

test('persists queue metadata across worker restart, exposes only due entries and completes by id', async t => {
  const file = queueFile(t);
  const initial = createQuotaQueue({ file, now: () => at });
  assert.deepEqual(initial.list(), []);
  const entry = { taskId: 't1', notBefore: iso(60_000), lineage: { parentTaskId: 'p1' }, visited: [source], reroutes: 1, attempt: 2 };
  const moduleURL = new URL('../src/quota-queue.mjs', import.meta.url).href;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    const { createQuotaQueue } = await import(process.argv[1]);
    createQuotaQueue({ file: process.argv[2] }).enqueue(JSON.parse(process.argv[3]));
  `, moduleURL, file, JSON.stringify(entry)], { cwd: tmpdir() });
  const restarted = createQuotaQueue({ file, now: () => at + 60_000 });
  assert.deepEqual(initial.due(), []);
  assert.deepEqual(restarted.due(), [entry]);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, entries: [entry] });
  assert.equal(restarted.complete('t1'), true);
  assert.equal(initial.complete('t1'), false);
  assert.deepEqual(initial.list(), []);
});

test('rescheduling retains omitted lineage and route history', t => {
  const queue = createQuotaQueue({ file: queueFile(t) });
  const entry = { taskId: 't', notBefore: iso(0), lineage: { id: 't' }, visited: [source], reroutes: 1, attempt: 2 };
  queue.enqueue(entry);
  queue.enqueue({ taskId: 't', notBefore: iso(60_000), attempt: 3 });
  assert.deepEqual(queue.list(), [{ ...entry, notBefore: iso(60_000), attempt: 3 }]);
});

test('rejects invalid entries and never overwrites corrupt or unsupported snapshots', t => {
  const file = queueFile(t);
  const queue = createQuotaQueue({ file });
  const valid = { taskId: 't', notBefore: iso(0) };
  for (const patch of [{ taskId: '' }, { notBefore: '2026-11-27T20:00' }, { visited: ['opencode'] }, { reroutes: 4 }, { attempt: -1 }]) {
    assert.throws(() => queue.enqueue({ ...valid, ...patch }), /Invalid quota queue entry/);
  }
  for (const raw of ['{malformed', JSON.stringify({ version: 2, entries: [] }), JSON.stringify({ version: 1, entries: [valid, valid] })]) {
    writeFileSync(file, raw);
    assert.throws(() => queue.due(), /Corrupt quota queue/);
    assert.throws(() => queue.enqueue(valid), /Corrupt quota queue/);
    assert.throws(() => queue.complete('t'), /Corrupt quota queue/);
    assert.equal(readFileSync(file, 'utf8'), raw);
  }
});

test('concurrent processes can enqueue and complete without losing other entries', async t => {
  const file = queueFile(t);
  const moduleURL = new URL('../src/quota-queue.mjs', import.meta.url).href;
  const queue = createQuotaQueue({ file });
  const writers = 6, perWriter = 12;
  for (let i = 0; i < writers; i++) queue.enqueue({ taskId: `old-${i}`, notBefore: iso(0) });
  const command = `
    const [moduleURL, file, id, notBefore, count] = process.argv.slice(1);
    const { createQuotaQueue } = await import(moduleURL);
    const q = createQuotaQueue({ file });
    for (let i = 0; i < Number(count); i++) q.enqueue({ taskId: id + '-' + i, notBefore });
    if (!q.complete('old-' + id)) throw new Error('Missing entry');
  `;
  const runs = await Promise.allSettled(Array.from({ length: writers }, (_, id) => promisify(execFile)(process.execPath,
    ['--input-type=module', '-e', command, moduleURL, file, String(id), iso(0), String(perWriter)], { cwd: tmpdir() })));
  for (const run of runs) if (run.status === 'rejected') throw run.reason;
  assert.deepEqual(new Set(queue.list().map(entry => entry.taskId)), new Set(Array.from({ length: writers * perWriter },
    (_, i) => `${Math.floor(i / perWriter)}-${i % perWriter}`)));
});
