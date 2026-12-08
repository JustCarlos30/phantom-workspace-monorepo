import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { board, classifyBlock, renderBoard } from '../src/board.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const at = '2026-11-10T12:00:00.000Z';
const task = (id, maxTokens, status = 'completed', extra = {}) => ({ id, status, contract: { budget: { maxTokens } }, ...extra });
const run = (id, taskId, extra = {}) => ({ id, taskId, status: 'completed', startedAt: at, workspace: '/w', ...extra });

test('classifyBlock covers every cause and unwraps prefixes', () => {
  const cases = {
    provider: ["You've hit your 5-hour limit", 'weekly limit reached', 'session limit', 'rate_limit', 'OpenCode GET /x 500', 'claude_code_error'],
    budget: ['Presupuesto de tokens agotado'],
    judge: ['judge_rejected: x', 'judge_failed', 'judge_invalid_verdict'],
    contract: ['PHANTOM_GATE_REFUSED', 'Check inicial no ejecutable', 'regresión previa', 'unauthorized_request'],
    work: ['Verificación fallida', 'No hay un cambio atribuible', 'la verificación conjunta falló'],
    interrupted: ['recovery abandonado', 'controlador perdido', 'Controlador interrumpido; efectos observados sin repetir acciones', 'Workspace desaparecido; sin evidencia observable'],
    unknown: ['otra cosa', undefined],
  };
  for (const [cause, reasons] of Object.entries(cases)) for (const reason of reasons) assert.equal(classifyBlock(reason), cause, String(reason));
  const added = {
    contract: ['no acreditan pruebas suficientes', 'comprobaciones iniciales modificaron x', 'checks modificaron el artefacto', 'git_dirty'],
    judge: ['judge_required', 'judge_rejected: fetch failed', 'judge_failed OpenCode POST /x'],
    provider: ['El motor reportó un error', 'OpenCode POST /session 500', 'fetch failed'],
    harness: ['EISDIR: illegal operation', 'El verificador no terminó de forma controlada', 'process_guard'],
    unknown: ['', null],
  };
  for (const [cause, reasons] of Object.entries(added)) for (const reason of reasons) assert.equal(classifyBlock(reason), cause, String(reason));
  assert.equal(classifyBlock('Hijo a: Presupuesto de tokens agotado'), 'budget');
  assert.equal(classifyBlock('continue-independent: step (failed: judge_rejected)'), 'judge');
});

test('budget: ratio, median, over 0.8 and missing data is not zero', () => {
  const tasks = [task('a', 100), task('b', 100), task('c', 100), task('d', 100)];
  const runs = [run('r1', 'a', { tokensSpent: 50 }), run('r2', 'a', { tokensSpent: 40 }), run('r3', 'b', { tokensSpent: 10 }),
    run('r4', 'c', {}), run('r5', 'd', { tokensSpent: null })];
  const { budget } = board({ tasks, runs, since: '2026-11-01' });
  assert.equal(budget.tasks.find(item => item.taskId === 'a').ratio, 0.9);
  assert.equal(budget.tasks.find(item => item.taskId === 'c').spent, null);
  assert.deepEqual(budget.aggregate, { tasks: 4, medianRatio: 0.5, over80: 1, noData: 2 });
});

test('blocks group failed and blocked runs by cause with tokens', () => {
  const runs = [run('r1', 't', { status: 'failed', reason: 'Verificación fallida', tokensSpent: 10 }),
    run('r2', 't', { status: 'blocked', reason: 'Hijo x: Verificación fallida' }), run('r3', 't', { status: 'completed', reason: 'Verificación fallida' })];
  const { blocks } = board({ tasks: [task('t', 100)], runs, since: '2026-11-01' });
  assert.equal(blocks.total, 2);
  assert.deepEqual(blocks.causes.work, { runs: 2, tokens: 10, unknownTokens: 1, runIds: ['r1', 'r2'] });
});

