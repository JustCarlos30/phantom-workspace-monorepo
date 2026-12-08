// Empaqueta la app de escritorio: compila, prepara una carpeta mínima (sin node_modules) y la envuelve con el
// Electron instalado. No instala nada en el sistema: el resultado queda en apps/desktop/dist/.
//   node scripts/package.mjs [--platform linux|darwin] [--arch x64|arm64] [--skip-build]
import { packager } from '@electron/packager';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { chmod, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const repo = path.resolve(root, '../..');
const args = process.argv.slice(2);
const option = (name, fallback) => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : fallback; };
const platform = option('platform', process.platform), arch = option('arch', process.arch);
if (!['linux', 'darwin'].includes(platform)) throw new Error(`Plataforma sin preparar: ${platform}. Usa linux o darwin.`);

const PRODUCT = 'Phantom Workspace', EXECUTABLE = 'phantom-desktop';

const metadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const electronVersion = require('electron/package.json').version;
const dist = path.join(root, 'dist'), stage = path.join(dist, 'stage');
const exists = async file => { try { await stat(file); return true; } catch { return false; } };

if (!args.includes('--skip-build')) execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });

// La carpeta que se empaqueta: el renderer y el preload tal como salen del build, y el main con sus dos
// dependencias de ejecución (zod y el contrato puro del harness) dentro del archivo. Así el paquete no lleva
// node_modules ni depende del hoisting del monorepo.
await rm(stage, { recursive: true, force: true });
await mkdir(path.join(stage, 'out/main'), { recursive: true });
for (const part of ['preload', 'renderer']) await cp(path.join(root, 'out', part), path.join(stage, 'out', part), { recursive: true });
await build({
  entryPoints: [path.join(root, 'out/main/index.js')], outfile: path.join(stage, 'out/main/index.js'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], logLevel: 'warning',
});
await writeFile(path.join(stage, 'package.json'), `${JSON.stringify({
  // El mismo nombre que en desarrollo: la app empaquetada comparte perfil (~/.config/phantom-desktop) e instancia única.
  name: metadata.name, version: metadata.version, description: metadata.description, main: metadata.main, private: true,
}, null, 2)}\n`);

const git = (...gitArgs) => { try { return execFileSync('git', ['--no-optional-locks', '-C', repo, ...gitArgs], { encoding: 'utf8' }).trim(); } catch { return null; } };
const icns = path.join(root, 'build/icon.icns');
const outputs = await packager({
  dir: stage, out: dist, overwrite: true, quiet: true,
  name: PRODUCT, executableName: EXECUTABLE, platform, arch, electronVersion,
  appVersion: metadata.version, asar: true, prune: false,
  // El icono de la bandeja y de las notificaciones se lee de resources/, fuera del asar.
  extraResource: [path.join(root, 'build/icon.png')],
  // macOS (sin probar): identidad del bundle, categoría y el motivo del permiso de micrófono (dictado).
  appBundleId: 'dev.phantom.workspace', appCategoryType: 'public.app-category.developer-tools',
  extendInfo: { NSMicrophoneUsageDescription: 'Phantom Workspace usa el micrófono para el dictado; el audio no sale del equipo.' },
  ...(platform === 'darwin' && await exists(icns) ? { icon: icns } : {}),
});
await rm(stage, { recursive: true, force: true });

for (const output of outputs) {
  const info = { version: metadata.version, electron: electronVersion, node: process.version, platform: `${platform}-${arch}`, builtAt: new Date().toISOString(),
    source: { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: Boolean(git('status', '--porcelain')) } };
  await writeFile(path.join(output, 'BUILD.json'), `${JSON.stringify(info, null, 2)}\n`);
  if (platform === 'linux') {
    const executable = path.join(output, EXECUTABLE);
    await chmod(executable, 0o755);
    // Entrada de escritorio con las rutas de este paquete. Queda junto al paquete; instalarla es decisión de
    // quien lo usa (packaging/install-desktop.sh).
    const template = await readFile(path.join(root, 'packaging/phantom-desktop.desktop.in'), 'utf8');
    const entry = template.replaceAll('@EXEC@', executable).replaceAll('@ICON@', path.join(output, 'resources/icon.png'));
    await writeFile(path.join(output, 'phantom-desktop.desktop'), entry, { mode: 0o644 });
    console.log(`Paquete listo: ${executable}`);
  } else console.log(`Paquete listo (sin probar en macOS): ${output}`);
}
