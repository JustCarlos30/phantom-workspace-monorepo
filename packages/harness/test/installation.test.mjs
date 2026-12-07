import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse as jsonc } from 'jsonc-parser';
import { parse as toml } from 'smol-toml';
import { installToolkit, uninstallToolkit, installationStatus, clientLayout } from '../src/installation.mjs';
import { packageRoot } from '../src/package-info.mjs';

async function fixture(t, scope = 'user') {
  const base = await mkdtemp(path.join(tmpdir(), 'phantom-install-')), home = path.join(base, 'home'), workspace = path.join(base, 'project'), data = path.join(base, 'state');
  await mkdir(home); await mkdir(workspace); t.after(() => rm(base, { recursive: true, force: true }));
  const env = { CLAUDE_CONFIG_DIR: path.join(home, 'claude-profile'), CODEX_HOME: path.join(home, 'codex-profile'), XDG_CONFIG_HOME: path.join(home, 'config') };
  return { base, home, workspace, data, env, scope, target: 'all' };
}
const put = async (file, text) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, text); };
const missing = async file => { try { await lstat(file); return false; } catch (e) { if (e.code === 'ENOENT') return true; throw e; } };
const layout = (f, target) => clientLayout(target, { ...f, root: f.scope === 'user' ? f.home : f.workspace });

test('instala los tres clientes en user y project, es idempotente y retira solo sus archivos', async t => {
  for (const scope of ['user', 'project']) {
    const f = await fixture(t, scope);
    const installed = await installToolkit(f); assert.equal(installed.targets.length, 3); assert.ok(installed.changed > 0);
    assert.equal((await installToolkit(f)).changed, 0);
    const status = await installationStatus(f); assert.ok(status.clients.every(c => c.healthy));
    for (const row of status.clients) {
      const config = row.target === 'codex' ? toml(await readFile(row.config, 'utf8')) : jsonc(await readFile(row.config, 'utf8'));
      const entry = config[{ claude: 'mcpServers', codex: 'mcp_servers', opencode: 'mcp' }[row.target]].phantom;
      const argv = row.target === 'opencode' ? entry.command : [entry.command, ...entry.args];
      assert.equal(argv[0], process.execPath); assert.ok(argv.includes('mcp')); assert.ok(argv.includes(f.data));
      assert.equal(argv.includes('--workspace'), scope === 'project');
      if (row.target === 'opencode') assert.equal(config.$schema, 'https://opencode.ai/config.json');
      await put(path.join(layout(f, row.target).skillDir, 'personal.txt'), 'Contenido del usuario');
    }
    await uninstallToolkit(f);
    for (const row of status.clients) {
      assert.equal(await missing(row.config), true);
      assert.equal(await missing(path.join(layout(f, row.target).skillDir, 'SKILL.md')), true);
      assert.equal(await readFile(path.join(layout(f, row.target).skillDir, 'personal.txt'), 'utf8'), 'Contenido del usuario');
    }
    assert.ok((await installationStatus(f)).clients.every(c => !c.installed));
    assert.equal((await uninstallToolkit(f)).changed, 0);
  }
});

test('preserva servidores, preferencias y comentarios ajenos en JSON, JSONC y TOML', async t => {
  const f = await fixture(t), claude = layout(f, 'claude').candidates[0], codex = layout(f, 'codex').candidates[0], opencode = layout(f, 'opencode').candidates[0];
  const c = { theme: 'dark', mcpServers: { other: { command: 'existing', args: ['--flag'] } } };
  const x = '# Comentario personal\nmodel = "my-model"\n[mcp_servers.other]\ncommand = "existing"\nargs = []\n';
  const o = '{\n  // Comentario que se conserva\n  "model": "provider/my-model",\n  "permission": {"bash": "ask"},\n  "mcp": {"other": {"type": "local", "command": ["existing"], "enabled": false}},\n}\n';
  await put(claude, JSON.stringify(c, null, 2)); await put(codex, x); await put(opencode, o);
  await installToolkit(f);
  let codexText = await readFile(codex, 'utf8'); assert.ok(codexText.startsWith(x));
  let oc = await readFile(opencode, 'utf8'); assert.match(oc, /Comentario que se conserva/); assert.equal(jsonc(oc).permission.bash, 'ask');
  // Un cambio posterior fuera del componente propio no impide retirar Phantom.
  await writeFile(claude, JSON.stringify({ ...JSON.parse(await readFile(claude, 'utf8')), editor: 'vim' }, null, 2));
  await uninstallToolkit(f);
  assert.deepEqual(JSON.parse(await readFile(claude, 'utf8')), { ...c, editor: 'vim' });
  codexText = await readFile(codex, 'utf8'); assert.ok(codexText.startsWith(x)); assert.deepEqual(toml(codexText), toml(x));
  oc = await readFile(opencode, 'utf8'); assert.match(oc, /Comentario que se conserva/); assert.deepEqual(jsonc(oc), jsonc(o));
});