test('blocks: tokens is null when no run of the cause has known tokens', () => {
  const runs = [run('r1', 't', { status: 'failed', reason: 'judge_rejected' }), run('r2', 't', { status: 'failed', reason: 'judge_failed', tokensSpent: 0 })];
  const more = [run('r3', 't', { status: 'failed', reason: 'git_dirty' })];
  const { blocks } = board({ tasks: [task('t', 100)], runs: [...runs, ...more], since: '2026-11-01' });
  assert.equal(blocks.causes.judge.tokens, 0);
  assert.equal(blocks.causes.contract.tokens, null);
  assert.match(renderBoard({ budget: null, phases: null, objectives: null, limits: null, blocks }), /contract: 1 runs, n\/d tokens \(\+1 sin dato\)/);
});

test('limits: claude classes carry resetsAt and active against an injectable now', () => {
  const hits = [{ class: '5-hour', at: '2026-11-12T00:00:00.000Z', text: 'a', resetsAt: '2026-11-12T05:00:00.000Z' },
    { class: 'weekly', at: '2026-11-12T00:00:00.000Z', text: 'b', resetsAt: null }];
  const input = { tasks: [task('t', 1)], runs: [], since: '2026-11-01', claudeHits: hits };
  const early = board({ ...input, now: Date.parse('2026-11-12T01:00:00.000Z') }).limits.claude.classes;
  assert.equal(early['5-hour'].active, true);
  assert.equal(early['5-hour'].resetsAt, '2026-11-12T05:00:00.000Z');
  assert.equal(early.weekly.active, null);
  assert.equal(board({ ...input, now: Date.parse('2026-11-12T06:00:00.000Z') }).limits.claude.classes['5-hour'].active, false);
});

test('blocks: a cause with known tokens sums them and keeps unknownTokens', () => {
  const runs = [run('r1', 't', { status: 'failed', reason: 'git_dirty', tokensSpent: 5 }), run('r2', 't', { status: 'failed', reason: 'git_dirty', tokensSpent: 7 }),
    run('r3', 't', { status: 'failed', reason: 'git_dirty' })];
  const { blocks } = board({ tasks: [task('t', 100)], runs, since: '2026-11-01' });
  assert.deepEqual(blocks.causes.contract, { runs: 3, tokens: 12, unknownTokens: 1, runIds: ['r1', 'r2', 'r3'] });
});

test('phases collapse agent_round_N and verification_N; runs without timings are reported', () => {
  const phases = names => ({ phases: names.map(([name, durationMs]) => ({ name, durationMs })) });
  const runs = [run('r1', 't', { timings: phases([['agent_round_1', 10], ['agent_round_2', 30], ['verification_1', 5], ['preparation', 2]]) }),
    run('r2', 't', { timings: phases([['agent_round_1', 20]]) }), run('r3', 't')];
  const { phases: result } = board({ tasks: [task('t', 1)], runs, since: '2026-11-01' });
  assert.deepEqual(result.byName.agent, { count: 3, totalMs: 60, medianMs: 20 });
  assert.equal(result.byName.verification.totalMs, 5);
  assert.equal(result.runsWithoutTimings, 1);
});

test('objectives: attempts, retries and tokens in achieved and never-achieved goals', () => {
  const tasks = [task('ok1', 1, 'completed'), task('ok2', 1, 'completed'), task('bad', 1, 'failed')];
  const runs = [run('a', 'ok1', { tokensSpent: 100 }), run('b', 'ok2', { tokensSpent: 50 }), run('c', 'ok2', { tokensSpent: 150 }), run('d', 'bad', { tokensSpent: 70 })];
  const { objectives } = board({ tasks, runs, since: '2026-11-01' });
  assert.deepEqual(objectives.aggregate, { objectives: 3, achieved: 2, achievedAfterRetry: 1, tokensPerAchieved: 150, tokensInNeverAchieved: 70 });
});

test('blocks: usa run.cause cuando existe y clasifica por texto solo los runs antiguos', () => {
  const tasks = [task('t', 1, 'blocked')];
  const runs = [run('a', 't', { status: 'failed', reason: 'Presupuesto agotado', cause: 'harness', tokensSpent: 5 }), run('b', 't', { status: 'failed', reason: 'Presupuesto agotado', tokensSpent: 7 })];
  const { blocks } = board({ tasks, runs, since: '2026-11-01' });
  assert.deepEqual(Object.fromEntries(Object.entries(blocks.causes).map(([cause, entry]) => [cause, entry.runIds])), { harness: ['a'], budget: ['b'] });
});

