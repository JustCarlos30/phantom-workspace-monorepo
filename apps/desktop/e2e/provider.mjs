// Doble de la frontera de IA. Registro, gate, procesos, edición, checks y persistencia siguen siendo reales.
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
export async function runProvider(config) {
  if (process.argv.includes('--version')) { console.log('9.9.9 (Proveedor E2E)'); return; }
  if (process.env.PHANTOM_CONTROL_URL) {
    process.env.FAKE_CLAUDE_SCRIPT = JSON.stringify({ steps: [
      { type: 'turn', message: { id: 'msg_e2e', model: 'sonnet', usage: { input_tokens: 3, output_tokens: 2 } } },
      { type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: 'a - b', new_string: 'a + b' } },
    ], result: { result: 'Corrección entregada al controlador' } });
    await import(pathToFileURL(config.fake)); return;
  }
  let prompt = '';
  for await (const chunk of process.stdin) prompt += chunk;
  if (!prompt.trim()) throw new Error('El proveedor E2E no recibió el pedido de la sesión');
  const emit = value => process.stdout.write(`${JSON.stringify(value)}\n`);
  emit({ type: 'system', subtype: 'init', session_id: 'e2e-conversation', model: 'sonnet' });
  let id;
  try { id = (await readFile(config.taskId, 'utf8')).trim(); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!id) {
    const task = JSON.parse(execFileSync(process.execPath, [config.cli, 'create', config.contract, '--data', config.data, '--json'], { cwd: process.cwd(), encoding: 'utf8' }));
    id = task.id; await writeFile(config.taskId, id);
  }
  const text = `Registré la tarea ${id}. Puedes ejecutarla desde su ficha.`;
  emit({ type: 'assistant', message: { id: 'reply-e2e', role: 'assistant', model: 'sonnet', content: [{ type: 'text', text }] } });
  emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'e2e-conversation', result: text, duration_ms: 1, total_cost_usd: 0 });
}