test('preflight rechaza colisiones y configuraciones inválidas antes de escribir otros clientes', async t => {
  for (const content of ['model = "keep"\n[mcp_servers.phantom]\ncommand="someone-else"\n', 'model = [invalid']) {
    const f = await fixture(t), codex = layout(f, 'codex').candidates[0]; await put(codex, content);
    await assert.rejects(installToolkit(f), /install_conflict|install_config/);
    assert.equal(await readFile(codex, 'utf8'), content);
    assert.equal(await missing(layout(f, 'claude').candidates[0]), true);
    assert.equal(await missing(path.join(f.data, 'installations.lock')), true);
    assert.equal(await missing(path.join(f.data, 'installations.json')), true);
  }
});

test('ediciones locales del bootstrap o de la entrada MCP impiden sobrescribirlas o borrarlas', async t => {
  const f = await fixture(t); await installToolkit(f);
  const skill = path.join(layout(f, 'claude').skillDir, 'SKILL.md');
  const original = await readFile(skill, 'utf8'); await writeFile(skill, original + '\nNota personal\n');
  await assert.rejects(installToolkit(f), /archivo propio fue editado/);
  await assert.rejects(uninstallToolkit(f), /skill editada/);
  assert.match(await readFile(skill, 'utf8'), /Nota personal/);
  assert.ok((await installationStatus(f)).clients.some(c => !c.healthy));
  await writeFile(skill, original);
  const config = layout(f, 'claude').candidates[0], value = JSON.parse(await readFile(config, 'utf8')); value.mcpServers.phantom.args.push('--user-change');
  await writeFile(config, JSON.stringify(value));
  await assert.rejects(uninstallToolkit(f), /entrada Phantom fue modificada/);
  assert.ok(JSON.parse(await readFile(config, 'utf8')).mcpServers.phantom.args.includes('--user-change'));
});

test('un archivo creado por Phantom no se borra entero tras recibir preferencias ajenas', async t => {
  const f = await fixture(t); f.target = 'claude'; await installToolkit(f);
  const file = layout(f, 'claude').candidates[0], value = JSON.parse(await readFile(file, 'utf8')); value.theme = 'personal';
  await writeFile(file, JSON.stringify(value)); await installToolkit(f); await uninstallToolkit(f);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { theme: 'personal' });
});

test('dry-run no crea estado ni configuración; marcadores TOML ajenos no se reinterpretan', async t => {
  const f = await fixture(t);
  const preview = await installToolkit({ ...f, dryRun: true }); assert.ok(preview.changed > 0);
  assert.equal(await missing(f.data), true); assert.equal(await missing(layout(f, 'claude').candidates[0]), true);
  const codex = layout(f, 'codex').candidates[0];
  const content = 'example = """\n# >>> phantom-harness:mcp\n[mcp_servers.phantom]\ncommand = "example"\n# <<< phantom-harness:mcp\n"""\n';
  await put(codex, content); await assert.rejects(installToolkit(f), /marcadores ajenos/);
  assert.equal(await readFile(codex, 'utf8'), content);
});

test('fuentes JSONC ambiguas se rechazan; TOML compacto se conserva si no admite extensión', async t => {
  const f = await fixture(t); f.target = 'opencode';
  const [jsoncFile, jsonFile] = layout(f, 'opencode').candidates;
  await put(jsoncFile, '{"model":"x"}'); await put(jsonFile, '{"mcp":{"phantom":{"type":"local","command":["other"]}}}');
  await assert.rejects(installToolkit(f), /otra fuente/);
  await rm(jsonFile); await writeFile(jsoncFile, '{"mcp":{},"mcp":{}}');
  await assert.rejects(installToolkit(f), /claves duplicadas/);
  const g = await fixture(t); g.target = 'codex'; const tomlFile = layout(g, 'codex').candidates[0];
  await put(tomlFile, 'mcp_servers = {}\n');
  await assert.rejects(installToolkit(g), /install_shape/); assert.equal(await readFile(tomlFile, 'utf8'), 'mcp_servers = {}\n');
});

