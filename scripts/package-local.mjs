import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { packageRoot, parsePackResult } from '../src/package-info.mjs';

const destination = path.resolve(process.argv[2] ?? path.join(packageRoot, '.phantom/packages'));
await mkdir(destination, { recursive: true, mode: 0o700 });
const packed = parsePackResult(execFileSync('npm', ['pack', '--json', '--pack-destination', destination], { cwd: packageRoot, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
if (!packed || packed.files.some(f => /(^|\/)(\.phantom|node_modules|reports|research_notes)(\/|$)|\.sqlite(?:-|$)|(^|\/)\.env(?:\.|$)/.test(f.path))) throw new Error('El paquete contiene archivos ajenos a la distribución');
await writeFile(path.join(destination, `${packed.name}-${packed.version}.manifest.json`), JSON.stringify(packed, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ package: path.join(destination, packed.filename), version: packed.version, files: packed.files.length, size: packed.size, integrity: packed.integrity }, null, 2));
