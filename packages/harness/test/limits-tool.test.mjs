import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { limitsStatus } from '../src/limits.mjs';
import { Toolkit, toolkitTools } from '../src/toolkit-mcp.mjs';

const lines = rows => rows.map(row => JSON.stringify(row)).join('\n') + '\n';

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'limits-'));
  const codexDir = path.join(root, 'codex');
  const claudeDir = path.join(root, 'claude');
  await fs.mkdir(codexDir); await fs.mkdir(claudeDir);
  const now = Date.now();
  const stamp = new Date(now - 3600000).toISOString();
  await fs.writeFile(path.join(codexDir, 'a.jsonl'), lines([{ type: 'event_msg', timestamp: stamp,
    payload: { type: 'token_count', rate_limits: { primary: { used_percent: 42, window_minutes: 300, resets_at: Math.floor((now + 3600000) / 1000) } } } }]));
  await fs.writeFile(path.join(claudeDir, 'b.jsonl'), lines([
    { uuid: 'u1', timestamp: stamp, isApiErrorMessage: true, message: { content: "You've hit your 5-hour limit" }, quotaLimits: { rateLimitType: 'five_hour', resetsAt: Math.floor((now + 7200000) / 1000) } },
    { uuid: 'u2', timestamp: stamp, isApiErrorMessage: true, message: { content: "You've hit your weekly limit" }, quotaLimits: { rateLimitType: 'seven_day', resetsAt: Math.floor((now - 7200000) / 1000) } },
  ]));
  return { root, codexDir, claudeDir, now };
}

test('limitsStatus resume Codex y avisos de Claude', async () => {
  const { codexDir, claudeDir, now } = await fixture();
  const { providers } = await limitsStatus({ codexDir, claudeDir, now });
  const codex = providers.find(p => p.id === 'codex');
  const claude = providers.find(p => p.id === 'claude');
  assert.equal(codex.connected, true);
  assert.equal(codex.usedPercent, 42);
  assert.equal(codex.windowMinutes, 300);
  assert.ok(codex.resetsAt);
  assert.equal(claude.connected, true);
  const five = claude.notices.find(n => n.kind === '5-hour');
  const weekly = claude.notices.find(n => n.kind === 'weekly');
  assert.equal(five.count, 1); assert.equal(five.active, true);
  assert.equal(weekly.active, false);
});

test('sin directorios: desconectado y sin porcentajes inventados', async () => {
  const missing = path.join(os.tmpdir(), 'limits-no-existe-' + Date.now());
  const { providers } = await limitsStatus({ codexDir: missing, claudeDir: missing });
  for (const p of providers) assert.equal(p.connected, false);
  assert.equal('usedPercent' in providers.find(p => p.id === 'codex'), false);
  assert.equal('notices' in providers.find(p => p.id === 'claude'), false);
});

test('herramienta limits: registrada, de solo lectura y con caché de 60 s', async () => {
  const { root, codexDir, claudeDir } = await fixture();
  assert.equal(toolkitTools.find(t => t.name === 'limits').annotations.readOnlyHint, true);
  const toolkit = new Toolkit({ data: root, codexDir, claudeDir });
  const first = await toolkit.callTool('limits', {});
  assert.equal(first.providers.find(p => p.id === 'codex').usedPercent, 42);
  await fs.rm(codexDir, { recursive: true });
  const second = await toolkit.callTool('limits', {});
  assert.equal(second, first);
  await assert.rejects(toolkit.callTool('limits', { extra: 1 }));
});
