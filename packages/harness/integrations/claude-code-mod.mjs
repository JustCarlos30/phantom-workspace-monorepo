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

// Tope de salida de lectura, igual que capToolOutput del plugin de OpenCode (32 KB). El mod corre sin Node:
// la longitud UTF-8 se calcula a mano en vez de con Buffer.
const OUTPUT_CAP = 32000
const HEAD_RATIO = 0.6, TAIL_RATIO = 0.25

function utf8(text) {
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) { bytes += 4; i++ }
    else bytes += 3
  }
  return bytes
}

function lines(text) { return text.match(/[^\n]*\n|[^\n]+$/g) || [] }

// Cabeza y cola de un texto por líneas dentro del presupuesto; devuelve null si cabe entero.
function headTail(text, { tail = true } = {}) {
  const all = lines(text), sizes = all.map(utf8)
  const total = sizes.reduce((sum, size) => sum + size, 0)
  if (total <= OUTPUT_CAP) return null
  const headBudget = Math.floor(OUTPUT_CAP * (tail ? HEAD_RATIO : HEAD_RATIO + TAIL_RATIO))
  const tailBudget = tail ? Math.floor(OUTPUT_CAP * TAIL_RATIO) : 0
  let head = 0, end = all.length, headBytes = 0, tailBytes = 0
  while (head < end && headBytes + sizes[head] <= headBudget) headBytes += sizes[head++]
  while (end > head && tailBytes + sizes[end - 1] <= tailBudget) tailBytes += sizes[--end]
  return { head: all.slice(0, head).join(''), tail: all.slice(end).join(''), kept: head + all.length - end, omitted: end - head, omittedBytes: total - headBytes - tailBytes, total }
}

// Lista de nombres de archivo (Glob, Grep files_with_matches) recortada al presupuesto.
function cappedList(names) {
  let bytes = 0, kept = 0
  const budget = Math.floor(OUTPUT_CAP * (HEAD_RATIO + TAIL_RATIO))
  while (kept < names.length && bytes + utf8(names[kept]) + 1 <= budget) bytes += utf8(names[kept++]) + 1
  return kept
}

// Recorta Read/Grep/Glob reescribiendo el registro de la herramienta (el mapeador del motor lo convierte en texto
// para el modelo) y añade un aviso como contexto. Si la forma no es la conocida, no recorta.
export function capToolResult(tool, result) {
  const text = typeof result?.text === 'string' ? result.text : undefined
  const originalBytes = text === undefined ? 0 : utf8(text)
  const untouched = { result, delivery: { originalBytes, deliveredBytes: originalBytes, truncated: false } }
  if (!['Read', 'Grep', 'Glob'].includes(tool) || text === undefined || originalBytes <= OUTPUT_CAP || result.isError || !result.result || typeof result.result !== 'object') return untouched
  const record = result.result
  let next, note, deliveredBytes
  if (tool === 'Read' && record.type === 'text' && record.file && typeof record.file.content === 'string') {
    // Solo cabeza: el motor numera las líneas desde startLine y una cola quedaría mal numerada.
    const cut = headTail(record.file.content, { tail: false })
    if (!cut) return untouched
    const start = Number.isInteger(record.file.startLine) ? record.file.startLine : 1
    next = { ...record, file: { ...record.file, content: cut.head, numLines: cut.kept } }
    note = `[Phantom: se omitieron ${cut.omitted} líneas y ${cut.omittedBytes} bytes de ${record.file.filePath}; usa Read con offset ${start + cut.kept} y limit para seguir.]`
    deliveredBytes = utf8(cut.head)
  } else if (tool === 'Grep' && typeof record.content === 'string' && record.content) {
    const cut = headTail(record.content)
    if (!cut) return untouched
    const marker = `[Phantom: se omitieron ${cut.omitted} líneas y ${cut.omittedBytes} bytes; usa un patrón Grep más específico, path o head_limit.]`
    const content = cut.head + marker + '\n' + cut.tail
    next = { ...record, content, numLines: cut.kept }
    deliveredBytes = utf8(content)
    return { result: { result: next }, delivery: { originalBytes, deliveredBytes, truncated: true } }
  } else if ((tool === 'Glob' || tool === 'Grep') && Array.isArray(record.filenames) && record.filenames.every(name => typeof name === 'string')) {
    const kept = cappedList(record.filenames)
    if (kept >= record.filenames.length) return untouched
    next = { ...record, filenames: record.filenames.slice(0, kept), numFiles: kept, ...(tool === 'Glob' ? { truncated: true } : {}) }
    note = `[Phantom: se omitieron ${record.filenames.length - kept} de ${record.filenames.length} archivos; acota el patrón o el path.]`
    deliveredBytes = next.filenames.reduce((sum, name) => sum + utf8(name) + 1, 0)
  } else return untouched
  deliveredBytes += utf8(note)
  return { result: { result: next, context: [note] }, delivery: { originalBytes, deliveredBytes, truncated: true } }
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
    let result, output, delivery
    try {
      if (own === 'context') output = JSON.stringify(await post($, '/context', args))
      else if (own === 'source') output = JSON.stringify(await post($, '/source', args))
      else if (own && own.startsWith('skills_')) output = await skill($, own.slice('skills_'.length), args)
      else if (own) throw new Error('Herramienta de Phantom desconocida: ' + tool)
      else {
        const raw = await next(e)
        output = typeof raw.text === 'string' ? raw.text : undefined;
        ({ result, delivery } = capToolResult(tool, raw))
      }
    } catch (error) { output = String(error && error.message || error); result = { deny: output } }
    if (result === undefined) result = { result: output }
    try { await post($, '/after', { callID: tool_use_id, tool, output: typeof output === 'string' ? output.slice(0, 100000) : undefined, ...(delivery ? { delivery } : {}) }) }
    catch (error) { return { deny: String(error && error.message || error) } }
    return result
  })
  // Compactación: el gate la autoriza (/compacting) y devuelve el estado anclado, que va al resumidor como
  // instrucciones y se reinyecta literal tras el resumen; su gasto se informa con /compacted. Sin autorización
  // no se compacta. El precálculo especulativo se omite para que toda compactación pase por aquí y se cuente.
  on('session.compact', async ($, e, next) => {
    if (e.trigger === 'precompute') return { skip: 'Phantom: sin precálculo de compactación' }
    let anchored
    try {
      const answer = await post($, '/compacting', { trigger: e.trigger, agentId: e.agentId === undefined ? null : e.agentId, messages: e.messages.length })
      anchored = answer.context.filter(text => typeof text === 'string' && text).join('\n\n')
    } catch (error) { return { skip: 'Phantom rechazó la compactación: ' + String(error && error.message || error) } }
    const instructions = [e.instructions, anchored].filter(Boolean).join('\n\n')
    const compacted = await next({ ...e, instructions })
    if (compacted.skip !== undefined) return compacted
    try {
      await post($, '/compacted', { trigger: e.trigger, usage: compacted.usage || null,
        tokensBefore: Number.isFinite(compacted.tokensBefore) ? compacted.tokensBefore : null, tokensAfter: Number.isFinite(compacted.tokensAfter) ? compacted.tokensAfter : null })
    } catch { /* La siguiente llamada a /model falla cerrada si el gate ya no responde. */ }
    return anchored ? { ...compacted, messages: [...compacted.messages, { role: 'user', text: anchored, toolUses: [] }] } : compacted
  }).catch(($, e, next) => ({ skip: 'Phantom: fallo del mod al compactar: ' + String(next.error && next.error.message) }))
}
