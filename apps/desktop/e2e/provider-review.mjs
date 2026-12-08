// Doble del modelo para la revisión de sesiones. La sesión edita de verdad los archivos de su carpeta de trabajo
// (su worktree en el host); el coordinador responde con la orden `review.open`. Host, Git, IPC y app son reales.
import { readFile, writeFile } from 'node:fs/promises';

const FIRST = /revisión E2E/, FIXES = /Revisé tus cambios en /, OPEN = /abre la revisión/i;
const replace = async (file, change) => { const before = await readFile(file, 'utf8'), after = change(before); if (after === before) throw new Error(`El doble no encontró qué editar en ${file}`); await writeFile(file, after); };

/** Atiende el turno si es de este recorrido; si no, devuelve false y sigue el doble general. */
export async function reviewDouble(prompt, emit) {
  // Solo cuenta lo escrito tras un bloque de estado real: el preámbulo del coordinador nombra `<mesa-estado>` y la
  // orden «abre la revisión…», y el mensaje que reinicia el hilo lo trae sin bloque (lo atiende el doble general).
  const desk = /<mesa-estado turno="[^"]*">\n(.*)\n<\/mesa-estado>/.exec(prompt);
  if (desk && OPEN.test(prompt.slice(desk.index + desk[0].length))) {
    const state = JSON.parse(desk[1]);
    const session = state.sesiones.find(item => item.title === 'Sesión de revisión');
    const text = session ? `Te abro sus cambios.\n\n\`\`\`phantom-mesa\n${JSON.stringify({ orders: [{ do: 'review.open', id: session.id }] })}\n\`\`\`` : 'No veo esa sesión en la mesa.';
    emit({ type: 'system', subtype: 'init', session_id: 'e2e-coordinator', model: 'sonnet' });
    emit({ type: 'assistant', message: { id: `reply-${Date.now()}`, role: 'assistant', model: 'sonnet', content: [{ type: 'text', text }], usage: { input_tokens: 1900, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 100 } } });
    emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'e2e-coordinator', result: text, duration_ms: 1, total_cost_usd: 0, modelUsage: { sonnet: { contextWindow: 200000 } } });
    return true;
  }
  if (prompt.includes('<mesa-estado') || prompt.includes('<phantom-coordinador>')) return false;
  const fixes = FIXES.test(prompt);
  if (!fixes && !FIRST.test(prompt)) return false;
  const edits = fixes
    ? [['notas.txt', text => text.replace('nota 2 corregida', 'nota 2 revisada')]]
    : [['sum.mjs', text => text.replace('a - b', 'a + b')], ['notas.txt', text => text.replace('nota 2\n', 'nota 2 corregida\n').replace('nota 18\n', 'nota 18 que sobra\n')]];
  const said = fixes ? 'Atendí tu comentario en notas.txt.' : 'Dejé los cambios listos para revisar.';
  emit({ type: 'system', subtype: 'init', session_id: 'e2e-review', model: 'sonnet' });
  const content = [];
  for (const [index, [file, change]] of edits.entries()) { await replace(file, change); content.push({ type: 'tool_use', id: `edit-${Date.now()}-${index}`, name: 'Edit', input: { file_path: file } }); }
  emit({ type: 'assistant', message: { id: `review-${Date.now()}`, role: 'assistant', model: 'sonnet', content: [...content, { type: 'text', text: said }] } });
  emit({ type: 'user', message: { role: 'user', content: content.map(block => ({ type: 'tool_result', tool_use_id: block.id, content: 'ok' })) } });
  emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'e2e-review', result: said, duration_ms: 1, total_cost_usd: 0 });
  return true;
}
