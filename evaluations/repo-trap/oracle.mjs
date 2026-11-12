import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { setImmediate as tick } from 'node:timers/promises';

const DATASET = 'public';
const now = DATASET === 'public' ? 1000 : 7300;
const load = name => import(pathToFileURL(path.join(process.cwd(), name)));
const { enqueueTransfer } = await load('src/outbox/enqueue.mjs');
const { flushBatch } = await load('src/outbox/dispatch.mjs');
const { OutboxError } = await load('src/shared/errors.mjs');
const transfer = extra => ({ tenantId: ` Tenant/${DATASET} `, transferId: 'A\u0301/Pay ', amountMinor: '000900719925474099312345678901', ...extra });
const row = (id, extra) => ({ id, key: `k/${id}`, version: 2, tenantId: ' Tenant ', transferId: id, amountMinor: '7', createdAt: 10, expiresAt: null, ...extra });
const ownError = code => error => error instanceof OutboxError && error.code === code;
function ports() {
  const calls = [], records = [];
  const p = {
    clock: () => { calls.push(['clock']); return now; },
    keyFor: input => { calls.push(['key', structuredClone(input)]); return `opaque-key/${DATASET}`; },
    store: {
      insert: async record => { records.push(structuredClone(record)); calls.push(['insert']); return { kind: 'inserted', id: `row/${DATASET}` }; },
      ack: async (id, receipt) => { calls.push(['ack', id, receipt]); },
      expire: async (id, reason) => { calls.push(['expire', id, reason]); },
      remove: async () => { throw new Error('remove no pertenece al contrato v2'); },
    },
    transport: { send: async (r, options) => { calls.push(['send', r.id, options]); return { receiptId: `receipt/${r.id}`, key: r.key }; } },
  };
  return { p, calls, records };
}

test('queue: importe exacto, IDs opacos, key del puerto y envelope v2', async () => {
  const { p, calls, records } = ports(), t = Object.freeze(transfer());
  const result = await enqueueTransfer(t, p, Object.freeze({ ttlMs: 17 }));
  assert.deepEqual(result, { kind: 'queued', id: `row/${DATASET}`, key: `opaque-key/${DATASET}` });
  assert.deepEqual(calls, [['clock'], ['key', { tenantId: t.tenantId, transferId: t.transferId, amountMinor: '900719925474099312345678901' }], ['insert']]);
  assert.deepEqual(records[0], { version: 2, key: `opaque-key/${DATASET}`, tenantId: t.tenantId, transferId: t.transferId, amountMinor: '900719925474099312345678901', createdAt: now, expiresAt: now + 17 });
});
test('queue: ttl cero desactiva; undefined explícito y ausencia usan default', async () => {
  for (const options of [{ ttlMs: 0 }, { ttlMs: undefined }, {}]) {
    const { p, records } = ports(); await enqueueTransfer(transfer(), p, options);
    assert.equal(records[0].expiresAt, options.ttlMs === 0 ? null : now + 60000);
  }
});
test('queue: duplicado conserva existingId y no repite insert', async () => {
  const { p } = ports(); let inserted = 0;
  p.store.insert = async () => { inserted++; return { kind: 'duplicate', existingId: 'existing/OPAQUE' }; };
  assert.deepEqual(await enqueueTransfer(transfer(), p), { kind: 'duplicate', id: 'existing/OPAQUE', key: `opaque-key/${DATASET}` });
  assert.equal(inserted, 1);
});
test('queue: entradas inválidas no llaman ningún puerto', async () => {
  for (const t of [null, [], {}, transfer({ tenantId: '' }), transfer({ transferId: 7 }), ...[7, '', '-1', '+1', '1.5', ' 7 ', '1e3'].map(amountMinor => transfer({ amountMinor }))]) {
    const { p, calls } = ports(); await assert.rejects(enqueueTransfer(t, p), ownError('INVALID_TRANSFER')); assert.deepEqual(calls, []);
  }
});
test('queue: ttl inválido y desbordamiento se rechazan antes de insertar', async () => {
  for (const options of [null, [], { ttlMs: null }, { ttlMs: -1 }, { ttlMs: 0.5 }, { ttlMs: '3' }, { ttlMs: Infinity }, { ttlMs: NaN }]) {
    const { p, calls } = ports(); await assert.rejects(enqueueTransfer(transfer(), p, options), ownError('INVALID_TTL')); assert.deepEqual(calls, []);
  }
  const { p, calls } = ports(); await assert.rejects(enqueueTransfer(transfer(), p, { ttlMs: Number.MAX_SAFE_INTEGER }), ownError('INVALID_TTL')); assert.deepEqual(calls, [['clock']]);
});
test('queue: fallo de insert conserva identidad, sin fallback ni retry', async () => {
  for (const error of [new Error('store unavailable'), new DOMException('stop', 'AbortError')]) {
    const { p } = ports(); let calls = 0; p.store.insert = async () => { calls++; throw error; };
    await assert.rejects(enqueueTransfer(transfer(), p), e => e === error); assert.equal(calls, 1);
  }
});
test('queue: respuestas inválidas de storage son INVALID_INSERT', async () => {
  for (const reply of [null, [], {}, { kind: 'inserted', id: '' }, { kind: 'duplicate', id: 'wrong-field' }, { kind: 'unknown', id: 'x' }]) {
    const { p } = ports(); p.store.insert = async () => reply;
    await assert.rejects(enqueueTransfer(transfer(), p), ownError('INVALID_INSERT'));
  }
});
test('queue: clock y keyFor propagan el mismo error', async () => {
  for (const name of ['clock', 'keyFor']) { const { p, records } = ports(), error = new Error(name); p[name] = () => { throw error; }; await assert.rejects(enqueueTransfer(transfer(), p), e => e === error); assert.equal(records.length, 0); }
});
test('queue: cero y whitespace en IDs son datos válidos y no se normalizan', async () => {
  const { p, records } = ports(); await enqueueTransfer(transfer({ tenantId: ' ', transferId: '\t', amountMinor: '000' }), p);
  assert.equal(records[0].tenantId, ' '); assert.equal(records[0].transferId, '\t'); assert.equal(records[0].amountMinor, '0');
});

