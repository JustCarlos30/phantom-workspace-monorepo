/**
 * Nombre de una sesión nueva: con el primer mensaje, un modelo ligero propone un título corto en una sola llamada.
 * Quién lo genera depende del proveedor de la sesión y de lo que haya en el equipo: una sesión de Claude Code usa
 * `claude -p --model haiku`; una de OpenCode, `opencode run -m <modelo ligero de OpenRouter>` (el del
 * configurador de modelos). Si el binario preferido no está, se prueba el otro. El proceso es de una sola vez:
 * termina con su respuesta o muere a los 30 s; no queda nada vivo. Ante cualquier fallo no se inventa un nombre:
 * la sesión conserva «Nueva sesión» y se informa.
 */
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';

/** El título con el que nacen las sesiones; solo uno así se renombra solo. */
export const DEFAULT_SESSION_TITLE = 'Nueva sesión';
const TITLE_TIMEOUT_MS = 30_000;
const TITLE_MAX = 60;
/** Del mensaje solo se lee el principio: basta para saber de qué va y no manda un texto enorme. */
const MESSAGE_MAX = 1_500;

export type TitleRunner = (prompt: string) => Promise<string>;

/** Lanza una CLI una vez, con el mensaje por stdin: nunca como argumento, así que no puede pasar por una opción. */
function oneShot(bin: string, args: string[]): TitleRunner {
  return prompt => new Promise((resolve, reject) => {
    // Fuera de cualquier proyecto: OpenCode no carga la configuración ni el MCP del repositorio para un título.
    const child = execFile(bin, args, { cwd: tmpdir(), timeout: TITLE_TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const last = String(stderr).trim().split('\n').at(-1);
      reject(Object.assign(new Error(last ? `${error.message.split('\n')[0]}: ${last}` : error.message), { code: (error as NodeJS.ErrnoException).code }));
    });
    child.stdin?.end(prompt);
  });
}

export interface TitleEngines {
  /** Modelo ligero de OpenRouter para `opencode run` (`openrouter/<autor>/<modelo>`). */
  opencodeModel: string;
  claudeBin?: string;
  opencodeBin?: string;
}

export const claudeTitleRunner = (bin = 'claude'): TitleRunner => oneShot(bin, ['-p', '--model', 'haiku', '--tools', '']);
export const opencodeTitleRunner = (model: string, bin = 'opencode'): TitleRunner => oneShot(bin, ['run', '--pure', '-m', model]);

/**
 * El generador para una sesión de `provider`: primero el de su motor y, si su binario no existe (ENOENT), el otro.
 * Codex no tiene llamada de una sola vez aquí: usa Claude Code o, sin él, OpenCode.
 */
export function titleRunnerFor(provider: string, engines: TitleEngines): TitleRunner {
  const claude = claudeTitleRunner(engines.claudeBin), opencode = opencodeTitleRunner(engines.opencodeModel, engines.opencodeBin);
  const order = provider === 'opencode' ? [opencode, claude] : [claude, opencode];
  return async prompt => {
    let missing: unknown;
    for (const run of order) {
      try { return await run(prompt); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        missing = error;
      }
    }
    throw new Error(`No hay claude ni opencode en el PATH para nombrar la sesión (${missing instanceof Error ? missing.message : String(missing)})`);
  };
}

/** Lo que devuelve el modelo, en una línea y sin comillas ni punto final; vacío si no sirve. */
export function cleanTitle(raw: string): string {
  const line = raw.trim().split('\n').find(item => item.trim()) ?? '';
  return line.replace(/^["'«“`*#\s]+/, '').replace(/^(título|title)\s*:\s*/i, '').replace(/^["'«“`*#\s]+|["'»”`*\s.]+$/g, '').replace(/\s+/g, ' ').slice(0, TITLE_MAX).trim();
}

const instruction = (message: string) =>
  `Pon un título corto (2 a 6 palabras, en el idioma del mensaje, sin comillas ni punto final) a una sesión de trabajo que empieza con este mensaje. Responde solo con el título.\n\nMensaje:\n${message.slice(0, MESSAGE_MAX)}`;

/** Propone el título de una sesión a partir de su primer mensaje. Falla si no hay respuesta utilizable. */
export async function proposeTitle(message: string, run: TitleRunner = claudeTitleRunner()): Promise<string> {
  const title = cleanTitle(await run(instruction(message)));
  if (!title) throw new Error('El modelo no devolvió un título');
  return title;
}
