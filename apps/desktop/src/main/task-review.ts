import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import type { HarnessTaskDocument } from '../shared/harness';
import type { Review, ReviewFile, Hunk } from '@ds/patterns/review';
import type { ProjectDocument } from '../shared/workspace';
import { harnessData } from './harness';

function patchPath(value: string) {
  let name = value;
  if (name.startsWith('"')) {
    if (!name.endsWith('"')) throw new Error('Ruta Git sin cerrar');
    const bytes: number[] = [], escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"' };
    for (let i = 1; i < name.length - 1;) {
      if (name[i] === '\\') {
        i++;
        const octal = /^[0-7]{1,3}/.exec(name.slice(i));
        if (octal) { bytes.push(Number.parseInt(octal[0], 8)); i += octal[0].length; }
        else { const escaped = escapes[name[i++]!]; if (escaped === undefined) throw new Error('Escape Git inválido'); bytes.push(...Buffer.from(escaped)); }
      } else { const char = String.fromCodePoint(name.codePointAt(i)!); bytes.push(...Buffer.from(char)); i += char.length; }
    }
    name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes));
  }
  if (name === '/dev/null') return null;
  name = name.replace(/^(before|after)\//, '');
  if (!name || name.includes('\0') || path.isAbsolute(name) || name.split(/[\\/]/).some(part => part === '..' || part === '.git')) throw new Error('Ruta inválida en el parche');
  return name;
}

/** Diff Git del recibo del harness, convertido a líneas de revisión sin ejecutar ni aplicar el parche. */
export function parseTaskPatch(patch: string): ReviewFile[] {
  if (/^(GIT binary patch|Binary files )/m.test(patch)) throw new Error('El parche contiene binarios; esta revisión muestra únicamente cambios de texto');
  const files: ReviewFile[] = [];
  let file: ReviewFile | undefined, hunk: Hunk | undefined, oldLine = 0, newLine = 0, before: string | null = null;
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) { file = undefined; hunk = undefined; before = null; }
    else if (!hunk && line.startsWith('--- ')) before = patchPath(line.slice(4));
    else if (!hunk && line.startsWith('+++ ')) {
      const after = patchPath(line.slice(4)), name = after ?? before;
      if (!name) throw new Error('Parche sin ruta de archivo');
      file = { id: `file-${files.length}`, path: name, kind: !before ? 'new' : !after ? 'deleted' : 'modified', hunks: [] };
      files.push(file);
    } else if (file && line.startsWith('@@ ')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
      if (!match) throw new Error('Cabecera de diff inválida');
      oldLine = Number(match[1]); newLine = Number(match[2]);
      hunk = { id: `${file.id}-hunk-${file.hunks.length}`, scope: match[3]?.trim(), lines: [] }; file.hunks.push(hunk);
    } else if (hunk && line.startsWith('+')) hunk.lines.push({ kind: 'add', new: newLine++, text: line.slice(1) });
    else if (hunk && line.startsWith('-')) hunk.lines.push({ kind: 'del', old: oldLine++, text: line.slice(1) });
    else if (hunk && line.startsWith(' ')) hunk.lines.push({ kind: 'context', old: oldLine++, new: newLine++, text: line.slice(1) });
  }
  return files;
}

export async function taskReview(document: HarnessTaskDocument, project: ProjectDocument): Promise<Review> {
  const run = document.run, proof = run?.evidence.at(-1);
  if (!run || !/^run_[a-f0-9-]+$/i.test(run.id) || typeof proof?.['patch'] !== 'string') throw new Error('Esta tarea aún no tiene un parche de verificación');
  const expected = await realpath(path.join(harnessData(), 'artifacts', run.id));
  const parent = await realpath(path.dirname(proof['patch']));
  if (!parent.startsWith(`${expected}${path.sep}`)) throw new Error('El parche está fuera de la evidencia de su ejecución');
  const handle = await open(path.join(parent, path.basename(proof['patch'])), constants.O_RDONLY | constants.O_NOFOLLOW);
  let patch: string;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 512 * 1024) throw new Error('El parche no es un texto revisable de hasta 512 KiB');
    patch = await handle.readFile('utf8');
    if (Buffer.byteLength(patch) > 512 * 1024) throw new Error('El parche creció durante su lectura');
  } finally { await handle.close(); }
  const verified = new Map(proof.checks.map(check => [check.name, check.passed]));
  const model = document.contract.model ?? '';
  return {
    sessionId: document.id, title: document.contract.goal, goal: document.contract.goal,
    provider: model.startsWith('claude-code/') ? 'claude' : model ? 'opencode' : 'terminal',
    branch: `${project.branch} (proyecto)`, base: 'Base capturada del intento', files: parseTaskPatch(patch),
    checks: document.contract.checks.map(check => ({ name: check.name, passed: verified.get(check.name) })),
  };
}
