// Mod de control de Phantom para Claude Code. Solo se carga en el proceso gestionado por Phantom.
const PREFIX = 'mcp__phantom__'
const reference = { type: 'object', properties: { scope: { type: 'string' }, id: { type: 'string' }, version: { type: 'string' }, sha256: { type: 'string' } }, required: ['scope', 'id', 'version', 'sha256'], additionalProperties: false }
const TOOLS = {
  knowledge: [
    { name: 'context', description: 'Recupera memoria vigente y citas de código/documentación del workspace. Índice lexical reconstruible; devuelve procedencia, hashes y cobertura. Usa Read/Grep cuando ya conozcas el archivo.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', maxLength: 2000 }, path: { type: 'string', maxLength: 1000 } }, required: ['query'], additionalProperties: false } },
    { name: 'source', description: 'Lee el fragmento de una cita de context solo si su archivo conserva el hash observado. Una cita obsoleta devuelve estado explícito, no un cuerpo mezclado con metadata vieja.',
      inputSchema: { type: 'object', properties: { citation: { type: 'string', pattern: '^[0-9a-f]{64}$' } }, required: ['citation'], additionalProperties: false } },
  ],
  skills: [
    { name: 'skills_resolve', description: 'Busca skills generales y del proyecto actual cuando falta un procedimiento o convención. Usa action (p. ej. commit.prepare o change.validate) o query textual. Devuelve metadatos y referencias versionadas, no cuerpos. Omite la consulta si el contexto vigente ya basta.',
      inputSchema: { type: 'object', properties: { action: { type: 'string' }, query: { type: 'string', maxLength: 500 }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, additionalProperties: false } },
    { name: 'skills_load', description: 'Carga una referencia exacta devuelta por skills_resolve. El paquete queda fijado al intento; no amplía permisos ni reemplaza la verificación. already_loaded evita repetir el cuerpo. Si se perdieron las instrucciones, usa reload:true.',
      inputSchema: { type: 'object', properties: { ref: reference, reload: { type: 'boolean' } }, required: ['ref'], additionalProperties: false } },
    { name: 'skills_resource', description: 'Lee un recurso de texto de una skill ya cargada. Usa su ref y el name anunciado por skills_load. Mantiene versión y hash; no ejecuta scripts. reload:true vuelve a entregar un recurso retirado del contexto.',
      inputSchema: { type: 'object', properties: { ref: reference, name: { type: 'string' }, reload: { type: 'boolean' } }, required: ['ref', 'name'], additionalProperties: false } },
  ],
}

async function control($) {
  const url = await $.env.get('PHANTOM_CONTROL_URL')
  const token = await $.env.get('PHANTOM_CONTROL_TOKEN')
  const sessionID = await $.env.get('PHANTOM_SESSION_ID')
  if (!url || !token || !sessionID) throw new Error('Falta el controlador de Phantom')
  return { url, sessionID, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token } }
}

async function post($, endpoint, data) {
  const { url, sessionID, headers } = await control($)
  const response = await $.http.fetch(url + endpoint, { method: 'POST', headers, body: JSON.stringify({ sessionID, ...data }) })
  if (response.status !== 200) throw new Error('Phantom: ' + response.text)
  return JSON.parse(response.text)
}

// Las herramientas de skills se sirven por el MCP del gate; devuelve el texto exacto que entregó.
async function skill($, method, args) {
  const { url, headers } = await control($)
  const response = await $.http.fetch(url + '/mcp/skills', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: method, arguments: args } }) })
  if (response.status !== 200) throw new Error('Phantom: ' + response.text)
  const answer = JSON.parse(response.text)
  if (answer.error) throw new Error('Phantom: ' + answer.error.message)
  const text = answer.result.content[0].text
  if (answer.result.isError) throw new Error(text)
  return text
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
  return await stream.result
}

async function* failClosed($, e, next) {
  if (next.called) return yield* next(e)
  return yield* refuse($, e, 'fallo del mod: ' + String(next.error && next.error.message))
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    const hello = await post($, '/hello', {})
    for (const group of Object.keys(TOOLS)) {
      if (hello.capabilities && hello.capabilities[group]) for (const tool of TOOLS[group]) await $.tool.register({ ...tool, isDeferred: false })
    }
    await post($, '/ready', {})
    return next(e)
  })
  on('turn.step', step).catch(failClosed)
  on('tool.call', async ($, e, next) => {
    const { tool, tool_use_id, agentId, requestMeta, ...args } = e
    const own = tool.startsWith(PREFIX) ? tool.slice(PREFIX.length) : null
    try { await post($, '/before', { callID: tool_use_id, tool, args }) }
    catch (error) { return { deny: String(error && error.message || error) } }
    let result, output
    try {
      if (own === 'context') output = JSON.stringify(await post($, '/context', args))
      else if (own === 'source') output = JSON.stringify(await post($, '/source', args))
      else if (own && own.startsWith('skills_')) output = await skill($, own.slice('skills_'.length), args)
      else if (own) throw new Error('Herramienta de Phantom desconocida: ' + tool)
      else { result = await next(e); output = typeof result.text === 'string' ? result.text : undefined }
    } catch (error) { output = String(error && error.message || error); result = { deny: output } }
    if (result === undefined) result = { result: output }
    try { await post($, '/after', { callID: tool_use_id, tool, output: typeof output === 'string' ? output.slice(0, 100000) : undefined }) }
    catch (error) { return { deny: String(error && error.message || error) } }
    return result
  })
}
