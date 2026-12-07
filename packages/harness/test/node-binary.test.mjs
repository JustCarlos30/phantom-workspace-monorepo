import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nodeBinary } from '../src/node-binary.mjs';

test('nodeBinary: PHANTOM_NODE manda; fuera de Electron es process.execPath', () => {
  assert.equal(nodeBinary({ PHANTOM_NODE: '/opt/node' }, { electron: true }), '/opt/node');
  assert.equal(nodeBinary({}, { electron: false }), process.execPath);
});

test('nodeBinary: bajo Electron resuelve node del PATH a ruta absoluta y falla claro si no hay', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'phantom-node-'));
  const file = path.join(dir, 'node'); await writeFile(file, '#!/bin/sh\n'); await chmod(file, 0o755);
  assert.equal(nodeBinary({ PATH: `/nonexistent${path.delimiter}${dir}` }, { electron: true }), file);
  assert.throws(() => nodeBinary({ PATH: '/nonexistent' }, { electron: true }), /PHANTOM_NODE/);
});
