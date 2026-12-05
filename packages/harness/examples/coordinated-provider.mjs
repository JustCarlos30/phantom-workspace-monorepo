import { createServer } from 'node:http';
import path from 'node:path';

// Proveedor de prueba explícito; enruta por el contrato de cada sesión aislada.
export async function coordinationProvider(onRequest = async () => {}, { contextFirst = false } = {}) {
  const requests = [], errors = [];
  const server = createServer(async (req, res) => {
    try {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      const text = body.messages.map(m => typeof m.content === 'string' ? m.content : (m.content ?? []).filter(p => p.type === 'text').map(p => p.text).join('\n')).find(s => s.includes('CONTRATO\n'));
      const spec = JSON.parse(text.split('CONTRATO\n')[1].split('\nCONTEXTO INICIAL')[0]);
      const profile = JSON.parse(text.split('CONTEXTO INICIAL (fuentes y hashes)\n')[1]);
      const key = profile.delegation.key, completedTools = body.messages.filter(m => m.role === 'tool').length;
      const first = completedTools === 0, stage = contextFirst && first ? 'context' : completedTools === Number(contextFirst) ? 'edit' : 'final';
      const entry = { key, first, stage, spec, profile, body }; requests.push(entry);
      await onRequest(entry);
      if (res.destroyed) return;
      const delta = stage === 'context' ? { role: 'assistant', tool_calls: [{ index: 0, id: `context_${key}`, type: 'function', function: { name: 'phantom_context', arguments: JSON.stringify({ query: key, path: `${key}.mjs` }) } }] }
        : stage === 'edit' ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_${key}`, type: 'function', function: {
        name: 'edit', arguments: JSON.stringify({ filePath: path.join(spec.workspace, `${key}.mjs`), oldString: key === 'api' ? 'value: 0' : 'payload.missing', newString: key === 'api' ? 'value: 42' : 'payload.value' }),
      } }] } : { role: 'assistant', content: `${key}: cambio listo para integración.` };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `${key}-${requests.length}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
      res.write(chunk(delta)); res.write(chunk({}, stage !== 'final' ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })); res.end('data: [DONE]\n\n');
    } catch (error) { errors.push(error); if (!res.destroyed) { res.writeHead(500); res.end(error.message); } }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { requests, errors, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Coordination fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
    } } },
  };
}