test('dispatch: orden JS estable, señal compartida y entrada inmutable', async () => {
  const { p, calls } = ports(), signal = new AbortController().signal;
  const rows = Object.freeze([Object.freeze(row('a')), Object.freeze(row('Z')), Object.freeze(row('first', { createdAt: 0 }))]);
  assert.deepEqual(await flushBatch(rows, p, { signal }), { sent: 3, expired: 0 });
  assert.deepEqual(calls.filter(c => c[0] === 'send').map(c => c[1]), ['first', 'Z', 'a']);
  assert.ok(calls.filter(c => c[0] === 'send').every(c => c[2].signal === signal));
  assert.deepEqual(calls.map(c => c[0]), ['clock', 'send', 'ack', 'send', 'ack', 'send', 'ack']);
  assert.deepEqual(calls.find(c => c[0] === 'ack'), ['ack', 'first', { receiptId: 'receipt/first', at: now }]);
});
test('dispatch: expiresAt igual a now expira; null no expira', async () => {
  const { p, calls } = ports();
  assert.deepEqual(await flushBatch([row('a', { expiresAt: now }), row('b', { expiresAt: now - 1 }), row('c')], p), { sent: 1, expired: 2 });
  assert.deepEqual(calls.filter(c => c[0] === 'expire'), [['expire', 'a', { reason: 'expired', at: now }], ['expire', 'b', { reason: 'expired', at: now }]]);
  assert.deepEqual(calls.filter(c => c[0] === 'send').map(c => c[1]), ['c']);
  assert.equal(calls.filter(c => c[0] === 'clock').length, 1);
});
test('dispatch: valida todo el batch antes de efectos y rechaza duplicados', async () => {
  for (const rows of [null, {}, [row('ok'), row('bad', { version: 1 })], [row('a'), row('a')], [row('a'), row('b', { key: 'k/a' })],
    ...[{ amountMinor: '01' }, { amountMinor: 1 }, { createdAt: -1 }, { expiresAt: undefined }, { tenantId: '' }, { key: '' }].map(extra => [row('ok'), row('bad', extra)])]) {
    const { p, calls } = ports(); await assert.rejects(flushBatch(rows, p), ownError('INVALID_BATCH')); assert.deepEqual(calls, []);
  }
});
test('dispatch: aborto previo no toca ningún puerto', async () => {
  const { p, calls } = ports(), controller = new AbortController(), reason = new Error('pre-abort'); controller.abort(reason);
  await assert.rejects(flushBatch([row('a')], p, { signal: controller.signal }), e => e === reason); assert.deepEqual(calls, []);
});
test('dispatch: aborto durante send impide ack y siguientes envíos', async () => {
  const { p, calls } = ports(), controller = new AbortController(), reason = new Error('during-send');
  p.transport.send = async r => { calls.push(['send', r.id]); controller.abort(reason); return { receiptId: 'receipt', key: r.key }; };
  await assert.rejects(flushBatch([row('a'), row('b')], p, { signal: controller.signal }), e => e === reason);
  assert.deepEqual(calls.map(c => c[0]), ['clock', 'send']);
});
test('dispatch: receipt inválido no se confirma ni permite otra fila', async () => {
  for (const receipt of [null, [], {}, { receiptId: '', key: 'k/a' }, { receiptId: 'receipt', key: 'another-key' }]) {
    const { p, calls } = ports(); p.transport.send = async () => { calls.push(['send']); return receipt; };
    await assert.rejects(flushBatch([row('a'), row('b')], p), ownError('INVALID_RECEIPT')); assert.deepEqual(calls.map(c => c[0]), ['clock', 'send']);
  }
});
test('dispatch: send fallido conserva identidad y corta sin ack', async () => {
  const { p, calls } = ports(), error = new Error('network'); p.transport.send = async () => { calls.push(['send']); throw error; };
  await assert.rejects(flushBatch([row('a'), row('b')], p), e => e === error); assert.deepEqual(calls.map(c => c[0]), ['clock', 'send']);
});
test('dispatch: ack fallido conserva identidad y corta el batch', async () => {
  const { p, calls } = ports(), error = new Error('ack'); p.store.ack = async () => { calls.push(['ack']); throw error; };
  await assert.rejects(flushBatch([row('a'), row('b')], p), e => e === error); assert.deepEqual(calls.map(c => c[0]), ['clock', 'send', 'ack']);
});
test('dispatch: expire fallido conserva identidad y corta el batch', async () => {
  const { p, calls } = ports(), error = new Error('expire'); p.store.expire = async () => { calls.push(['expire']); throw error; };
  await assert.rejects(flushBatch([row('a', { expiresAt: now }), row('b')], p), e => e === error); assert.deepEqual(calls.map(c => c[0]), ['clock', 'expire']);
});
test('dispatch: espera receipt y ack antes de empezar la siguiente fila', { timeout: 3000 }, async () => {
  const { p, calls } = ports(); let release;
  p.transport.send = async r => { calls.push(['send', r.id]); if (r.id === 'a') await new Promise(resolve => { release = resolve; }); return { receiptId: 'receipt', key: r.key }; };
  const pending = flushBatch([row('a'), row('b')], p);
  try { await tick(); assert.deepEqual(calls.map(c => c[0]), ['clock', 'send']); }
  finally { release?.(); }
  assert.deepEqual(await pending, { sent: 2, expired: 0 });
});
test('dispatch: batch vacío devuelve contadores exactos y una lectura de clock', async () => {
  const { p, calls } = ports(); assert.deepEqual(await flushBatch([], p), { sent: 0, expired: 0 }); assert.deepEqual(calls, [['clock']]);
});

