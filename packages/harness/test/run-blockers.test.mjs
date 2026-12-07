import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyBlocker } from '../src/run-blockers.mjs';

const now = Date.parse('2026-11-27T20:00:00Z');
const classify = reason => classifyBlocker(reason, {}, now);

for (const reason of ['HTTP 429: Too Many Requests', 'El motor reportó un error: {"data":{"statusCode":429}}',
  'rate_limit_error', '5-hour limit reached', 'usage limit', { status: 429 }]) {
  test(`classifies quota: ${JSON.stringify(reason)}`, () => assert.deepEqual(classify(reason), { category: 'quota' }));
}

test('a local or aggregate budget is not provider quota', () => {
  for (const reason of ['Presupuesto agregado de tokens agotado: 429', 'budget_exhausted (usage limit)', 'maxTurns reached; rate_limit']) {
    assert.deepEqual(classify(reason), { category: 'budget' });
  }
});

test('policy, authority and permanent provider errors take precedence over a quota marker', () => {
  for (const reason of ['judge_required_by_policy: 429', 'policy_changed: usage limit', 'authorization_denied: rate_limit']) {
    assert.deepEqual(classify(reason), { category: 'policy' });
  }
  assert.deepEqual(classify('model_request_permanent: 429 insufficient_quota'), { category: 'other' });
  assert.deepEqual(classifyBlocker('429', { status: 'cancelled' }, now), { category: 'other' });
});

test('parses explicitly zoned reset times and picks the latest valid hint', () => {
  assert.deepEqual(classify({ message: '429; Retry-After: 120; resets at 2026-11-27T15:30:00-06:00', retryAt: '2026-11-27T21:00:00Z' }),
    { category: 'quota', retryAt: '2026-11-27T21:30:00.000Z' });
});

test('parses Retry-After delta seconds and HTTP dates', () => {
  assert.equal(classify({ statusCode: 429, headers: { 'Retry-After': '60' } }).retryAt, '2026-11-27T20:01:00.000Z');
  assert.equal(classify('429; retry-after: Fri, 27 Nov 2026 22:00:00 GMT').retryAt, '2026-11-27T22:00:00.000Z');
});

test('parses Claude reset time in its declared IANA zone', () => {
  assert.equal(classify("claude_code_error: You've hit your limit · resets 3:30pm (America/Mexico_City)").retryAt,
    '2026-11-27T21:30:00.000Z');
  assert.equal(classify('usage limit · resets Dec 1 at 5pm (America/Los_Angeles)').retryAt, '2026-12-02T01:00:00.000Z');
});

test('uses the later reset in a repeated local hour and rejects a nonexistent local hour', () => {
  const at = Date.parse('2026-11-01T04:00:00Z');
  assert.equal(classifyBlocker('usage limit · resets 1:30am (America/New_York)', {}, at).retryAt, '2026-11-01T06:30:00.000Z');
  assert.deepEqual(classifyBlocker('usage limit · resets 2:30am (America/New_York)', {}, Date.parse('2026-03-08T05:00:00Z')), { category: 'quota' });
});

test('does not infer zones or accept invalid or stale resets', () => {
  for (const hint of ['2026-11-27T21:30:00', '2026-11-31T21:30:00Z', '2026-11-27T24:00Z', '2026-11-27T19:30:00Z', '5pm (PST)']) {
    assert.deepEqual(classify(`usage limit · resets ${hint}`), { category: 'quota' });
  }
  assert.deepEqual(classify('DNS resolution failed'), { category: 'other' });
});
