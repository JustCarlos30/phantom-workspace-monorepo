// Puente fijo del experimento; el piloto no depende de plugins en desarrollo.
export default async function skillPilotBridge() {
  const url = process.env.PHANTOM_CONTROL_URL, token = process.env.PHANTOM_CONTROL_TOKEN;
  if (!url || !token) throw new Error('Falta el control del piloto');
  async function post(endpoint, data) {
    const response = await fetch(`${url}${endpoint}`, { method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Piloto: ${await response.text()}`);
  }
  await post('/hello', {});
  const hooks = {
    'chat.params': async input => post('/model', { sessionID: input.sessionID, model: input.model?.id }),
    'tool.execute.before': async (input, output) => post('/before', { ...input, args: output.args }),
    'tool.execute.after': async (input, output) => post('/after', { ...input, output: output.output?.slice(0, 100000), metadata: output.metadata }),
  };
  await post('/ready', {});
  return hooks;
}
