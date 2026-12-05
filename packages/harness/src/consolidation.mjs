// Compuerta de consolidación (hook Stop): si la sesión cambió código y no guardó ni justificó nada en memoria,
// se le pide una vez, antes de cerrar, que decida add/edit/noop. Lee el transcript local que Claude Code indica.
import { open, realpath } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const TEST = /\b(node\s+--test|npm\s+(run\s+)?test|npx\s+(vitest|jest|playwright)|vitest|jest|pytest|cargo\s+test|go\s+test)\b/;
const FAILED = /(\bfail(ed|ing|ures?)?\b\s*[:=]?\s*[1-9]|✖|\bnot ok\b|\bFAIL\b|\d+\s+failed)/;
const CLOSING = /memoria:\s*(add|edit|retire|noop)/i;
const MAX_BYTES = 4 * 1024 * 1024;

const resultText = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(c => c?.text ?? '').join('\n') : '';

// Resumen de lo que hizo la sesión, solo del hilo principal (sin subagentes).
export function analyzeTranscript(text) {
  const edits = new Set(), tests = new Map(), outcomes = [];
  let memoryWrites = 0, lastText = '', shell = false;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let entry; try { entry = JSON.parse(line); } catch { continue; }
    if (entry.isSidechain || !Array.isArray(entry.message?.content)) continue;
    for (const block of entry.message.content) {
      if (entry.type === 'assistant' && block.type === 'text' && block.text?.trim()) lastText = block.text;
      if (entry.type === 'assistant' && block.type === 'tool_use') {
        if (EDIT_TOOLS.has(block.name)) { const file = block.input?.file_path ?? block.input?.notebook_path; if (typeof file === 'string') edits.add(file); }
        if (/memory_(add|edit|retire)$/.test(block.name ?? '')) memoryWrites++;
        if (block.name === 'Bash') { shell = true; if (TEST.test(block.input?.command ?? '')) tests.set(block.id, true); }
      }
      if (entry.type === 'user' && block.type === 'tool_result' && tests.has(block.tool_use_id)) outcomes.push(block.is_error || FAILED.test(resultText(block.content)) ? 'fail' : 'pass');
    }
  }
  const codeEdits = [...edits].filter(file => !/\.(md|mdx|txt)$/i.test(file));
  const firstFail = outcomes.indexOf('fail');
  return { edits: [...edits], codeEdits, shell, memoryWrites, tests: outcomes.length, fixedFailingTest: firstFail >= 0 && outcomes.slice(firstFail + 1).includes('pass'), justified: CLOSING.test(lastText) };
}

// Trabajo real = editó código (con Edit/Write o, vía Bash, lo que git ve cambiado) o una prueba pasó de fallar a pasar.
export function shouldGate(summary) { return (summary.codeEdits.length > 0 || summary.fixedFailingTest) && summary.memoryWrites === 0 && !summary.justified; }

// Ediciones hechas con Bash (sed, echo >, scripts) no aparecen como Edit: se suman los archivos de código que git ve
// modificados en el repo de la sesión. Puede incluir cambios previos a la sesión; el costo es una pregunta de más.
export function gitChangedCode(cwd) {
  try {
    const out = execFileSync('git', ['--no-optional-locks', '-C', cwd, 'status', '--porcelain', '-z', '--untracked-files=all'], { encoding: 'utf8', timeout: 3000, maxBuffer: 4 * 1024 * 1024 });
    return out.split('\0').filter(Boolean).map(line => line.slice(3)).filter(file => file && !/\.(md|mdx|txt)$/i.test(file)).map(file => path.join(cwd, file));
  } catch { return []; }
}

export function gateReason(summary) {
  const files = (summary.codeEdits.length ? summary.codeEdits : ['código']).slice(0, 4).map(f => path.basename(f)).join(', ') + (summary.codeEdits.length > 4 ? '…' : '');
  return `Antes de cerrar, decide la memoria de esta sesión (Phantom). Cambiaste código (${files})${summary.fixedFailingTest ? ' y una prueba pasó de fallar a pasar' : ''}. ` +
    '¿Hubo un bug, una trampa o una medición que evite investigar de nuevo? Si sí: mcp__phantom__memory_add con kind fact, space project, scope estrecho y evidence a los archivos; ' +
    'si ya existía, mcp__phantom__memory_edit con su revisión. Si no: no guardes nada. En ambos casos termina con una línea «memoria: add <key>» o «memoria: noop (motivo)».';
}

// Solo transcripts de Claude Code del propio usuario: ruta real dentro de las carpetas de proyectos.
export async function readTranscript(file, { roots = defaultTranscriptRoots() } = {}) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !file.endsWith('.jsonl')) return null;
  let real; try { real = await realpath(file); } catch { return null; }
  const allowed = await Promise.all(roots.map(root => realpath(root).catch(() => null)));
  if (!allowed.some(root => root && real.startsWith(root + path.sep))) return null;
  const handle = await open(real, 'r');
  try {
    const { size } = await handle.stat(), start = Math.max(0, size - MAX_BYTES), buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);
    const text = buffer.toString('utf8');
    return start ? text.slice(text.indexOf('\n') + 1) : text;
  } finally { await handle.close(); }
}

export const defaultTranscriptRoots = (env = process.env, home = homedir()) =>
  [path.join(home, '.claude/projects'), ...(env.CLAUDE_CONFIG_DIR ? [path.join(path.resolve(env.CLAUDE_CONFIG_DIR), 'projects')] : [])];
