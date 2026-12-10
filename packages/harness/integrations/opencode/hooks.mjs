// phantom-harness:opencode-hooks
// Plugin de usuario de OpenCode con los mismos hooks que Phantom instala en Claude Code (claude-hooks.mjs), contra el
// mismo endpoint HTTP del servidor MCP compartido (`/hooks/memory?client=opencode`):
//   - memoria: en el primer mensaje de cada sesión pide las normas del repo (UserPromptSubmit) y las añade al system
//     prompt de esa sesión (experimental.chat.system.transform), sin tocar el mensaje del usuario;
//   - guardia de git: antes de cada bash pregunta como PreToolUse/Bash y, si el servidor lo niega, la herramienta falla;
//   - compuerta de consolidación: al quedar la sesión inactiva (session.idle) manda el resumen de la sesión como
//     transcript de Claude Code (Stop); si el servidor pide memoria, se la pide a la sesión con un mensaje nuevo.
// `phantom opencode-hooks install` (o `phantom install --target opencode --user --transport http`) copia este archivo
// en <config de OpenCode>/plugin/phantom-hooks.js sustituyendo CONFIG. Nunca bloquea por un fallo propio.
const CONFIG = /* phantom-config */ null;
const MAX_TRANSCRIPT = 200000;

const EDIT_TOOLS = { edit: 'Edit', write: 'Write', multiedit: 'MultiEdit' };

// Mensajes de OpenCode → JSONL con la forma que analiza consolidation.analyzeTranscript (Claude Code).
function toTranscript(messages = []) {
  const lines = [];
  for (const message of messages) {
    const role = message?.info?.role;
    for (const part of message?.parts ?? []) {
      if (role === 'assistant' && part.type === 'text' && typeof part.text === 'string' && part.text.trim() && !part.synthetic) {
        lines.push({ type: 'assistant', message: { content: [{ type: 'text', text: part.text }] } });
      }
      if (role !== 'assistant' || part.type !== 'tool' || typeof part.tool !== 'string') continue;
      const input = part.state?.input ?? {}, id = part.callID ?? part.id;
      const uses = [];
      if (EDIT_TOOLS[part.tool]) uses.push({ name: EDIT_TOOLS[part.tool], input: { file_path: input.filePath ?? input.file_path } });
      else if (part.tool === 'apply_patch' || part.tool === 'patch') {
        for (const match of String(input.patchText ?? input.patch ?? '').matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)) uses.push({ name: 'Edit', input: { file_path: match[1].trim() } });
      } else if (part.tool === 'bash') uses.push({ name: 'Bash', input: { command: String(input.command ?? '') } });
      else uses.push({ name: part.tool, input: {} });
      uses.forEach((use, index) => lines.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id: index ? `${id}:${index}` : id, ...use }] } }));
      if (part.tool === 'bash' && ['completed', 'error'].includes(part.state?.status)) {
        const output = String(part.state.output ?? part.state.error ?? '').slice(-4000);
        lines.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: part.state.status === 'error', content: output }] } });
      }
    }
  }
  let text = lines.map(line => JSON.stringify(line)).join('\n');
  // El servidor acepta cuerpos de 256 KB: se conserva el final, que es donde está el cierre de la sesión.
  if (text.length > MAX_TRANSCRIPT) text = text.slice(text.indexOf('\n', text.length - MAX_TRANSCRIPT) + 1);
  return text;
}

const lastAssistantText = messages => {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.info?.role !== 'assistant') continue;
    const text = (messages[i].parts ?? []).filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n').trim();
    if (text) return text;
  }
  return '';
};

export default async function phantomHooks({ client, directory } = {}, { config = CONFIG, fetch: send = globalThis.fetch } = {}) {
  // Dentro de una corrida gestionada por Phantom el control lo lleva el guard; tampoco sin configuración.
  if (!config?.url || !config?.token || process.env.PHANTOM_CONTROL_URL || process.env.PHANTOM_AGENT_HOOKS_OFF === '1') return {};
  const post = async body => {
    try {
      const response = await send(config.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.token}` },
        body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
      return response.ok ? await response.json() : {};
    } catch { return {}; }
  };
  const memory = new Map(), primed = new Set(), stopping = new Set();
  const remember = (session, text) => { memory.set(session, text); if (memory.size > 500) memory.delete(memory.keys().next().value); };
  return {
    'chat.message': async (input, output) => {
      const session = input?.sessionID;
      if (!session || primed.has(session)) return;
      primed.add(session);
      const prompt = (output?.parts ?? []).filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n').slice(0, 2000);
      const reply = await post({ hook_event_name: 'UserPromptSubmit', session_id: session, cwd: directory, prompt });
      const text = reply?.hookSpecificOutput?.additionalContext;
      if (typeof text === 'string' && text.trim()) remember(session, text);
    },
    'experimental.chat.system.transform': async (input, output) => {
      const text = input?.sessionID && memory.get(input.sessionID);
      if (text && Array.isArray(output?.system)) output.system.push(text);
    },
    'tool.execute.before': async (input, output) => {
      if (input?.tool !== 'bash') return;
      const args = output?.args ?? {};
      const reply = await post({ hook_event_name: 'PreToolUse', session_id: input.sessionID, tool_name: 'Bash',
        tool_input: { command: String(args.command ?? '') }, cwd: typeof args.workdir === 'string' && args.workdir ? args.workdir : directory });
      const decision = reply?.hookSpecificOutput;
      if (decision?.permissionDecision === 'deny') throw new Error(`Phantom: ${decision.permissionDecisionReason ?? 'comando denegado'}`);
    },
    event: async ({ event } = {}) => {
      if (event?.type !== 'session.idle' || !client?.session) return;
      const session = event.properties?.sessionID;
      if (!session || stopping.has(session)) return;
      stopping.add(session);
      try {
        const info = (await client.session.get({ path: { id: session } }))?.data;
        if (info?.parentID) return; // subagentes: solo el hilo principal, como el transcript de Claude Code
        const messages = (await client.session.messages({ path: { id: session } }))?.data ?? [];
        const reply = await post({ hook_event_name: 'Stop', session_id: session, cwd: info?.directory ?? directory,
          transcript: toTranscript(messages), last_assistant_message: lastAssistantText(messages) });
        if (reply?.decision === 'block' && typeof reply.reason === 'string') {
          await client.session.promptAsync({ path: { id: session }, body: { parts: [{ type: 'text', text: reply.reason }] } });
        }
      } catch { /* la compuerta nunca bloquea por un fallo propio */ }
      finally { stopping.delete(session); }
    },
  };
}

// Para pruebas, sin exportarlos como plugins (OpenCode carga el export default).
phantomHooks.toTranscript = toTranscript;
