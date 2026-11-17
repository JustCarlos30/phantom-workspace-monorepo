import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { stopProcess } from './managed-process.mjs';

export function claudeModel(value) {
  return typeof value === 'string' && value.startsWith('claude-code/') && value.length > 'claude-code/'.length ? value.slice('claude-code/'.length) : null;
}

export async function runClaudeCode({ root, gate, prompt, model, tools = ['Read', 'Glob', 'Grep'], binary = 'claude', env = {}, signal, timeoutMs, onMeter }) {
  signal?.throwIfAborted();
  const temp = await mkdtemp(path.join(tmpdir(), 'phantom-claude-'));
  try {
    await mkdir(path.join(temp, '.claude-plugin'));
    await mkdir(path.join(temp, 'hooks'));
    await writeFile(path.join(temp, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'phantom-gate', version: '0.1.0', description: 'Control de Phantom', author: { name: 'phantom' } }));
    await writeFile(path.join(temp, 'hooks/hooks.json'), JSON.stringify({ description: 'Phantom gate', modules: ['./register.js'] }));
    await copyFile(new URL('../integrations/claude-code-mod.mjs', import.meta.url), path.join(temp, 'hooks/register.js'));
    const sessionId = randomUUID();
    gate.bind(sessionId);
    const childEnv = {};
    for (const key of ['HOME', 'USER', 'PATH', 'LANG', 'TMPDIR']) if (process.env[key] !== undefined) childEnv[key] = process.env[key];
    Object.assign(childEnv, {
      TERM: 'dumb', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', ENABLE_TOOL_SEARCH: 'false',
      CLAUDE_CODE_DISABLE_ADVISOR_TOOL: '1', DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '0', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_CRON: '1',
      DISABLE_COMPACT: '1', CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1', PHANTOM_AGENT_POLICY_OFF: '1', PHANTOM_AGENT_HOOKS_OFF: '1',
      ...env, PHANTOM_CONTROL_URL: gate.url, PHANTOM_CONTROL_TOKEN: gate.token, PHANTOM_SESSION_ID: sessionId,
    });
    const [command, ...priorArgs] = Array.isArray(binary) ? binary : [binary];
    const args = [...priorArgs, '-p', '--model', model, '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
      '--permission-mode', 'dontAsk', '--setting-sources', '', '--strict-mcp-config', '--tools', tools.join(','), '--allowedTools', tools.join(','),
      '--disable-slash-commands', '--settings', '{}', '--plugin-dir', temp];
    const messages = new Map();
    const finite = value => Number.isFinite(value) ? value : 0;
    const spent = () => [...messages.values()].reduce((sum, message) => sum + finite(message.usage?.input_tokens) + finite(message.usage?.cache_creation_input_tokens) + finite(message.usage?.output_tokens), 0);
    if (typeof onMeter === 'function') onMeter(spent);
    const timeout = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs);
    const stopSignal = signal && timeout ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
    stopSignal?.throwIfAborted();
    const child = spawn(command, args, { cwd: root, env: childEnv, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let result, stderr = '', processError, killTimer;
    const abort = () => {
      stopProcess(child);
      killTimer = setTimeout(() => stopProcess(child, 'SIGKILL'), 2000);
    };
    const closed = new Promise(resolve => {
      child.once('error', error => { processError = error; });
      child.once('close', resolve);
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('line', line => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event?.type === 'assistant' && event.message && !String(event.message.id).startsWith('msg_hook_')) messages.set(event.message.id, event.message);
      if (event?.type === 'result') result = event;
    });
    child.stdin.on('error', error => { if (error.code !== 'EPIPE') { processError = error; stopProcess(child); } });
    stopSignal?.addEventListener('abort', abort, { once: true });
    if (stopSignal?.aborted) abort();
    child.stdin.end(prompt);
    await closed;
    clearTimeout(killTimer);
    stopSignal?.removeEventListener('abort', abort);
    lines.close();
    stopSignal?.throwIfAborted();
    if (!gate.ready) throw new Error('claude_code_mod_missing: Claude Code no confirmó el mod de control de Phantom');
    if (!result) throw new Error('claude_code_no_result: ' + stderr);
    if (messages.size > gate.turns) throw new Error(`claude_code_unauthorized_request: ${messages.size} mensajes reales, ${gate.turns} turnos`);
    const text = typeof result.result === 'string' ? result.result : '';
    if (text.includes('PHANTOM_GATE_REFUSED')) throw new Error('claude_code_refused: ' + text);
    if (result.is_error || result.subtype !== 'success') throw new Error('claude_code_error: ' + result.subtype + ' ' + text);
    if (!text.trim()) throw new Error('claude_code_empty');
    if (processError) throw processError;
    const reports = [...messages.values()].map(message => ({
      messageId: message.id, model: message.model, provider: 'claude-code',
      tokens: { input: finite(message.usage?.input_tokens), output: finite(message.usage?.output_tokens), cache: { read: finite(message.usage?.cache_read_input_tokens), write: finite(message.usage?.cache_creation_input_tokens) } }, cost: null,
    }));
    return { text, sessionId, usage: { source: 'claude_code_stream_usage', reports, estimatedCost: Number.isFinite(result.total_cost_usd) ? result.total_cost_usd : null, note: 'Coste reportado por Claude Code; no acredita cargo de factura.' }, result };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