test('objectives: una tarea superseded y su sucesora cuentan como un solo objetivo', () => {
  const tasks = [task('old', 1, 'superseded', { supersededBy: 'new' }), task('new', 1, 'completed', { supersedes: 'old' }), task('solo', 1, 'completed')];
  const runs = [run('a', 'old', { tokensSpent: 100 }), run('b', 'new', { tokensSpent: 50 }), run('c', 'solo', { tokensSpent: 10 })];
  const { objectives } = board({ tasks, runs, since: '2026-11-01' });
  assert.deepEqual(objectives.objectives.find(item => item.taskId === 'new'), { taskId: 'new', attempts: 2, tokens: 150, unknownTokenRuns: 0, completed: true });
  assert.equal(objectives.objectives.length, 2);
  assert.equal(objectives.aggregate.achieved, 2);
});

test('since and workspace filter runs', () => {
  const runs = [run('old', 't', { startedAt: '2026-01-01T12:00:00.000Z', tokensSpent: 1 }), run('other', 't', { workspace: '/elsewhere', tokensSpent: 2 }), run('new', 't', { tokensSpent: 4 })];
  const input = { tasks: [task('t', 10)], runs, since: '2026-11-01' };
  assert.equal(board({ ...input, workspace: '/w' }).budget.tasks[0].spent, 4);
  assert.equal(board(input).budget.tasks[0].spent, 6);
});

test('limits: claude shows observed notices only, never a percentage; absent sources are null', () => {
  const runs = [run('r1', 't', { status: 'failed', reason: "You've hit your weekly limit · resets Mon", endedAt: '2026-11-11T00:00:00.000Z' })];
  const hits = [{ class: '5-hour', at: '2026-11-12T00:00:00.000Z', text: "You've hit your 5-hour limit · resets 3pm" }];
  const quota = { usedPercent: 12, windowMinutes: 10080, resetsAt: null, planType: null, at };
  const { limits } = board({ tasks: [task('t', 1)], runs, since: '2026-11-01', claudeHits: hits, codexQuota: quota });
  assert.equal(limits.codex.usedPercent, 12);
  assert.equal(limits.claude.classes['5-hour'].last.text, "You've hit your 5-hour limit · resets 3pm");
  assert.equal(limits.claude.classes.weekly.fromRuns, 1);
  assert.doesNotMatch(JSON.stringify(limits.claude), /percent/i);
  const empty = board({ since: '2026-11-01' });
  assert.deepEqual([empty.budget, empty.blocks, empty.phases, empty.objectives, empty.limits], [null, null, null, null, null]);
  assert.match(renderBoard(empty), /fuente ausente/);
});

test('limits.waiting: cuenta tareas en espera, vencidas y próximo reinicio (null sin horas)', () => {
  const waiting = (resetsAt, kind = '5-hour') => ({ kind, resetsText: 'x', resetsAt, since: at });
  const tasks = [task('a', 1, 'blocked', { waiting: waiting('2026-11-20T00:00:00.000Z') }), task('b', 1, 'blocked', { waiting: waiting('2026-11-12T00:00:00.000Z') }),
    task('c', 1, 'blocked', { waiting: waiting(null, 'weekly') }), task('d', 1, 'blocked')];
  const now = Date.parse('2026-11-15T00:00:00.000Z');
  const { limits } = board({ tasks, since: '2026-11-01', now });
  assert.deepEqual(limits.waiting.tasks.map(item => [item.id, item.due]), [['b', true], ['a', false], ['c', null]]);
  assert.equal(limits.waiting.due, 1);
  assert.equal(limits.waiting.nextResetAt, '2026-11-12T00:00:00.000Z');
  assert.equal(board({ tasks: [tasks[2]], since: '2026-11-01', now }).limits.waiting.nextResetAt, null);
});

const dayAgo = (now, days) => new Date(now - days * 86400000).toISOString();
const now0 = Date.parse('2026-11-20T00:00:00.000Z');
const open = (id, status, days, extra = {}) => ({ id, status, updatedAt: dayAgo(now0, days), contract: { goal: `g-${id}`, workspace: '/w/proj' }, ...extra });

