import { createServer } from 'node:http';

// Proveedor determinista exclusivo de pruebas/demos. No es un fallback del runtime.
// next(body, turn) devuelve texto final o [{ name, args }].
export async function toolSequenceProvider(next) {
  const requests = [], errors = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    let reply, current = requests.length;
    try { const body = JSON.parse(raw); requests.push(body); reply = await next(body, current); }
    catch (error) { errors.push(error.message); reply = `Fixture error: ${error.message}`; }
    const calls = Array.isArray(reply);
    const delta = calls ? { role: 'assistant', tool_calls: reply.map((item, index) => ({ index, id: `call_fixture_${current}_${index}`, type: 'function', function: { name: item.name, arguments: JSON.stringify(item.args) } })) }
      : { role: 'assistant', content: String(reply) };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${current}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta)); res.write(chunk({}, calls ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })); res.end('data: [DONE]\n\n');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { requests, errors, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Phantom deterministic tool fixture',
      options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
    } } } };
}
