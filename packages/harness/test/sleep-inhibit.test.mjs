import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import test from 'node:test';
import { MAX_INHIBIT_MS } from '../src/quota-queue.mjs';
import { createSleepInhibitor } from '../src/sleep-inhibit.mjs';

const at = Date.parse('2026-11-27T20:00:00Z');

function fixture() {
  let time = at;
  const launches = [];
  const inhibitor = createSleepInhibitor({ now: () => time, spawn(name, args, options) {
    const child = new EventEmitter();
    const signals = [];
    child.kill = signal => { signals.push(signal); return true; };
    launches.push({ name, args, options, child, signals });
    return child;
  } });
  return { inhibitor, launches, advance: ms => { time += ms; } };
}

test('holds with the precise systemd command and releases on an empty queue', () => {
  const { inhibitor, launches } = fixture();
  assert.equal(inhibitor.status().state, 'idle');
  assert.equal(inhibitor.hold(new Date(at + 90_000).toISOString(), 'cuota').state, 'starting');
  const [{ name, args, child, signals }] = launches;
  assert.equal(name, 'systemd-inhibit');
  assert.deepEqual(args, ['--what=sleep:idle', '--mode=block', 'sleep', '90']);
  child.emit('spawn');
  assert.equal(inhibitor.status().state, 'holding');
  assert.equal(inhibitor.status().reason, 'cuota');
  assert.equal(inhibitor.release().state, 'stopping');
  assert.deepEqual(signals, ['SIGKILL']);
  child.emit('exit', null, 'SIGKILL');
  assert.deepEqual(inhibitor.release(), { state: 'idle' });
});

test('renewals keep the first episode cap and never overlap processes', () => {
  const { inhibitor, launches, advance } = fixture();
  inhibitor.hold(at + 3600_000, 'first');
  launches[0].child.emit('spawn');
  advance(1800_000);
  assert.equal(inhibitor.hold(at + 2 * MAX_INHIBIT_MS, 'renewed').state, 'stopping');
  assert.equal(launches.length, 1);
  launches[0].child.emit('exit', null, 'SIGKILL');
  assert.equal(launches[1].args.at(-1), String((MAX_INHIBIT_MS - 1800_000) / 1000));
  assert.equal(inhibitor.status().deadline, new Date(at + MAX_INHIBIT_MS).toISOString());
  advance(MAX_INHIBIT_MS - 1800_000);
  launches[1].child.emit('exit', 0, null);
  assert.equal(inhibitor.hold(at + 2 * MAX_INHIBIT_MS, 'late').state, 'expired');
  assert.equal(launches.length, 2);
  inhibitor.release();
  inhibitor.hold(at + 2 * MAX_INHIBIT_MS, 'new episode');
  assert.equal(launches[2].args.at(-1), '43200');
  inhibitor.release();
  launches[2].child.emit('exit', null, 'SIGKILL');
});

test('the deadline stops a child that does not exit on its own', async () => {
  const { inhibitor, launches } = fixture();
  inhibitor.hold(at + 1000, 'cuota');
  const { child } = launches[0];
  child.emit('spawn');
  child.kill = signal => { child.emit('exit', null, signal); child.emit('stopped'); return true; };
  const keepAlive = setTimeout(() => child.emit('stopped'), 3000);
  try {
    await once(child, 'stopped');
    assert.equal(inhibitor.status().state, 'expired');
    assert.equal(launches.length, 1);
  } finally { clearTimeout(keepAlive); }
});

test('a subsecond or elapsed deadline never launches an inhibitor', () => {
  const { inhibitor, launches } = fixture();
  assert.equal(inhibitor.hold(at - 1, 'past').state, 'idle');
  assert.equal(inhibitor.hold(at + 999, 'short').state, 'expired');
  assert.equal(launches.length, 0);
});

test('missing systemd-inhibit is observable for both spawn error paths', () => {
  const { inhibitor, launches } = fixture();
  const missing = Object.assign(new Error('missing executable'), { code: 'ENOENT' });
  inhibitor.hold(at + 8000, 'cuota');
  launches[0].child.emit('error', missing);
  launches[0].child.emit('exit', 1, null);
  assert.equal(inhibitor.status().error, 'ENOENT');
  const sync = createSleepInhibitor({ now: () => at, spawn: () => { throw missing; } });
  assert.equal(sync.hold(at + 8000, 'cuota').error, 'ENOENT');
});

test('spawn permission errors, inhibitor denial and unexpected exits degrade without restarting', () => {
  for (const fail of [child => child.emit('error', Object.assign(new Error('denied'), { code: 'EACCES' })),
    child => { child.emit('spawn'); child.emit('exit', 1, null); },
    child => { child.emit('spawn'); child.emit('exit', null, 'SIGTERM'); }]) {
    const { inhibitor, launches } = fixture();
    inhibitor.hold(at + 8000, 'cuota');
    fail(launches[0].child);
    assert.equal(inhibitor.status().state, 'unavailable');
    assert.equal(launches.length, 1);
    assert.equal(inhibitor.release().state, 'idle');
  }
});

test('release cancels a deferred renewal', () => {
  const { inhibitor, launches } = fixture();
  inhibitor.hold(at + 10_000, 'first');
  launches[0].child.emit('spawn');
  inhibitor.hold(at + 20_000, 'second');
  inhibitor.release();
  launches[0].child.emit('exit', null, 'SIGKILL');
  assert.equal(inhibitor.status().state, 'idle');
  assert.equal(launches.length, 1);
});
