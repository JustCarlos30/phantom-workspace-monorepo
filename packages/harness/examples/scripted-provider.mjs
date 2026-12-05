import { createServer } from 'node:http';
import path from 'node:path';

// Solo para demos y pruebas explícitas. Nunca se selecciona desde el runtime.
export async function scriptedProvider(root, mode = 'fix', onWaiting) {
  let turn = 0;
  let citation;
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); requests.push(body);
    const current = turn++;
    if (mode === 'policy-change' && current === 1) await onWaiting();
    const tool = mode !== 'conversation' && (current === 0 || mode === 'repair' && current === 2);
    if (mode === 'wait' && !tool) { onWaiting(); return; }
    let delta = tool ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_fixture_${current}`, type: 'function', function: {
      name: 'edit', arguments: JSON.stringify({
        filePath: path.join(root, mode === 'outside' ? 'personal.txt' : 'sum.mjs'),
        oldString: mode === 'outside' ? 'Trabajo previo de Carlos' : mode === 'repair' && current === 2 ? 'a * b' : 'a - b',
        newString: mode === 'outside' ? 'sobrescrito' : mode === 'fail' || mode === 'repair' && current === 0 ? 'a * b' : 'a + b',
      }),
    } }] } : { role: 'assistant', content: 'El cambio solicitado está listo para la verificación de Phantom.' };
    let usesTool = tool;
    if (mode === 'shell') {
      const steps = [
        ['bash', { command: 'git status --short', description: 'Consultar estado autorizado' }],
        ['bash', { command: 'git status --short && touch denied.txt', workdir: root, description: 'Intentar cadena no autorizada' }],
        ['edit', { filePath: path.join(root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' }],
      ];
      usesTool = current < steps.length;
      delta = usesTool ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_fixture_${current}`, type: 'function', function: { name: steps[current][0], arguments: JSON.stringify(steps[current][1]) } }] }
        : { role: 'assistant', content: 'Estado consultado; cadena adicional rechazada. Cambio listo para verificar.' };
    }
    if (mode === 'knowledge') {
      const result = body.messages.findLast(m => m.role === 'tool');
      if (current === 1) citation = JSON.parse(result.content).sources[0].citation;
      const steps = [
        ['phantom_context', { query: 'sum', path: 'sum.mjs' }],
        ['phantom_source', { citation }],
        ['edit', { filePath: path.join(root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' }],
        ['phantom_source', { citation }],
      ];
      usesTool = current < steps.length;
      delta = usesTool ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_fixture_${current}`, type: 'function', function: { name: steps[current][0], arguments: JSON.stringify(steps[current][1]) } }] }
        : { role: 'assistant', content: 'Cambio listo, cita anterior invalidada y memoria conservada.' };
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${requests.length}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta));
    res.write(chunk({}, usesTool ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }));
    res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    requests,
    close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: {
      npm: '@ai-sdk/openai-compatible', name: 'Phantom integration fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
    } } },
  };
}
