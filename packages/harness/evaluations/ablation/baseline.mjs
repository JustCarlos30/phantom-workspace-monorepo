import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { appendFileSync, writeFileSync, renameSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startOpenCode, modelRef, usage } from '../../src/opencode.mjs';
import { check } from '../../src/checks.mjs';
import { snapshot, changes } from '../../src/workspace.mjs';

// Observador experimental: comparte los límites de llamadas/tiempo, pero NO
// aplica el alcance, contratos, cards, estados ni veredictos de Phantom.
export async function observer({ home, budget }) {
  await mkdir(home, { recursive: true });
  const token = randomBytes(32).toString('hex'), started = Date.now();
  let sessionId, ready = false, turns = 0, tools = 0;
  const events = [];
  const record = (type, data) => {
    const event = { at: new Date().toISOString(), type, data }; events.push(event);
    appendFileSync(path.join(home, 'events.jsonl'), JSON.stringify(event) + '\n', { mode: 0o600 });
    const file = path.join(home, 'progress.json');
    writeFileSync(`${file}.tmp`, JSON.stringify({ turns, tools, lastEvent: type, lastAt: event.at }), { mode: 0o600 }); renameSync(`${file}.tmp`, file);
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); res.end('{}'); return; }
      let raw = ''; for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new Error('Evento excesivo'); }
      const data = JSON.parse(raw);
      if (req.url === '/hello') { res.end('{"ok":true}'); return; }
      if (req.url === '/ready') { ready = true; res.end('{"ok":true}'); return; }
      if (data.sessionID !== sessionId) throw new Error('Sesión ajena al experimento');
      if (Date.now() - started >= budget.timeoutMs) throw new Error('Presupuesto de tiempo agotado');
      if (req.url === '/model') {
        if (turns >= budget.maxTurns) throw new Error('Presupuesto de turnos agotado');
        turns++; record('model.requested', data);
      } else if (req.url === '/before') {
        if (tools >= budget.maxTools) throw new Error('Presupuesto de herramientas agotado');
        tools++; record('action.intended', data);
      } else if (req.url === '/after') record('action.observed', data);
      else throw new Error('Endpoint desconocido');
      res.end('{"ok":true}');
    } catch (error) { record('observer.rejected', { reason: error.message }); res.writeHead(403); res.end(JSON.stringify({ error: error.message })); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, token,
    get ready() { return ready; }, get turns() { return turns; }, get tools() { return tools; }, get events() { return events; },
    bind(id) { sessionId = id; },
    close() { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); },
  };
}

export async function runBaseline({ home, root, spec, prompt, model, variant, provider, env, signal }) {
  const artifacts = path.join(home, 'baseline'); await mkdir(artifacts, { recursive: true, mode: 0o700 });
  const save = (name, value) => writeFile(path.join(artifacts, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  const base = await snapshot(root), selectedModel = modelRef(model);
  const gate = await observer({ home: artifacts, budget: spec.budget });
  const deadline = AbortSignal.timeout(spec.budget.timeoutMs);
  const stopSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let engine, sessionId, text = '', reason = null, status = 'blocked', reportedUsage = null;
  const rounds = [];
  try {
    // Mismo motor, catálogo de herramientas y puente de medición; el servidor
    // del observador no llama a authorize ni a Store/acceptance de Phantom.
    engine = await startOpenCode({ root, gate, budget: spec.budget, provider, env });
    const session = await engine.request('POST', '/session', { title: 'Ablación · OpenCode básico' }, AbortSignal.any([stopSignal, AbortSignal.timeout(30000)]));
    if (!gate.ready) throw new Error('El observador no inició');
    sessionId = session.id; gate.bind(sessionId);
    for (let round = 0; round <= spec.budget.maxRepairs; round++) {
      const response = await engine.request('POST', `/session/${sessionId}/message`, { model: selectedModel, variant, agent: 'phantom', parts: [{ type: 'text', text: prompt }] }, stopSignal);
      await save(`response-${round}.json`, response);
      if (response.info?.error) throw new Error(JSON.stringify(response.info.error));
      text = response.parts.filter(p => p.type === 'text' && !p.ignored).map(p => p.text).join('\n').trim();
      if (!text) throw new Error('Sin respuesta final');
      const messages = await engine.request('GET', `/session/${sessionId}/message`);
      await save(`messages-${round}.json`, messages); reportedUsage = usage(messages);
      const before = await snapshot(root), results = [];
      for (const c of spec.checks) { stopSignal.throwIfAborted(); results.push(await check(root, c, stopSignal)); }
      const after = await snapshot(root);
      const changed = changes(base, after), outside = changed.filter(f => !spec.scope.includes(f));
      const stable = before.hash === after.hash;
      const passed = results.every(c => c.passed) && stable && !outside.length && changed.length > 0;
      const receipt = { round, passed, checks: results, snapshot: after.hash, changed, outside, stable, turns: gate.turns, tools: gate.tools, usage: reportedUsage };
      rounds.push(receipt); await save(`verification-${round}.json`, receipt);
      if (passed) { status = 'completed'; break; }
      if (!stable) throw new Error('El verificador modificó el artefacto');
      if (round === spec.budget.maxRepairs) { reason = 'Verificación fallida tras la reparación permitida'; break; }
      const failed = results.filter(c => !c.passed);
      if (outside.length) failed.push({ name: 'Alcance', passed: false, error: `Cambios fuera de los módulos previstos: ${outside.join(', ')}` });
      prompt = `La verificación falló. Repara únicamente dentro del contrato vigente. Intento de reparación ${round + 1}/${spec.budget.maxRepairs}.\n${JSON.stringify(failed).slice(0, 16000)}`;
    }
  } catch (error) {
    reason = error.message;
    if (engine && sessionId) {
      try { await engine.request('POST', `/session/${sessionId}/abort`, undefined, AbortSignal.timeout(2000)); } catch { /* El proceso también se detiene. */ }
      try {
        const messages = await engine.request('GET', `/session/${sessionId}/message`, undefined, AbortSignal.timeout(2000));
        reportedUsage = usage(messages); await save('interrupted-messages.json', messages);
      } catch { /* Se reporta el consumo observado, sin inventar contadores faltantes. */ }
    }
  } finally { await engine?.stop(); await gate.close(); }
  const final = await snapshot(root);
  if (status === 'completed' && (deadline.aborted || signal?.aborted || final.hash !== rounds.at(-1)?.snapshot)) { status = 'blocked'; reason = 'Aceptación invalidada al detener la sesión'; }
  const result = { status, reason, sessionId, turns: gate.turns, tools: gate.tools, usage: reportedUsage, rounds, text, base, final, artifacts };
  await save('result.json', result);
  return result;
}
