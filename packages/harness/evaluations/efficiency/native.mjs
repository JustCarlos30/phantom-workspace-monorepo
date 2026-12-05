import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stopProcess } from '../../src/checks.mjs';
import { modelRef, usage } from '../../src/opencode.mjs';

// Baseline nuevo: NO usa startOpenCode, gate, plugins ni herramientas de Phantom.
// Los contadores se observan por la API pública, fuera del contexto del agente.
export function messageMetrics(messages) {
  const assistants = messages.filter(m => m.info.role === 'assistant');
  const tools = assistants.flatMap(m => m.parts ?? []).filter(p => p.type === 'tool');
  const writes = tools.filter(p => ['edit', 'write', 'apply_patch'].includes(p.tool) && p.state?.status === 'completed');
  return { assistantMessages: assistants.length, toolCalls: tools.length,
    toolCounts: Object.fromEntries([...new Set(tools.map(p => p.tool))].map(name => [name, tools.filter(p => p.tool === name).length])),
    firstEditAt: writes.length ? Math.min(...writes.map(p => p.state.time?.end ?? Infinity)) : null,
    observedModels: [...new Set(assistants.map(m => `${m.info.providerID}/${m.info.modelID}`))],
    observedVariants: [...new Set(messages.filter(m => m.info.role === 'user').map(m => m.info.model?.variant ?? null))],
    successfulExternalReads: tools.filter(p => p.tool === 'read' && p.state?.status === 'completed').map(p => p.state.input.filePath),
  };
}

