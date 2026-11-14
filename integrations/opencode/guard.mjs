import { capToolOutput } from './compaction.mjs';

// Se carga exclusivamente en el servidor gestionado por Phantom.
export default async function phantomGuard() {
  const url = process.env.PHANTOM_CONTROL_URL;
  const token = process.env.PHANTOM_CONTROL_TOKEN;
  if (!url || !token) throw new Error('Falta el controlador de Phantom');
  async function post(endpoint, data, abort) {
    const timeout = AbortSignal.timeout(endpoint === '/context' ? 30000 : 5000);
    const response = await fetch(`${url}${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data), signal: abort ? AbortSignal.any([abort, timeout]) : timeout,
    });
    if (!response.ok) throw new Error(`Phantom: ${await response.text()}`);
    return response.json();
  }
  const hello = await post('/hello', {});
  const hooks = {
    'chat.params': async input => post('/model', { sessionID: input.sessionID, model: input.model?.id }),
    'tool.execute.before': async (input, output) => post('/before', { ...input, args: output.args }),
    'tool.execute.after': async (input, output) => {
      const text = typeof output.output === 'string' ? output.output
        : Array.isArray(output.content) ? output.content.filter(p => p.type === 'text' && typeof p.text === 'string').map(p => p.text).join('\n') : undefined;
      const { originalBytes, deliveredBytes, truncated, text: delivered } = capToolOutput(typeof output.output === 'string' ? input.tool : '', text);
      if (truncated) output.output = delivered;
      await post('/after', { ...input, output: text?.slice(0, 100000), metadata: output.metadata,
        delivery: { originalBytes, deliveredBytes, truncated } });
    },
    'experimental.session.compacting': async (input, output) => {
      const response = await post('/compacting', { sessionID: input.sessionID });
      for (const context of response.context) output.context.push(context);
    },
  };
  if (hello.capabilities?.knowledge) {
    // Mismo contrato ZodRawShape que ToolDefinition de OpenCode 1.19.0.
    const { z } = await import('zod');
    hooks.tool = {
      phantom_context: {
        description: 'Recupera memoria vigente y citas de código/documentación del workspace. Índice lexical reconstruible; devuelve procedencia, hashes y cobertura. Usa Read/Grep cuando ya conozcas el archivo.',
        args: { query: z.string().max(2000), path: z.string().max(1000).optional() },
        async execute(args, context) { return JSON.stringify(await post('/context', { sessionID: context.sessionID, ...args }, context.abort)); },
      },
      phantom_source: {
        description: 'Lee el fragmento de una cita de phantom_context solo si su archivo conserva el hash observado. Una cita obsoleta devuelve estado explícito, no un cuerpo mezclado con metadata vieja.',
        args: { citation: z.string().regex(/^[0-9a-f]{64}$/) },
        async execute(args, context) { return JSON.stringify(await post('/source', { sessionID: context.sessionID, ...args }, context.abort)); },
      },
    };
  }
  await post('/ready', {});
  return hooks;
}