test('unclosed: cuenta por estado y antigüedad, ordena por días y usa createdAt sin updatedAt', () => {
  const tasks = [open('a', 'blocked', 5), open('b', 'ready', 2), open('c', 'recovering', 3), open('d', 'ready', 0.5), open('e', 'completed', 9),
    { id: 'f', status: 'blocked', createdAt: dayAgo(now0, 1), contract: {} }];
  const { unclosed } = board({ tasks, now: now0 });
  assert.equal(unclosed.minDays, 1);
  assert.equal(unclosed.total, 4);
  assert.deepEqual(unclosed.byStatus, { blocked: { count: 2, maxDays: 5 }, ready: { count: 1, maxDays: 2 }, recovering: { count: 1, maxDays: 3 } });
  assert.deepEqual(unclosed.tasks.map(item => [item.id, item.days]), [['a', 5], ['c', 3], ['b', 2], ['f', 1]]);
  assert.equal(unclosed.tasks[0].goal, 'g-a');
  assert.equal(unclosed.tasks[3].project, '?');
  assert.equal(board({ now: now0 }).unclosed, null);
});

test('unclosed: respeta el filtro workspace', () => {
  const tasks = [open('a', 'blocked', 5, { project: '/w/proj' }), open('b', 'blocked', 5, { project: '/other' })];
  assert.equal(board({ tasks, now: now0, workspace: '/w' }).unclosed.total, 1);
  assert.equal(board({ tasks, now: now0 }).unclosed.total, 2);
});

test('unclosed: nombre de proyecto por commonDir (.git usa el dirname) y por proyecto desc', () => {
  const tasks = [open('a', 'ready', 2, { project: { commonDir: '/x/alpha/.git' } }), open('b', 'ready', 2, { project: { commonDir: '/x/beta' } }),
    open('c', 'ready', 2, { project: { commonDir: '/x/beta' } }), open('d', 'ready', 2)];
  const { unclosed } = board({ tasks, now: now0 });
  assert.deepEqual(Object.entries(unclosed.byProject), [['beta', 2], ['alpha', 1], ['proj', 1]]);
});

test('renderBoard: sección Sin cerrar tras Objetivos', () => {
  const tasks = [open('a', 'blocked', 5), open('b', 'ready', 2), open('c', 'recovering', 3)];
  const text = renderBoard(board({ tasks, runs: [], since: '2026-11-01', now: now0 }));
  assert.match(text, /# Objetivos[\s\S]*# Sin cerrar\n  más de 1 día: 3; bloqueadas 1 \(hasta 5 días\); sin correr 1; en recuperación 1\n  por proyecto: proj 3/);
});

test('CLI board reads a temporary store without writing and warns about absent sources', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'board-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'phantom.sqlite');
  const store = new Store(file);
  store.db.prepare('INSERT INTO tasks VALUES (?,?)').run('t1', JSON.stringify(task('t1', 100)));
  store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run('r1', 't1', JSON.stringify(run('r1', 't1', { tokensSpent: 90, startedAt: new Date().toISOString() })));
  store.db.close();
  const claude = path.join(dir, 'claude');
  await mkdir(claude);
  await writeFile(path.join(claude, 's.jsonl'), JSON.stringify({ type: 'assistant', uuid: 'u1', isApiErrorMessage: true, timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: "You've hit your session limit · resets 5pm" }] } }) + '\n');
  const result = spawnSync(process.execPath, [cli, 'board', '--json', '--data', dir, '--claude-dir', claude, '--codex-dir', path.join(dir, 'nope')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.budget.aggregate.over80, 1);
  assert.equal(output.limits.claude.classes.session.count, 1);
  assert.equal(output.limits.codex, null);
  assert.match(result.stderr, /fuente codex ausente/);
  const text = spawnSync(process.execPath, [cli, 'board', '--data', dir, '--claude-dir', claude, '--codex-dir', path.join(dir, 'nope')], { encoding: 'utf8' });
  assert.match(text.stdout, /# Presupuesto/);
});