export async function runNative({ root, home, prompt, model, variant, budget, provider = {}, env = {}, signal, binary = 'opencode' }) {
  const selectedModel = modelRef(model), startedAt = Date.now();
  await mkdir(home, { recursive: true, mode: 0o700 });
  const save = (name, value) => writeFile(path.join(home, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  const configHome = await mkdtemp(path.join(tmpdir(), 'phantom-native-bench-'));
  const password = randomBytes(32).toString('hex');
  const config = { $schema: 'https://opencode.ai/config.json', ...provider,
    plugin: [], mcp: {}, instructions: [], share: 'disabled', autoupdate: false, snapshot: false, formatter: false, lsp: false,
    agent: { build: { steps: budget.maxTurns, permission: { '*': 'deny', read: 'allow', glob: 'allow', grep: 'allow', list: 'allow', edit: 'allow' } }, title: { disable: true } },
  };
  const childEnv = { ...process.env, ...env };
  for (const key of ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_CONFIG_DIR', 'OPENCODE_PURE', 'OPENCODE_PERMISSION', 'PHANTOM_CONTROL_URL', 'PHANTOM_CONTROL_TOKEN']) delete childEnv[key];
  Object.assign(childEnv, { XDG_CONFIG_HOME: configHome, OPENCODE_CONFIG_DIR: configHome, OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
    OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_EXTERNAL_SKILLS: '1', OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DB: path.join(home, 'engine.sqlite'),
    OPENCODE_SERVER_USERNAME: 'benchmark', OPENCODE_SERVER_PASSWORD: password });
  const deadline = AbortSignal.timeout(budget.timeoutMs), budgetAbort = new AbortController();
  const stopSignal = AbortSignal.any([deadline, budgetAbort.signal, ...(signal ? [signal] : [])]);
  try { stopSignal.throwIfAborted(); } catch (error) { await rm(configHome, { recursive: true, force: true }); throw error; }
  const child = spawn(binary, ['serve', '--pure', '--hostname', '127.0.0.1', '--port', '0'], { cwd: root, env: childEnv, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '', base, session, response, messages = [], engineVersion, configuration, reportedModelPricing, status = 'failed', reason = null, monitoring, poll;
  const closed = new Promise(resolve => child.once('close', resolve));
  child.stderr.on('data', c => { stderr = (stderr + c).slice(-20000); });
  const request = async (method, route, body, signal = AbortSignal.timeout(10000)) => {
    const url = new URL(route, base); url.searchParams.set('directory', root);
    const result = await fetch(url, { method, headers: { Authorization: `Basic ${Buffer.from(`benchmark:${password}`).toString('base64')}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal });
    if (!result.ok) throw new Error(`OpenCode ${method} ${route}: ${result.status} ${await result.text()}`);
    return result.status === 204 ? null : result.json();
  };
  const phases = {}, phase = async (name, action) => { const start = performance.now(); try { return await action(); } finally { phases[name] = performance.now() - start; } };
  try {
    await phase('startup', async () => {
      base = await new Promise((resolve, reject) => {
        let output = '', settled = false;
        const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); stopSignal.removeEventListener('abort', abort); fn(value); };
        const abort = () => finish(reject, stopSignal.reason);
        const timer = setTimeout(() => finish(reject, new Error(`OpenCode no inició: ${stderr}`)), 30000);
        child.stdout.on('data', chunk => { output = (output + chunk).slice(-20000); const match = output.match(/http:\/\/127\.0\.0\.1:\d+/); if (match) finish(resolve, match[0]); });
        child.once('error', error => finish(reject, error)); child.once('exit', code => finish(reject, new Error(`OpenCode terminó (${code}): ${stderr}`)));
        stopSignal.addEventListener('abort', abort, { once: true }); if (stopSignal.aborted) abort();
      });
      engineVersion = (await request('GET', '/global/health', undefined, stopSignal)).version;
      await request('GET', '/agent', undefined, stopSignal);
    });
    await phase('inspection', async () => {
      const effective = await request('GET', '/config', undefined, stopSignal), mcp = await request('GET', '/mcp', undefined, stopSignal);
      configuration = { pureFlag: true, plugins: effective.plugin ?? [], mcp: Object.keys(effective.mcp ?? {}), connectedMcp: Object.keys(mcp), instructions: effective.instructions ?? [], projectConfigDisabled: true, externalSkillsDisabled: true, agent: effective.agent?.build };
      if (configuration.plugins.length || configuration.mcp.length || configuration.connectedMcp.length || configuration.instructions.length) throw new Error('Baseline contaminado por configuración externa');
      const catalog = await request('GET', '/provider', undefined, stopSignal);
      const found = catalog.all?.find(p => p.id === selectedModel.providerID)?.models?.[selectedModel.modelID];
      reportedModelPricing = found?.cost ?? null;
      await save('configuration.json', configuration);
    });
    session = await phase('session', () => request('POST', '/session', { title: 'Benchmark · OpenCode limpio' }, stopSignal));
    let busy = false, monitorError = null;
    monitoring = setInterval(() => {
      if (busy || stopSignal.aborted) return;
      busy = true;
      poll = request('GET', `/session/${session.id}/message`).then(observed => {
        const metrics = messageMetrics(observed);
        if (metrics.toolCalls > budget.maxTools || metrics.assistantMessages > budget.maxTurns) budgetAbort.abort(new Error('Presupuesto externo de la prueba superado'));
      }).catch(error => { monitorError = error.message; }).finally(() => { busy = false; });
    }, 500);
    response = await phase('agent', () => request('POST', `/session/${session.id}/message`, { model: selectedModel, variant, agent: 'build', parts: [{ type: 'text', text: prompt }] }, stopSignal));
    clearInterval(monitoring);
    await save('response.json', response);
    if (response.info?.error) throw new Error(JSON.stringify(response.info.error));
    if (!(response.parts ?? []).some(p => p.type === 'text' && p.text.trim())) throw new Error('Sin respuesta final');
    status = 'finished';
    if (monitorError) await save('monitor.json', { error: monitorError });
  } catch (error) {
    reason = deadline.aborted ? 'Presupuesto de tiempo agotado' : error.message;
    if (signal?.aborted) status = 'cancelled';
    if (base && session) try { await request('POST', `/session/${session.id}/abort`, undefined, AbortSignal.timeout(2000)); } catch { /* El motor se termina también abajo. */ }
  } finally {
    clearInterval(monitoring);
    await poll;
    if (base && session) {
      try { messages = await request('GET', `/session/${session.id}/message`); await save('messages.json', messages); }
      catch (error) { await save('usage-unavailable.json', { reason: error.message }); }
    }
    await phase('shutdown', async () => {
      stopProcess(child); const kill = setTimeout(() => stopProcess(child, 'SIGKILL'), 2000);
      await closed; clearTimeout(kill); await rm(configHome, { recursive: true, force: true });
    });
  }
  const metrics = messageMetrics(messages);
  const text = (response?.parts ?? []).filter(p => p.type === 'text' && !p.ignored).map(p => p.text).join('\n').trim();
  const result = { status, reason, text, sessionId: session?.id, enginePid: child.pid, engineVersion, configuration, reportedModelPricing,
    metrics, usage: usage(messages), budgetExceeded: metrics.assistantMessages > budget.maxTurns || metrics.toolCalls > budget.maxTools,
    startedAt, durationMs: Date.now() - startedAt, phases };
  await save('result.json', result); return result;
}