test('symlinks de usuario conservan propiedad compartida; un proyecto no escapa por enlaces', async t => {
  const f = await fixture(t); f.target = 'claude,codex';
  const shared = path.join(f.home, 'shared-skills'); await mkdir(shared);
  for (const target of ['claude', 'codex']) {
    const skillsParent = path.dirname(layout(f, target).skillDir); await mkdir(path.dirname(skillsParent), { recursive: true }); await symlink(shared, skillsParent);
  }
  await installToolkit(f); assert.equal((await installToolkit(f)).changed, 0);
  assert.ok((await installationStatus(f)).clients.every(c => c.healthy));
  await uninstallToolkit({ ...f, target: 'claude' });
  assert.equal(await missing(path.join(shared, 'phantom/SKILL.md')), false);
  assert.equal((await installationStatus({ ...f, target: 'codex' })).clients[0].healthy, true);
  await uninstallToolkit({ ...f, target: 'codex' }); assert.equal(await missing(path.join(shared, 'phantom/SKILL.md')), true);
  const g = await fixture(t, 'project'); g.target = 'claude';
  await mkdir(path.join(g.workspace, '.claude')); await symlink(g.home, path.join(g.workspace, '.claude/skills'));
  await assert.rejects(installToolkit(g), /sale del proyecto/); assert.equal(await missing(path.join(g.workspace, '.mcp.json')), true);
});

test('un bootstrap idéntico ya existente se utiliza sin reclamarlo ni borrarlo', async t => {
  const f = await fixture(t); f.target = 'claude';
  const file = path.join(layout(f, 'claude').skillDir, 'SKILL.md');
  await put(file, await readFile(path.join(packageRoot, 'toolkit/phantom/SKILL.md'), 'utf8'));
  await installToolkit(f);
  assert.equal((await installationStatus(f)).clients[0].files.find(f => f.path === file).owned, false);
  await uninstallToolkit(f); assert.equal(await missing(file), false);
});

test('transport http registra el servidor compartido en claude y opencode, deja codex en stdio y vuelve a stdio sin conflictos', async t => {
  const { serveToolkitHttp, httpToken } = await import('../src/toolkit-http.mjs');
  const f = await fixture(t, 'user');
  await installToolkit(f);
  const served = await serveToolkitHttp({ data: f.data, port: 0 }); t.after(() => served.close());
  const http = { ...f, transport: 'http', port: served.port };
  const planned = await installToolkit({ ...http, dryRun: true });
  assert.ok(planned.changed > 0);
  const installed = await installToolkit(http); assert.ok(installed.changed > 0);
  assert.equal((await installToolkit(http)).changed, 0, 'idempotente');
  const token = await httpToken(f.data, { create: false });
  const claude = jsonc(await readFile(layout(f, 'claude').candidates[0], 'utf8')).mcpServers.phantom;
  assert.deepEqual(claude, { type: 'http', url: `${served.url}?client=claude`, headers: { Authorization: `Bearer ${token}` } });
  const opencode = jsonc(await readFile(layout(f, 'opencode').candidates[1], 'utf8')).mcp.phantom;
  assert.deepEqual(opencode, { type: 'remote', url: `${served.url}?client=opencode`, headers: { Authorization: `Bearer ${token}` }, enabled: true });
  const codex = toml(await readFile(layout(f, 'codex').candidates[0], 'utf8')).mcp_servers.phantom;
  assert.equal(codex.command, process.execPath, 'codex sigue en stdio');
  const status = await installationStatus(f);
  const row = status.clients.find(c => c.target === 'claude');
  assert.equal(row.transport, 'http'); assert.deepEqual(row.server, { url: `${served.url}?client=claude`, reachable: true }); assert.equal(row.healthy, true);
  await served.close();
  assert.equal((await installationStatus(f)).clients.find(c => c.target === 'claude').healthy, false, 'servidor caído');
  await installToolkit(f);
  assert.equal(jsonc(await readFile(layout(f, 'claude').candidates[0], 'utf8')).mcpServers.phantom.type, 'stdio');
  await assert.rejects(installToolkit({ ...f, scope: 'project', transport: 'http' }), /solo con --user/);
  await assert.rejects(installToolkit({ ...f, target: 'codex', transport: 'http' }), /codex/);
  await assert.rejects(installToolkit({ ...f, transport: 'sse' }), /stdio o http/);
});
