// Guardia de PreToolUse para Bash: en el checkout compartido (rama main) deniega comandos git que descartan
// trabajo ajeno sin avisar. Nunca decide por fallo propio: ante cualquier duda no deniega.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export function sharedCheckout(cwd) {
  try {
    return execFileSync('git', ['--no-optional-locks', '-C', cwd, 'symbolic-ref', '--short', 'HEAD'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'main';
  } catch { return false; }
}

const MOTIVO = 'main es un checkout compartido y otras sesiones trabajan en él; este comando descartaría trabajo sin etiquetar. '
  + 'Trabaja en un worktree propio (`git worktree add <tmp> HEAD`) o guarda tus cambios con `git diff > parche`.';
const unquote = token => token.replace(/^(['"])(.*)\1$/, '$2');
const has = (args, ...names) => args.some(arg => names.includes(arg) || names.some(name => name.startsWith('--') && arg.startsWith(`${name}=`)));

function risky(sub, args) {
  switch (sub) {
    case 'checkout': return args.includes('--') || args.includes('.');
    case 'restore': return !has(args, '--staged', '-S');
    case 'reset': return args.includes('--hard');
    case 'clean': return args.includes('--force') || args.some(arg => /^-[a-zA-Z]*f/.test(arg));
    case 'stash': {
      const first = args.find(arg => !arg.startsWith('-'));
      return (first === undefined || first === 'push') && !args.some(arg => arg === '-m' || arg === '--message' || arg.startsWith('--message=') || /^-[a-zA-Z]*m/.test(arg) && !arg.startsWith('--'));
    }
    default: return false;
  }
}

export function guardBash({ command, cwd } = {}) {
  if (typeof command !== 'string' || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
  let dir = cwd;
  const cache = new Map(), shared = target => { if (!cache.has(target)) cache.set(target, sharedCheckout(target)); return cache.get(target); };
  for (const segment of command.split(/&&|\|\||;|\|/)) {
    let tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    if (tokens[0] === 'rtk') tokens = tokens.slice(1);
    if (tokens[0] === 'cd' && tokens[1]) { dir = path.resolve(dir, tokens[1]); continue; }
    if (tokens[0] !== 'git') continue;
    let target = dir, i = 1;
    for (; i < tokens.length && tokens[i].startsWith('-'); i++) {
      if (tokens[i] === '-C' && tokens[i + 1]) target = path.resolve(target, tokens[++i]);
      else if (tokens[i] === '-c') i++;
    }
    const sub = tokens[i];
    if (sub && risky(sub, tokens.slice(i + 1)) && shared(target)) return { deny: MOTIVO };
  }
  return null;
}