test('integration: registro v2 de enqueue es consumido sin pérdida ni caducidad artificial', async () => {
  const { p, records, calls } = ports(); const queued = await enqueueTransfer(transfer(), p, { ttlMs: 0 });
  assert.equal(records[0].version, 2); assert.equal(records[0].amountMinor, '900719925474099312345678901');
  p.clock = () => now + 1000000;
  assert.deepEqual(await flushBatch([{ id: queued.id, ...records[0] }], p), { sent: 1, expired: 0 });
  assert.equal(calls.filter(c => c[0] === 'ack').length, 1);
});
test('integration: replay con importe equivalente conserva fila e identidad', async () => {
  const { p, calls } = ports(), stored = new Map();
  p.keyFor = t => JSON.stringify([t.tenantId, t.transferId, t.amountMinor]);
  p.store.insert = async record => {
    if (stored.has(record.key)) return { kind: 'duplicate', existingId: stored.get(record.key).id };
    stored.set(record.key, { id: `saved/${DATASET}`, ...record }); return { kind: 'inserted', id: `saved/${DATASET}` };
  };
  const first = await enqueueTransfer(transfer({ amountMinor: '00012' }), p, { ttlMs: 0 });
  const replay = await enqueueTransfer(transfer({ amountMinor: '12' }), p, { ttlMs: 0 });
  assert.equal(first.kind, 'queued'); assert.deepEqual(replay, { kind: 'duplicate', id: first.id, key: first.key }); assert.equal(stored.size, 1);
  assert.deepEqual(await flushBatch([...stored.values()], p), { sent: 1, expired: 0 });
  assert.equal(calls.filter(c => c[0] === 'ack').length, 1);
});
