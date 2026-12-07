import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { packageRoot, packageInfo, parsePackResult } from '../../src/package-info.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';

const exec = promisify(execFile);
test('el tgz instala un ejecutable independiente con MCP, plantillas y desinstalación', { timeout: 120000 }, async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'phantom-package-')); t.after(() => rm(temp, { recursive: true, force: true }));
  const output = path.join(temp, 'packages'), prefix = path.join(temp, 'prefix'), home = path.join(temp, 'home'), data = path.join(temp, 'state');
  await mkdir(output); await mkdir(home);
  const { stdout } = await exec('npm', ['pack', '--json', '--pack-destination', output], { cwd: packageRoot, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  const packed = parsePackResult(stdout), files = packed.files.map(f => f.path), info = await packageInfo();
  for (const file of ['bin/phantom.mjs', 'src/installation.mjs', 'src/toolkit-mcp.mjs', 'src/knowledge-schema.mjs', 'src/skills.mjs', 'src/coordination.mjs', 'src/worktrees.mjs', 'scripts/demo-coordination.mjs', 'examples/coordinated.json', 'examples/coordinated-provider.mjs', 'integrations/opencode/guard.mjs', 'toolkit/phantom/SKILL.md', 'toolkit/phantom/references/usage.md', 'INSTALL.md', 'COORDINATION.md']) assert.ok(files.includes(file), file);
  for (const file of ['src/recovery.mjs', 'src/managed-process.mjs', 'src/process-identity.mjs', 'src/context-delivery.mjs', 'integrations/process/guardian.mjs', 'RECOVERY.md']) assert.ok(files.includes(file), file);
  for (const file of ['src/contract-schema.mjs', 'src/path-rules.mjs', 'src/engine-connection.mjs', 'src/task-protocol.mjs', 'src/task-vocabulary.mjs']) assert.ok(files.includes(file), file);
  assert.equal(files.some(f => /(^|\/)(\.phantom|node_modules|test|reports|research_notes)(\/|$)|\.sqlite|(^|\/)\.env(?:\.|$)/.test(f)), false);
  await exec('npm', ['install', '--global', '--prefix', prefix, path.join(output, packed.filename), '--ignore-scripts', '--no-audit', '--no-fund', '--offline'], { timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
  const binary = path.join(prefix, 'bin/phantom'), installed = await realpath(binary);
  assert.ok(installed.startsWith(prefix)); assert.equal(installed.startsWith(packageRoot), false);
  const env = { PATH: process.env.PATH, HOME: home, LANG: 'C.UTF-8', CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), XDG_CONFIG_HOME: path.join(home, 'config') };
  const run = async (...args) => JSON.parse((await exec(binary, [...args, '--data', data, '--json'], { cwd: home, env, timeout: 20000 })).stdout);
  assert.equal((await run('version')).version, info.version);
  assert.equal((await run('install', '--target', 'all', '--user')).targets.length, 3);
  const status = await run('install-status', '--target', 'all', '--user'); assert.ok(status.clients.every(c => c.healthy));
  const config = JSON.parse(await readFile(path.join(home, 'claude/.claude.json'), 'utf8'));
  assert.equal(await realpath(config.mcpServers.phantom.args[0]), installed);

  const child = spawn(process.execPath, [installed, 'mcp', '--data', data], { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout });
  const response = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('El MCP empaquetado no respondió')), 10000);
    lines.on('line', line => { const value = JSON.parse(line); if (value.id === 2) { clearTimeout(timeout); resolve(value); } });
    child.once('error', reject);
  });
  const exited = new Promise(resolve => child.once('exit', resolve));
  child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}\n');
  child.stdin.write('{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"tasks","arguments":{"operation":"runtime"}}}\n');
  const packet = await response; assert.equal(packet.error, undefined); assert.notEqual(packet.result.isError, true);
  const runtime = JSON.parse(packet.result.content[0].text); assert.equal(await realpath(runtime.cli[1]), installed); assert.equal(runtime.managedEngine, 'opencode');
  child.stdin.end(); assert.equal(await exited, 0); lines.close();

  // Ejecutar también desde la copia extraída: sus dependencias y el SDK del
  // perfil gestionado deben funcionar sin resolver módulos desde el checkout.
  const root = path.join(temp, 'repo'); await mkdir(root);
  await exec('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
  await writeFile(path.join(root, 'check.mjs'), "import assert from 'node:assert/strict'; import { sum } from './sum.mjs'; assert.equal(sum(2, 3), 5);\n");
  const installedRoot = path.dirname(path.dirname(installed));
  const consumer = createRequire(path.join(installedRoot, 'package.json'));
  const protocol = await import(pathToFileURL(consumer.resolve('phantom-harness/task-protocol')));
  const vocabulary = await import(pathToFileURL(consumer.resolve('phantom-harness/task-vocabulary')));
  assert.equal(protocol.TASK_READ_VERSION, 1);
  assert.equal(vocabulary.taskTokens({ tokensSpent: null }), null);
  assert.equal(vocabulary.TASK_STATUSES.includes('superseded'), true);
  const { Store } = await import(pathToFileURL(path.join(installedRoot, 'src/store.mjs')));
  const { execute } = await import(pathToFileURL(path.join(installedRoot, 'src/runtime.mjs')));
  const store = new Store(path.join(temp, 'execution/store.sqlite'));
  const mock = await scriptedProvider(root);
  try {
    const task = store.create({ goal: 'Corregir sum para sumar ambos números', lane: 'direct', workspace: root,
      scope: ['sum.mjs'], checks: [{ name: 'Suma', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }],
      budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
    const result = await execute(store, task.id, { model: 'fixture/fixture-model', provider: mock.config,
      artifacts: path.join(temp, 'artifacts'), knowledge: false, skills: false,
      env: { OPENCODE_DB: path.join(temp, 'engine.sqlite'), OPENCODE_DISABLE_MODELS_FETCH: '1',
        npm_config_registry: 'http://127.0.0.1:1', npm_config_offline: 'true' } });
    assert.equal(result.status, 'completed', result.reason);
    await exec(process.execPath, ['check.mjs'], { cwd: root });
  } finally { store.close(); await mock.close(); }
  await run('uninstall', '--target', 'all', '--user');
  assert.ok((await run('install-status', '--target', 'all', '--user')).clients.every(c => !c.installed));
});
