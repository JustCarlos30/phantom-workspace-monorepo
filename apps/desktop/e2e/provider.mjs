// Doble de la frontera de IA. Registro, gate, procesos, edición, checks y persistencia siguen siendo reales.
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { sessionTurn } from './session-provider.mjs';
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
  // El recorrido de revisión de sesiones tiene su propio doble (provider-review.mjs).
  if (await (await import('./provider-review.mjs')).reviewDouble(prompt, emit)) return;
  if (prompt.includes('<phantom-coordinador>') || prompt.includes('<mesa-estado')) { await coordinatorTurn(prompt, emit); return; }
  // Sesión completa (subagente, turno lento, eco): `session-provider.mjs`.
  if (await sessionTurn(prompt, emit)) return;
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

// El coordinador determinista: responde con órdenes de mesa reales y reporta el uso de contexto como lo hace el motor.
async function coordinatorTurn(prompt, emit) {
  const desk = /<mesa-estado turno="[^"]*">\n(.*)\n<\/mesa-estado>/.exec(prompt);
  const state = desk ? JSON.parse(desk[1]) : { sesiones: [] };
  const block = orders => '```phantom-mesa\n' + JSON.stringify({ orders }) + '\n```';
  // Lo que escribió la persona va tras el estado de la mesa; el preámbulo también nombra las órdenes.
  const asked = prompt.slice(prompt.lastIndexOf('</mesa-estado>') + 1);
  let text, tokens = 2000;
  // Historial, resultados de órdenes y detener: `provider-coordinator.mjs`.
  const extra = desk ? await (await import('./provider-coordinator.mjs')).coordinatorExtra(asked, state, block) : undefined;
  if (extra) text = extra.text;
  else if (prompt.includes('se va a reiniciar')) text = 'Guardé la decisión del despliegue.\n<resumen-hilo>\nCarlos pidió preparar el despliegue; quedó abierta la sesión «Plan de despliegue».\n</resumen-hilo>';
  // El hilo nuevo solo arranca «bajo» si trae el resumen del anterior: sin él, el uso reportado delata la pérdida.
  else if (prompt.includes('el hilo anterior se reinició')) { text = 'Listo'; if (!prompt.includes('quedó abierta la sesión «Plan de despliegue»')) tokens = 100000; }
  else if (/cierra/i.test(asked)) {
    const session = state.sesiones.find(item => item.title === 'Plan de despliegue');
    text = session ? `Cierro la sesión del despliegue cuando me digas.\n\n${block([{ do: 'session.close', id: session.id }, { do: 'shell.run', command: 'rm -rf .' }])}` : 'No veo esa sesión en la mesa.';
  } else { text = `Abro una sesión para el despliegue.\n\n${block([{ do: 'session.new', title: 'Plan de despliegue' }])}`; tokens = 170000; }
  emit({ type: 'system', subtype: 'init', session_id: 'e2e-coordinator', model: 'sonnet' });
  emit({ type: 'assistant', message: { id: `reply-${Date.now()}`, role: 'assistant', model: 'sonnet', content: [{ type: 'text', text }], usage: { input_tokens: tokens - 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 100 } } });
  emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'e2e-coordinator', result: text, duration_ms: 1, total_cost_usd: 0, modelUsage: { sonnet: { contextWindow: 200000 } } });
}
