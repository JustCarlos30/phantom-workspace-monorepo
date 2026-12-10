import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadModule } from './load.mjs';
const { proposeTitle, titleRunnerFor, cleanTitle } = await loadModule('../src/main/session-title.ts');

/** Un binario de mentira: apunta sus argumentos y su stdin, y responde lo que se le diga (o falla con `exit`). */
async function fakeBin(dir, name, { answer = '', exit = 0 } = {}) {
  const file = join(dir, name);
  await writeFile(file, `#!/bin/sh\nprintf '%s\\n' "$@" > "${file}.args"\ncat > "${file}.stdin"\nprintf '%s\\n' '${answer}'\nexit ${exit}\n`);
  await chmod(file, 0o755);
  return { file, args: async () => (await readFile(`${file}.args`, 'utf8')).replace(/\n$/, '').split('\n'), stdin: () => readFile(`${file}.stdin`, 'utf8') };
}

async function workdir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'phantom-title-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

const MODEL = 'openrouter/google/gemini-3.1-flash-lite';

test('una sesión de OpenCode se titula con `opencode run` y el modelo ligero de OpenRouter; el mensaje va por stdin', async t => {
  const dir = await workdir(t);
  const opencode = await fakeBin(dir, 'opencode', { answer: '"Arreglar el login."' });
  const claude = await fakeBin(dir, 'claude', { answer: 'no debería usarse' });
  const title = await proposeTitle('arregla el login; --model rm -rf', titleRunnerFor('opencode', { opencodeModel: MODEL, opencodeBin: opencode.file, claudeBin: claude.file }));
  assert.equal(title, 'Arreglar el login');
  assert.deepEqual(await opencode.args(), ['run', '--pure', '-m', MODEL]);
  assert.match(await opencode.stdin(), /Mensaje:\narregla el login; --model rm -rf/);
  await assert.rejects(readFile(`${claude.file}.args`), /ENOENT/, 'Claude no se lanza');
});

test('una sesión de Claude Code se titula con `claude -p --model haiku`', async t => {
  const dir = await workdir(t);
  const claude = await fakeBin(dir, 'claude', { answer: 'Título: Plan de pruebas' });
  const title = await proposeTitle('haz un plan de pruebas', titleRunnerFor('claude', { opencodeModel: MODEL, claudeBin: claude.file, opencodeBin: join(dir, 'no-existe') }));
  assert.equal(title, 'Plan de pruebas');
  assert.deepEqual(await claude.args(), ['-p', '--model', 'haiku', '--tools', '']);
});

test('sin el binario del motor de la sesión se usa el otro; si falla de verdad, no se prueba otro ni se inventa título', async t => {
  const dir = await workdir(t);
  const opencode = await fakeBin(dir, 'opencode', { answer: 'Revisar cuotas' });
  assert.equal(await proposeTitle('revisa las cuotas', titleRunnerFor('claude', { opencodeModel: MODEL, claudeBin: join(dir, 'sin-claude'), opencodeBin: opencode.file })), 'Revisar cuotas');
  assert.equal(await proposeTitle('revisa las cuotas', titleRunnerFor('codex', { opencodeModel: MODEL, claudeBin: join(dir, 'sin-claude'), opencodeBin: opencode.file })), 'Revisar cuotas', 'Codex usa Claude o, sin él, OpenCode');

  const broken = await fakeBin(dir, 'opencode-roto', { answer: '', exit: 3 });
  const claude = await fakeBin(dir, 'claude', { answer: 'No debería usarse' });
  await assert.rejects(proposeTitle('hola', titleRunnerFor('opencode', { opencodeModel: MODEL, opencodeBin: broken.file, claudeBin: claude.file })), /Command failed/);
  await assert.rejects(readFile(`${claude.file}.args`), /ENOENT/, 'un fallo del modelo no cambia de motor');

  await assert.rejects(proposeTitle('hola', titleRunnerFor('opencode', { opencodeModel: MODEL, opencodeBin: join(dir, 'a'), claudeBin: join(dir, 'b') })), /No hay claude ni opencode/);
  const empty = await fakeBin(dir, 'vacio', { answer: '   ' });
  await assert.rejects(proposeTitle('hola', titleRunnerFor('opencode', { opencodeModel: MODEL, opencodeBin: empty.file })), /no devolvió un título/);
});

test('el título se limpia: una línea, sin comillas, prefijo ni punto final', () => {
  assert.equal(cleanTitle('\n«Configurar modelos».\nexplicación'), 'Configurar modelos');
  assert.equal(cleanTitle('**Title: Migrar ajustes**'), 'Migrar ajustes');
});
