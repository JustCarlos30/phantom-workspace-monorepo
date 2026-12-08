// Turnos deterministas para la E2E de la sesión completa: un subagente con uso y coste, un turno lento que se
// puede detener y un eco. Devuelve false si el pedido no es suyo.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function sessionTurn(prompt, emit) {
  const kind = /e2e:(subagente|lento|eco)/.exec(prompt)?.[1];
  if (!kind) return false;
  const usage = { input_tokens: 11900, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 100 };
  const say = (id, text) => emit({ type: 'assistant', message: { id, role: 'assistant', model: 'sonnet', content: [{ type: 'text', text }], usage } });
  const end = (text, cost = 0) => emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'e2e-session', result: text, duration_ms: 1200, total_cost_usd: cost, modelUsage: { sonnet: { contextWindow: 200000 } } });
  emit({ type: 'system', subtype: 'init', session_id: 'e2e-session', model: 'sonnet' });
  if (kind === 'subagente') {
    emit({ type: 'assistant', message: { id: 'm-agent', role: 'assistant', model: 'sonnet', usage, content: [{ type: 'tool_use', id: 'agent-1', name: 'Agent', input: { subagent_type: 'Explore', description: 'Buscar la suma', prompt: 'Busca dónde se calcula la suma' } }] } });
    emit({ type: 'assistant', parent_tool_use_id: 'agent-1', message: { id: 'm-sub', role: 'assistant', model: 'haiku', content: [{ type: 'tool_use', id: 'sub-1', name: 'Grep', input: { pattern: 'a - b' } }, { type: 'text', text: 'Está en sum.mjs' }] } });
    emit({ type: 'user', parent_tool_use_id: 'agent-1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'sub-1', content: 'sum.mjs' }] } });
    emit({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'agent-1', content: 'Está en sum.mjs' }] } });
    const text = 'El subagente encontró la suma en sum.mjs.';
    say('m-final', text); end(text, 0.42);
  } else if (kind === 'lento') {
    // Espera a que lo detengan: el host mata el proceso al parar el turno.
    await wait(45000); say('m-lento', 'Terminé sin que me detuvieran'); end('Terminé sin que me detuvieran');
  } else {
    const text = `Eco: ${/e2e:eco\s+(.*)/.exec(prompt)?.[1]?.trim() ?? ''}`;
    say(`m-eco-${Date.now()}`, text); end(text);
  }
  return true;
}
