import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCodeRecords, codexRecords, codexQuota, claudeRecords, claudeLimitHits } from '../src/ledger-sources.mjs';

const timestamp = '2026-05-12T12:00:00.000Z';
const day = (() => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
})();

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'ledger-sources-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function jsonl(directory, filename, lines) {
  const target = path.join(directory, filename);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, lines.map(line => typeof line === 'string' ? line : JSON.stringify(line)).join('\n') + '\n');
  return target;
}

async function openCodeFixture(t) {
  const directory = await fixture(t);
  const filename = path.join(directory, 'opencode.db');
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT, time_created INTEGER,
        model TEXT, time_compacting INTEGER, tokens_input INTEGER, tokens_cache_read INTEGER,
        tokens_cache_write INTEGER, tokens_output INTEGER, tokens_reasoning INTEGER, cost REAL);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);
      CREATE TABLE part (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);
    `);
    const session = db.prepare('INSERT INTO session VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const [id, parent] of [['main', null], ['child', 'main'], ['grandchild', 'child'], ['other', null]]) {
      session.run(id, parent, '/project', Date.parse(timestamp), JSON.stringify({ providerID: 'provider', id: 'model' }),
        id === 'main' ? 1 : null, 11, 23, 7, 13, 5, id === 'main' ? 0 : null);
    }
    const message = db.prepare('INSERT INTO message VALUES (?, ?, ?)');
    message.run('m1', 'main', JSON.stringify({ role: 'assistant', tokens: { input: 8, cache: { read: 20, write: 2 } } }));
    message.run('m2', 'main', JSON.stringify({ role: 'assistant', tokens: { input: 3 } }));
    message.run('m3', 'main', JSON.stringify({ role: 'user' }));
    message.run('m4', 'main', '{broken');
    const part = db.prepare('INSERT INTO part VALUES (?, ?, ?)');
    part.run('p1', 'main', JSON.stringify({ type: 'tool', tool: 'Read', state: { output: 'á' } }));
    part.run('p2', 'main', JSON.stringify({ type: 'tool', tool: 'Read', state: { output: 'abc' } }));
    part.run('p3', 'main', JSON.stringify({ type: 'text', text: 'ignored' }));
  } finally { db.close(); }
  return { directory, filename };
}

test('OpenCode maps session counters, model, message calls and UTF-8 tool bytes; preserves reported zero cost', async t => {
  const { directory, filename } = await openCodeFixture(t);
  const original = await readFile(filename);
  const files = await readdir(directory);
  const records = await openCodeRecords(filename);
  const main = records.find(item => item.sessionId === 'main');
  assert.deepEqual(main, {
    source: 'opencode', sessionId: 'main', parentId: null, kind: 'main', project: '/project',
    model: 'provider/model', effort: null, startedAt: timestamp, day, calls: 2,
    tokens: { input: 11, cacheRead: 23, cacheWrite: 7, output: 13, reasoning: 5 },
    maxContext: 30, compacted: true, outcome: null, durationMs: null,
    tools: { Read: { calls: 2, outputBytes: 5 } }, imageReads: 0, cost: 0,
  });
  const child = records.find(item => item.sessionId === 'child');
  assert.equal(child.parentId, 'main');
  assert.equal(child.kind, 'subagent');
  assert.equal(child.compacted, null);
  assert.equal(child.cost, null);
  assert.deepEqual(await readFile(filename), original);
  assert.deepEqual(await readdir(directory), files);
});

test('OpenCode excludes whole descendant trees by root and filters by local day', async t => {
  const { filename } = await openCodeFixture(t);
  assert.deepEqual((await openCodeRecords(filename, { excludeSessionIds: new Set(['main']) })).map(item => item.sessionId), ['other']);
  assert.equal((await openCodeRecords(filename, { since: day })).length, 4);
  assert.deepEqual(await openCodeRecords(filename, { since: '2099-01-01' }), []);
});

test('OpenCode excludes an exact nested harness session and its descendants without excluding its parent', async t => {
  const { filename } = await openCodeFixture(t);
  const records = await openCodeRecords(filename, { excludeSessionIds: new Set(['child']) });
  assert.deepEqual(records.map(item => item.sessionId), ['main', 'other']);
  assert.equal((await openCodeRecords(filename, { excludeSessionIds: new Set(['chi']) })).length, 4);
});

test('OpenCode excluye un sessionId hijo explícito y sus descendientes, no hermanos ni padre', async t => {
  const { filename } = await openCodeFixture(t);
  assert.deepEqual((await openCodeRecords(filename, { excludeSessionIds: new Set(['child']) })).map(item => item.sessionId), ['main', 'other']);
  const rows = await openCodeRecords(filename, { excludeSessionIds: new Set(['unrelated']) });
  assert.equal(rows.length, 4);
  assert.equal(rows.find(item => item.sessionId === 'other').outcome, null);
  assert.equal(rows.find(item => item.sessionId === 'other').compacted, null);
});

function codexLines(id = 'codex-main', source = 'cli') {
  return [
    { type: 'session_meta', timestamp, payload: { id, cwd: '/codex-project', thread_source: source } },
    '{corrupt json',
    { type: 'turn_context', payload: { model: 'model-one', effort: 'low' } },
    { type: 'token_usage_record', payload: { usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 20, reasoning_output_tokens: 10 } } },
    { type: 'event_msg', payload: { type: 'token_usage_record', usage: { input_tokens: 80, cached_input_tokens: 30, output_tokens: 9, reasoning_output_tokens: 4 } } },
    { type: 'turn_context', payload: { model: 'model-two', reasoning_effort: 'high' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'shell', call_id: 'c1' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: 'é' } },
    { type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', call_id: 'c2' } },
    { type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'c2', output: 'done' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'unknown', output: 'ignore' } },
  ];
}

test('Codex sums per-call usage without renormalizing reasoning, tracks tools and last model/effort', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'nested/main.jsonl', codexLines());
  await writeFile(path.join(directory, 'ignored.txt'), 'not a rollout');
  const [item] = await codexRecords(directory);
  assert.equal(item.sessionId, 'codex-main');
  assert.equal(item.source, 'codex');
  assert.equal(item.project, '/codex-project');
  assert.equal(item.kind, 'main');
  assert.equal(item.startedAt, timestamp);
  assert.equal(item.model, 'openai/model-two');
  assert.equal(item.effort, 'high');
  assert.equal(item.calls, 2);
  assert.deepEqual(item.tokens, { input: 110, cacheRead: 70, cacheWrite: 0, output: 29, reasoning: 14 });
  assert.equal(item.maxContext, 100);
  assert.deepEqual(item.tools, { shell: { calls: 1, outputBytes: 2 }, apply_patch: { calls: 1, outputBytes: 4 } });
  assert.equal(item.cost, null);
  assert.equal(item.compacted, null);
  assert.equal(item.outcome, null);
  assert.equal(item.durationMs, null);
});

test('Codex recognizes object thread sources as subagents and applies since to local day', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'child.jsonl', codexLines('child', { subagent: { thread_spawn: { parent_thread_id: 'parent' } } }));
  const [item] = await codexRecords(directory, { since: day });
  assert.equal(item.kind, 'subagent');
  assert.equal(item.parentId, 'parent');
  assert.deepEqual(await codexRecords(directory, { since: '2099-01-01' }), []);
});

test('Codex uses the session provider or OpenAI default without duplicating model prefixes', async t => {
  const directory = await fixture(t);
  for (const [id, provider, model, expected] of [
    ['default', undefined, 'gpt-6.1-sol', 'openai/gpt-6.1-sol'],
    ['custom', 'azure', 'gpt-6.1-sol', 'azure/gpt-6.1-sol'],
    ['prefixed', 'azure', 'openai/gpt-6.1-sol', 'openai/gpt-6.1-sol'],
  ]) {
    await jsonl(directory, `${id}.jsonl`, [
      { type: 'session_meta', timestamp, payload: { id, model_provider: provider } },
      { type: 'turn_context', payload: { model } },
      { type: 'turn_context', payload: { effort: 'high' } },
    ]);
    const records = await codexRecords(directory);
    assert.equal(records.find(item => item.sessionId === id).model, expected);
  }
});

test('OpenCode preserves already provider-prefixed model IDs', async t => {
  const { filename } = await openCodeFixture(t);
  const db = new DatabaseSync(filename);
  try {
    db.prepare('UPDATE session SET model=? WHERE id=?')
      .run(JSON.stringify({ providerID: 'openai', id: 'openai/gpt-6.1-sol' }), 'main');
  } finally { db.close(); }
  const records = await openCodeRecords(filename);
  assert.equal(records.find(item => item.sessionId === 'main').model, 'openai/gpt-6.1-sol');
});

test('Codex quota selects newest event across files by timestamp and converts reset seconds to ISO', async t => {
  const directory = await fixture(t);
  const quota = (at, used) => ({
    type: 'event_msg', timestamp: at,
    payload: { type: 'token_count', rate_limits: { primary: { used_percent: used, window_minutes: 300, resets_at: 1800000000 }, plan_type: 'pro' } },
  });
  await jsonl(directory, 'a/latest.jsonl', [quota(timestamp, 0)]);
  await jsonl(directory, 'z/older.jsonl', [quota('2026-05-11T12:00:00Z', 90), '{broken', { type: 'event_msg', payload: { type: 'token_count' } }]);
  assert.deepEqual(await codexQuota(directory), {
    usedPercent: 0, windowMinutes: 300, resetsAt: new Date(1800000000000).toISOString(), planType: 'pro', at: timestamp,
  });
});

test('empty or absent source directories produce empty records and no quota', async t => {
  const directory = await fixture(t);
  assert.deepEqual(await codexRecords(directory), []);
  assert.deepEqual(await claudeRecords(path.join(directory, 'missing')), []);
  assert.equal(await codexQuota(directory), null);
});

function claudeLines() {
  const assistant = {
    type: 'assistant', sessionId: 'claude-main', timestamp, cwd: '/claude-project', requestId: 'r1',
    message: { id: 'm1', model: 'claude-one', usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 5 },
      content: [{ type: 'tool_use', id: 'read-1', name: 'Read', input: {} }, { type: 'tool_use', id: 'shell-1', name: 'Bash', input: {} }] },
  };
  return [
    assistant, assistant, '{invalid',
    { type: 'user', message: { content: [
      { type: 'tool_result', tool_use_id: 'read-1', content: [{ type: 'image', source: { type: 'base64', data: 'AA==' } }] },
      { type: 'tool_result', tool_use_id: 'shell-1', content: 'écho' },
    ] } },
    { type: 'assistant', requestId: 'r2', message: { ...assistant.message, model: 'claude-two', content: [], usage: { input_tokens: 2, output_tokens: 3 } } },
    { type: 'assistant', requestId: 'synthetic', message: { id: 'm-synthetic', model: '<synthetic>', usage: { input_tokens: 999 }, content: [{ type: 'tool_use', id: 'ignored', name: 'Ignore' }] } },
  ];
}

test('Claude excludes only exact evidenced session IDs and linked descendants, preserving ambiguous neighbors', async t => {
  const directory = await fixture(t);
  for (const [id, parentSessionId] of [['harness', null], ['child', 'harness'], ['grandchild', 'child'], ['harness-neighbor', null]]) {
    await jsonl(directory, `${id}.jsonl`, [{
      type: 'assistant', sessionId: id, parentSessionId, timestamp, cwd: '/same-workspace',
      message: { id: `m-${id}`, model: 'claude-one', usage: { input_tokens: 10, output_tokens: 2 } },
    }]);
  }
  const records = await claudeRecords(directory, { excludeSessionIds: new Set(['harness']) });
  assert.deepEqual(records.map(item => item.sessionId), ['harness-neighbor']);
  assert.equal(records[0].tokens.input, 10);
  assert.equal(records[0].compacted, null);
  assert.equal(records[0].outcome, null);
  assert.equal((await claudeRecords(directory, { excludeSessionIds: new Set(['har']) })).length, 4);
});

test('OpenCode absence of compaction and outcome evidence remains unknown', async t => {
  const { filename } = await openCodeFixture(t);
  const records = await openCodeRecords(filename);
  const child = records.find(item => item.sessionId === 'child');
  assert.equal(child.compacted, null);
  assert.equal(child.outcome, null);
  assert.equal(records.find(item => item.sessionId === 'main').compacted, true);
});

test('Claude deduplicates by message and request IDs, ignores synthetic usage and attributes image Read results', async t => {
  const directory = await fixture(t);
  const lines = claudeLines();
  const filename = await jsonl(directory, 'main.jsonl', lines);
  const original = await readFile(filename);
  const [item] = await claudeRecords(directory);
  assert.equal(item.source, 'claude');
  assert.equal(item.sessionId, 'claude-main');
  assert.equal(item.project, '/claude-project');
  assert.equal(item.kind, 'main');
  assert.equal(item.calls, 2);
  assert.equal(item.model, 'anthropic/claude-two');
  assert.deepEqual(item.tokens, { input: 12, cacheWrite: 20, cacheRead: 30, output: 8, reasoning: 0 });
  assert.equal(item.maxContext, 60);
  assert.equal(item.imageReads, 1);
  assert.deepEqual(item.tools, {
    Read: { calls: 1, outputBytes: Buffer.byteLength(JSON.stringify(lines[3].message.content[0].content)) },
    Bash: { calls: 1, outputBytes: 5 },
  });
  assert.deepEqual(await readFile(filename), original);
});

test('Claude sums thinking details once per call, defaults missing details to zero and preserves output', async t => {
  const directory = await fixture(t);
  const assistant = (id, usage) => ({
    type: 'assistant', timestamp, sessionId: 'thinking', requestId: id,
    message: { id, model: 'anthropic/claude-sonnet', usage },
  });
  const first = assistant('first', { output_tokens: 20, output_tokens_details: { thinking_tokens: 12 } });
  await jsonl(directory, 'thinking.jsonl', [
    first, first,
    assistant('second', { output_tokens: 10, output_tokens_details: { thinking_tokens: 4 } }),
    assistant('third', { output_tokens: 3 }),
    assistant('fourth', { output_tokens: 2, output_tokens_details: {} }),
  ]);
  const [item] = await claudeRecords(directory);
  assert.equal(item.model, 'anthropic/claude-sonnet');
  assert.equal(item.calls, 4);
  assert.equal(item.tokens.reasoning, 16);
  assert.equal(item.tokens.output, 35);
});

const claudeMessage = (content, usage, extra = {}, id = 'split') => ({
  type: 'assistant', timestamp, sessionId: 'split-session', requestId: 'req-split',
  message: { id, model: 'claude-split', content, ...(usage ? { usage } : {}) }, ...extra,
});
const toolUse = (id, name) => ({ type: 'tool_use', id, name, input: {} });
const result = (id, content) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });

test('Claude counts tools in later fragments of a split message without duplicating usage or results', async t => {
  const directory = await fixture(t);
  const usage = { input_tokens: 10, output_tokens: 4 };
  await jsonl(directory, 'split.jsonl', [
    claudeMessage([{ type: 'thinking', thinking: 'x' }], usage),
    claudeMessage([{ type: 'text', text: 'hi' }], usage),
    claudeMessage([toolUse('b1', 'Bash')], usage),
    claudeMessage([toolUse('b1', 'Bash'), toolUse('a1', 'Agent')], usage),
    claudeMessage([toolUse('a1', 'Agent')], usage),
    result('b1', 'ok'), result('b1', 'ok'), result('a1', 'done'), result('a1', 'done'),
  ]);
  const [item] = await claudeRecords(directory);
  assert.equal(item.calls, 1);
  assert.deepEqual(item.tokens, { input: 10, cacheWrite: 0, cacheRead: 0, output: 4, reasoning: 0 });
  assert.deepEqual(item.tools, { Bash: { calls: 1, outputBytes: 2 }, Agent: { calls: 1, outputBytes: 4 } });
});

test('Claude counts usage once when the first fragment lacks it and a later one carries it', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'late.jsonl', [
    claudeMessage([{ type: 'text', text: 'a' }], null),
    claudeMessage([toolUse('b1', 'Bash')], { input_tokens: 7, output_tokens: 2 }),
    claudeMessage([toolUse('b2', 'Bash')], { input_tokens: 7, output_tokens: 9 }),
  ]);
  const [item] = await claudeRecords(directory);
  assert.equal(item.calls, 1);
  assert.deepEqual(item.tokens, { input: 7, cacheWrite: 0, cacheRead: 0, output: 2, reasoning: 0 });
  assert.equal(item.tools.Bash.calls, 2);
});

test('Claude tools without IDs collapse only exact repeats within one message and never infer outcome', async t => {
  const directory = await fixture(t);
  const anonymous = { type: 'tool_use', name: 'Bash', input: { command: 'ls' } };
  await jsonl(directory, 'anon.jsonl', [
    claudeMessage([anonymous], { input_tokens: 1 }),
    claudeMessage([anonymous], { input_tokens: 1 }),
    claudeMessage([anonymous], { input_tokens: 1 }, { requestId: 'other' }, 'other'),
  ]);
  const [item] = await claudeRecords(directory);
  assert.equal(item.tools.Bash.calls, 2);
  assert.equal(item.outcome, null);
});

test('Claude tolerates prototype tool names, null blocks and corrupt lines', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'proto.jsonl', [
    '{corrupt',
    claudeMessage([null, toolUse('p1', '__proto__'), toolUse('p2', 'constructor')], { input_tokens: 1 }),
    { type: 'user', message: { content: [null, { type: 'tool_result', tool_use_id: 'p1', content: 'abc' }] } },
  ]);
  const [item] = await claudeRecords(directory);
  assert.equal(Object.getPrototypeOf(item.tools), Object.prototype);
  assert.equal(item.tools.__proto__.calls, 1);
  assert.equal(item.tools.__proto__.outputBytes, 3);
  assert.equal(item.tools.constructor.calls, 1);
});

test('Claude recognizes subagent paths and sidechains and filters records by local day', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'project/subagents/child.jsonl', claudeLines());
  const sidechain = claudeLines();
  sidechain[0] = { ...sidechain[0], sessionId: 'sidechain', isSidechain: true, parentSessionId: 'parent' };
  await jsonl(directory, 'sidechain.jsonl', sidechain);
  const records = await claudeRecords(directory, { since: day });
  assert.equal(records.length, 2);
  assert.ok(records.every(item => item.kind === 'subagent'));
  assert.equal(records.find(item => item.sessionId === 'sidechain').parentId, 'parent');
  assert.deepEqual(await claudeRecords(directory, { since: '2099-01-01' }), []);
});

test('claudeLimitHits counts limit notices once per message and filters by day', async t => {
  const directory = await fixture(t);
  const notice = (uuid, text, ts = timestamp, extra = { isApiErrorMessage: true }) => ({ type: 'assistant', uuid, sessionId: 's', timestamp: ts, ...extra, message: { content: [{ type: 'text', text }] } });
  await jsonl(directory, 'a.jsonl', [
    notice('1', "You've hit your 5-hour limit · resets 3pm"), notice('1', "You've hit your 5-hour limit · resets 3pm"),
    notice('2', "You've hit your weekly limit · resets Mon"), notice('3', 'unrelated limit text'),
    notice('4', "You've hit your session limit", '2020-01-01T12:00:00.000Z'), '{broken',
    notice('5', "You've hit your 5-hour limit (talking about it)", timestamp, {}),
    notice('6', "You've hit your limit\nsecond line", timestamp, { error: 'rate_limit', quotaLimits: { rateLimitType: 'seven_day_opus', resetsAt: 1800000000 } }),
    notice('7', "You've hit your limit", timestamp, { error: 'rate_limit', quotaLimits: { rateLimitType: 'five_hour' } }),
  ]);
  const hits = await claudeLimitHits(directory, { since: day });
  assert.deepEqual(hits.map(hit => hit.class), ['5-hour', 'weekly', 'weekly', '5-hour']);
  assert.equal(hits[0].text, "You've hit your 5-hour limit · resets 3pm");
  assert.equal(hits[0].resetsAt, null);
  assert.equal(hits[2].text, "You've hit your limit");
  assert.equal(hits[2].resetsAt, '2027-01-15T08:00:00.000Z');
  assert.equal((await claudeLimitHits(directory)).length, 5);
  assert.deepEqual(await claudeLimitHits(path.join(directory, 'absent')), []);
});

test('claudeLimitHits ignores assistant prose and truncates the first line to 160 characters', async t => {
  const directory = await fixture(t);
  const line = (uuid, text, extra) => ({ type: 'assistant', uuid, sessionId: 's', timestamp, ...extra, message: { content: [{ type: 'text', text }] } });
  await jsonl(directory, 'b.jsonl', [
    line('1', "You've hit your 5-hour limit, explained by the assistant", {}),
    line('2', `You've hit your limit ${'x'.repeat(300)}\nsegunda`, { error: 'rate_limit', quotaLimits: { rateLimitType: 'custom_kind' } }),
  ]);
  const hits = await claudeLimitHits(directory);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].class, 'custom_kind');
  assert.equal(hits[0].text.length, 160);
  assert.ok(!hits[0].text.includes('\n'));
});

test('Claude metadata preambles do not hide the session identity or start date', async t => {
  const directory = await fixture(t);
  await jsonl(directory, 'transcript.jsonl', [{ type: 'file-history-snapshot', snapshot: {} }, ...claudeLines()]);
  const [item] = await claudeRecords(directory, { since: day });
  assert.equal(item.sessionId, 'claude-main');
  assert.equal(item.startedAt, timestamp);
  assert.equal(item.day, day);
  assert.equal(item.calls, 2);
});
