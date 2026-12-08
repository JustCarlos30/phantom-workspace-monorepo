/**
 * Nombre de una sesión nueva: con el primer mensaje, `claude -p` (una sola llamada, modelo ligero) propone un
 * título corto. El proceso es de una sola vez: termina con su respuesta o muere a los 30 s; no queda nada vivo.
 * Sin `claude` o ante cualquier fallo no se inventa un nombre: la sesión conserva «Nueva sesión» y se informa.
 */
import { execFile } from 'node:child_process';

/** El título con el que nacen las sesiones; solo uno así se renombra solo. */
export const DEFAULT_SESSION_TITLE = 'Nueva sesión';
const TITLE_TIMEOUT_MS = 30_000;
const TITLE_MAX = 60;
/** Del mensaje solo se lee el principio: basta para saber de qué va y no manda un texto enorme. */
const MESSAGE_MAX = 1_500;

export type TitleRunner = (prompt: string) => Promise<string>;

const runClaude: TitleRunner = (prompt) =>
  new Promise((resolve, reject) => {
    // El mensaje va por stdin: nunca como argumento, así que no puede pasar por opción de la línea de órdenes.
    const child = execFile('claude', ['-p', '--model', 'haiku', '--tools', ''], { timeout: TITLE_TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const last = String(stderr).trim().split('\n').at(-1);
      reject(new Error(last ? `${error.message.split('\n')[0]}: ${last}` : error.message));
    });
    child.stdin?.end(prompt);
  });

/** Lo que devuelve el modelo, en una línea y sin comillas ni punto final; vacío si no sirve. */
export function cleanTitle(raw: string): string {
  const line = raw.trim().split('\n').find(item => item.trim()) ?? '';
  return line.replace(/^["'«“`*#\s]+/, '').replace(/^(título|title)\s*:\s*/i, '').replace(/^["'«“`*#\s]+|["'»”`*\s.]+$/g, '').replace(/\s+/g, ' ').slice(0, TITLE_MAX).trim();
}

const instruction = (message: string) =>
  `Pon un título corto (2 a 6 palabras, en el idioma del mensaje, sin comillas ni punto final) a una sesión de trabajo que empieza con este mensaje. Responde solo con el título.\n\nMensaje:\n${message.slice(0, MESSAGE_MAX)}`;

/** Propone el título de una sesión a partir de su primer mensaje. Falla si no hay respuesta utilizable. */
export async function proposeTitle(message: string, run: TitleRunner = runClaude): Promise<string> {
  const title = cleanTitle(await run(instruction(message)));
  if (!title) throw new Error('El modelo no devolvió un título');
  return title;
}
