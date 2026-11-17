// Mod de control de Phantom para Claude Code. Solo se carga en el proceso gestionado por Phantom.
async function post($, endpoint, data) {
  const url = await $.env.get('PHANTOM_CONTROL_URL')
  const token = await $.env.get('PHANTOM_CONTROL_TOKEN')
  const sessionID = await $.env.get('PHANTOM_SESSION_ID')
  if (!url || !token || !sessionID) throw new Error('Falta el controlador de Phantom')
  const response = await $.http.fetch(url + endpoint, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ sessionID, ...data }) })
  if (response.status !== 200) throw new Error('Phantom: ' + response.text)
  return JSON.parse(response.text)
}

function refused(e, text) {
  return { turnId: e.turnId, index: e.index, answer: text, toolUses: [], stopReason: 'end_turn', usage: null }
}

async function* refuse($, e, reason) {
  const text = 'PHANTOM_GATE_REFUSED: ' + reason
  try { await $.turn.abort({ turnId: e.turnId }) } catch { /* el rechazo sintético basta */ }
  yield { kind: 'text', index: 0, text }
  yield { kind: 'stop', stopReason: 'end_turn', usage: null }
  return refused(e, text)
}

async function* step($, e, next) {
  try { await post($, '/model', { model: e.model, index: e.index }) }
  catch (error) { return yield* refuse($, e, String(error && error.message || error)) }
  const stream = next(e)
  for await (const chunk of stream) yield chunk
  const result = await stream.result
  return result
}

async function* failClosed($, e, next) {
  if (next.called) return yield* next(e)
  return yield* refuse($, e, 'fallo del mod: ' + String(next.error && next.error.message))
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    await post($, '/hello', {})
    await post($, '/ready', {})
    return next(e)
  })
  on('turn.step', step).catch(failClosed)
  on('tool.call', async ($, e, next) => {
    const { tool, tool_use_id, agentId, requestMeta, ...args } = e
    try { await post($, '/before', { callID: tool_use_id, tool, args }) }
    catch (error) { return { deny: String(error && error.message || error) } }
    const result = await next(e)
    try { await post($, '/after', { callID: tool_use_id, tool, output: typeof result.text === 'string' ? result.text.slice(0, 100000) : undefined }) }
    catch (error) { return { deny: String(error && error.message || error) } }
    return result
  })
}
