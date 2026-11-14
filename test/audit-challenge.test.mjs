import test from 'node:test';
import assert from 'node:assert/strict';
import { skillsDelivered, validateRating } from '../scripts/audit-challenge.mjs';

function fixture() {
  const expected = ['card', 'memory'].map((id, i) => ({ ref: { scope: 'project:fixture', id, version: '1.2.3', sha256: String(i).repeat(64) }, body: `Reviewed body ${id}\n` }));
  const record = {
    references: expected.map(e => ({ ref: { ...e.ref }, description: 'publish wrapper' })),
    initialSkills: { required: expected.map(e => ({ ...structuredClone(e), status: 'loaded' })) },
    delivery: { loaded: expected.map(e => ({ ...structuredClone(e), status: 'loaded', delivered: true })), references: expected.map(e => ({ ...e.ref })) },
  };
  return { expected, record };
}

test('both exact bodies and publication wrappers establish delivery; flat refs also work', () => {
  const { expected, record } = fixture();
  assert.equal(skillsDelivered(record, expected), true);
  record.references = record.references.map(r => r.ref);
  assert.equal(skillsDelivered(record, expected), true);
});

const mutations = {
  'missing published skill': r => r.references.pop(),
  'missing required skill': r => r.initialSkills.required.pop(),
  'missing loaded skill': r => r.delivery.loaded.pop(),
  'missing delivery reference': r => r.delivery.references.pop(),
  'false delivered': r => { r.delivery.loaded[0].delivered = false; },
  'truthy nonboolean delivered': r => { r.delivery.loaded[0].delivered = 'true'; },
  'different version': r => { r.references[0].ref.version = '2.0.0'; },
  'different sha': r => { r.delivery.loaded[0].ref.sha256 = 'x'.repeat(64); },
  'different scope': r => { r.initialSkills.required[0].ref.scope = 'project:other'; },
  'absent initial body': r => { delete r.initialSkills.required[0].body; },
  'empty initial body': r => { r.initialSkills.required[0].body = ''; },
  'absent delivery body': r => { delete r.delivery.loaded[0].body; },
  'discrepant delivery body': r => { r.delivery.loaded[0].body += 'changed'; },
  'same forged body in both records': r => { r.initialSkills.required[0].body = r.delivery.loaded[0].body = 'forged'; },
  'not loaded': r => { r.initialSkills.required[0].status = 'already_loaded'; },
  'duplicate skill': r => { r.references[1] = structuredClone(r.references[0]); },
};
for (const [name, mutate] of Object.entries(mutations)) test(`rejects ${name}`, () => {
  const { expected, record } = fixture(); mutate(record);
  assert.equal(skillsDelivered(record, expected), false);
});

function ratingFixture() {
  const receipt = { id: 'example', name: 'clear', arm: 'native', repetition: 0, reviewText: 'Exact evidence.' };
  const row = { id: 'example', case: 'clear', arm: 'native', repetition: 0, semanticEvaluable: true, score: 6,
    criteria: Array.from({ length: 6 }, (_, i) => ({ criterion: i + 1, pass: true, quote: 'Exact evidence.', reason: 'Manual judgement.' })) };
  return { receipt, row };
}
test('validates exact quotations and recorded sums without judging semantics', () => {
  const { receipt, row } = ratingFixture();
  assert.equal(validateRating(row, receipt), row);
});
test('rejects nonexistent quote', () => {
  const { receipt, row } = ratingFixture(); row.criteria[2].quote = 'Invented evidence';
  assert.throws(() => validateRating(row, receipt), /quote absent/);
});
test('rejects incorrect sum', () => {
  const { receipt, row } = ratingFixture(); row.score = 5;
  assert.throws(() => validateRating(row, receipt), /score must sum passes/);
});
test('rejects duplicate criteria and receipt identity mismatch', () => {
  const { receipt, row } = ratingFixture(); row.criteria[5].criterion = 1;
  assert.throws(() => validateRating(row, receipt));
  const other = ratingFixture(); other.row.arm = 'harness-skills';
  assert.throws(() => validateRating(other.row, other.receipt));
});
test('startup failure has six false criteria, null quotes and separate evaluability', () => {
  const { receipt, row } = ratingFixture(); receipt.reviewText = null;
  row.semanticEvaluable = false; row.score = 0;
  for (const c of row.criteria) { c.pass = false; c.quote = null; }
  assert.equal(validateRating(row, receipt), row);
  row.criteria[0].pass = true;
  assert.throws(() => validateRating(row, receipt));
});
