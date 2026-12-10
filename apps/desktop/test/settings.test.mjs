import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule } from './load.mjs';

const { Preferences, defaultPreferences } = await loadModule('../src/main/preferences.ts');
const { SettingsController, settingsChangeSchema, policyOf, relayOf, hostRelayOrder, chatProviderOf } = await loadModule('../src/main/settings.ts');
const { settingsValues, settingsFacts, settingsChange, sessionDefaultsChange, engineOptions, engineId, parseEngineId, modelsFacts, modelsFileChange } = await loadModule('../src/renderer/data/settings.ts');
const { validShortcutOverrides, commandOf, setShortcutOverrides } = await loadModule('../../../packages/ui/src/patterns/mesa/commands.ts');
const { whisperArgs, VoiceBridge } = await loadModule('../src/main/voice.ts');

const home = async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'phantom-ajustes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

/** Un host de mentira con la forma del real: guarda ajustes, valida poco y anota cada llamada. */
function fakeHost(initial = {}) {
  const state = { settings: { ...initial }, integration: { enabled: false } };
  const calls = [];
  const request = async (method, payload = {}) => {
    calls.push([method, payload]);
    if (method === 'state.get') return { settings: structuredClone(state.settings), workspaces: [] };
    if (method === 'system.info') return { platform: 'linux', node: 'v26.0.0', pid: 7, dataDir: '/datos/host' };
    if (method === 'settings.update') { Object.assign(state.settings, payload.patch); return state.settings; }
    if (method === 'providers.configure') {
      if (payload.providers?.claude?.enabled === false) throw new Error('El predeterminado de Chats usa el agente «claude», que no está habilitado');
      state.settings.providers = { ...state.settings.providers, ...payload.providers };
      state.settings.executionDefaults = { ...state.settings.executionDefaults, ...payload.defaults };
      return { policy: {} };
    }
    if (method === 'merge.status') return { available: true, enabled: state.integration.enabled, checks: { command: state.integration.checks ?? 'npm test', configured: typeof state.integration.checks === 'string' } };
    if (method === 'merge.configure') {
      if (payload.enabled !== undefined) state.integration.enabled = payload.enabled;
      if (payload.checks === null) delete state.integration.checks; else if (payload.checks !== undefined) state.integration.checks = payload.checks;
      return {};
    }
    if (method === 'providers.list') return { observedAt: '2026-12-07T10:00:00.000Z', providers: [
      { id: 'claude', label: 'Claude Code', status: 'available', binary: { path: 'claude', version: '2.4.1' }, session: { available: true, plan: 'Max' }, enabled: true },
      { id: 'opencode', label: 'OpenCode', status: 'unavailable', reason: 'No se encontró «opencode»', binary: { path: 'opencode', version: null }, enabled: false },
      { id: 'codex', label: 'Codex', status: 'available', binary: { path: 'codex', version: '0.71' }, session: { available: false, reason: 'Sin sesión' }, enabled: true },
    ] };
    if (method === 'providers.models') {
      if (payload.provider === 'codex') return { available: false, reason: 'codex no respondió', items: [] };
      return { available: true, items: [{ id: 'claude-code/sonnet' }, { id: 'claude-code/opus' }, { id: 'claude-code/sonnet' }] };
    }
    if (method === 'storage.export') return { workspaces: [], settings: {}, ...(payload.includeHistory ? { terminalHistory: [] } : {}) };
    if (method === 'storage.import') { if (state.liveTerminals) throw new Error('Stop active terminals before importing'); state.imported = payload.data; return {}; }
    if (method === 'host.shutdown') return { ok: true };
    throw new Error(`Unknown method: ${method}`);
  };
  return { state, calls, request };
}

const controllerOf = (dir, host, extra = {}) => new SettingsController({
  request: host.request, preferences: new Preferences(path.join(dir, 'preferences.json')),
  project: () => ({ id: 'w1', name: 'proyecto' }), voice: async () => ({ ready: false, message: 'No hay motor de voz instalado.' }),
  harness: () => ({ state: 'connected', version: '0.10.1', workspace: '/repo' }),
  versions: { app: '0.0.0', electron: '45.6.1', chrome: '140', node: '26' }, ...extra,
});

test('preferencias: valores por defecto, guardado atómico que sobrevive a otro arranque y rechazo de lo desconocido', async t => {
  const dir = await home(t), file = path.join(dir, 'perfil', 'preferences.json');
  const first = new Preferences(file);
  assert.deepEqual(first.get(), defaultPreferences());
  assert.equal(first.problem, null);
  const seen = [];
  first.subscribe(next => seen.push(next.interfaceScale));
  await first.update({ interfaceScale: 125, shortcuts: { 'canvas.note': 'Shift N' }, voice: { language: 'en-US', vocabulary: ['Phantom', 'worktree'] }, notices: { sound: false } });
  assert.deepEqual(seen, [125]);
  const second = new Preferences(file);
  assert.equal(second.get().interfaceScale, 125);
  assert.deepEqual(second.get().shortcuts, { 'canvas.note': 'Shift N' });
  assert.deepEqual(second.voice(), { language: 'en', vocabulary: ['Phantom', 'worktree'] });
  assert.equal(second.get().notices.sound, false);
  assert.equal(second.get().notices.systemNotice, true, 'lo que no se toca se conserva');
  assert.deepEqual((await readdir(path.dirname(file))).sort(), ['preferences.json'], 'no queda archivo temporal');
  for (const bad of [{ interfaceScale: 137 }, { shortcuts: { 'canvas.note': 'A, B, C' } }, { secreto: 1 }, { voice: { language: 'español' } }, { notices: { doNotDisturb: { until: 'siempre' } } }]) {
    assert.throws(() => second.update(bad), undefined, JSON.stringify(bad));
  }
  assert.equal(JSON.parse(await readFile(file, 'utf8')).interfaceScale, 125, 'un cambio rechazado no escribe nada');
});

test('preferencias: un archivo dañado se aparta, se dice y no se pisa en silencio', async t => {
  const dir = await home(t), file = path.join(dir, 'preferences.json');
  await writeFile(file, '{"version":1,"interfaceScale":"enorme"');
  const preferences = new Preferences(file);
  assert.deepEqual(preferences.get(), defaultPreferences());
  assert.match(preferences.problem, /no eran válidas/);
  assert.equal(await readFile(`${file}.invalido`, 'utf8'), '{"version":1,"interfaceScale":"enorme"');
});

test('avisos: no molestar caduca solo y una sesión sin vigilar queda en la preferencia que lee el main', async t => {
  const dir = await home(t);
  let now = new Date('2026-12-07T10:00:00');
  const preferences = new Preferences(path.join(dir, 'preferences.json'), () => now);
  assert.deepEqual(preferences.notices(), { sound: true, systemNotice: true, doNotDisturb: false, muted: [] });
  await preferences.update({ notices: { doNotDisturb: { until: 'hour' } } });
  assert.equal(preferences.notices().doNotDisturb, true);
  now = new Date('2026-12-07T11:00:01');
  assert.equal(preferences.notices().doNotDisturb, false, 'pasada la hora ya no vale');
  await preferences.update({ notices: { doNotDisturb: { until: 'tomorrow' } } });
  assert.equal(new Date(preferences.get().notices.doNotDisturb.expiresAt).getHours(), 9);
  assert.equal(new Date(preferences.get().notices.doNotDisturb.expiresAt).getDate(), 8);
  await preferences.update({ notices: { doNotDisturb: { until: 'manual' } } });
  now = new Date('2027-01-01T00:00:00');
  assert.equal(preferences.notices().doNotDisturb, true, 'a mano no caduca');
  await preferences.watchSession('nodo-1', 'Servidor', false);
  await preferences.watchSession('nodo-1', 'Servidor', false);
  assert.deepEqual(preferences.notices().muted, ['nodo-1']);
  await preferences.watchSession('nodo-1', 'Servidor', true);
  assert.deepEqual(preferences.notices().muted, []);
});

test('lectura: junta host y perfil; lo que el host tiene guardado manda y lo que falta toma su predeterminado', async t => {
  const dir = await home(t);
  const host = fakeHost({ shell: '/bin/fish', providers: { codex: { enabled: true } }, executionDefaults: { chat: { client: 'codex', model: null } }, quotaRelay: { auto: true, order: ['opencode'] }, claudePath: '/x/claude' });
  const snapshot = await controllerOf(dir, host).read();
  assert.equal(snapshot.host.ok, true);
  assert.equal(snapshot.host.value.shell, '/bin/fish');
  assert.deepEqual(snapshot.host.value.policy.providers, { claude: { enabled: true }, codex: { enabled: true }, opencode: { enabled: false } });
  assert.deepEqual(snapshot.host.value.policy.defaults.chat, { client: 'codex', model: null });
  assert.deepEqual(snapshot.host.value.policy.defaults.judge, { client: 'claude', model: 'claude-code/sonnet' });
  assert.deepEqual(snapshot.host.value.relay, { auto: true, order: ['opencode', 'codex', 'claude'] }, 'los destinos que faltan van detrás; Claude también es destino');
  assert.equal(snapshot.host.value.dataDir, '/datos/host');
  assert.deepEqual(snapshot.integration, { ok: true, value: { enabled: false, checks: '', detected: 'npm test' } });
  assert.deepEqual(snapshot.versions, { app: '0.0.0', electron: '45.6.1', chrome: '140', node: '26', harness: '0.10.1' });
  assert.equal(snapshot.voice.ready, false);
  assert.equal(snapshot.voiceLanguage, 'es');
  assert.ok(!JSON.stringify(snapshot).includes('/x/claude'), 'no viajan al renderer ajustes que la ventana no usa');
});

test('host caído: las preferencias del perfil se leen y se guardan; lo del host dice por qué no', async t => {
  const dir = await home(t);
  const request = async () => { throw new Error('Host sin conexión'); };
  const controller = controllerOf(dir, { request }, { harness: () => ({ state: 'off', message: 'Servicio del harness apagado' }) });
  const snapshot = await controller.read();
  assert.deepEqual(snapshot.host, { ok: false, reason: 'Host sin conexión' });
  assert.deepEqual(snapshot.integration, { ok: false, reason: 'Host sin conexión' });
  assert.deepEqual(snapshot.harness, { connected: false, label: 'Servicio del harness apagado' });
  assert.equal(snapshot.versions.harness, null);
  const result = await controller.save({ preferences: { interfaceScale: 115 }, shell: '/bin/zsh' });
  assert.equal(result.snapshot.preferences.interfaceScale, 115, 'lo del perfil quedó guardado');
  assert.deepEqual(result.errors, ['Relevo y shell: Host sin conexión'], 'lo del host se informa, no se da por hecho');
  const facts = settingsFacts(result.snapshot, { state: 'failed', reason: 'Host sin conexión' });
  assert.ok(facts.live.includes('shortcuts.overrides') && !facts.live.includes('agents.shell') && !facts.live.includes('git.integration'));
  assert.equal(facts.sections.agents.state, 'note');
  assert.match(facts.providersNote, /Sin conexión con el host/);
});

test('guardado: cada parte va a su dueño con el RPC del host que le toca', async t => {
  const dir = await home(t), host = fakeHost({ quotaRelay: { auto: false, order: ['opencode', 'codex'] } });
  const controller = controllerOf(dir, host);
  host.calls.length = 0;
  const result = await controller.save({
    preferences: { voice: { vocabulary: ['Titi'] } },
    policy: { providers: { codex: { enabled: true } }, defaults: { task: { client: 'claude', model: 'claude-code/opus' } } },
    relay: { auto: true }, shell: '  /bin/zsh ',
    integration: { enabled: true, checks: '   ' },
  });
  assert.deepEqual(result.errors, []);
  const writes = host.calls.filter(([method]) => !['state.get', 'system.info', 'merge.status'].includes(method));
  assert.deepEqual(writes, [
    ['providers.configure', { providers: { codex: { enabled: true } }, defaults: { task: { client: 'claude', model: 'claude-code/opus' } } }],
    ['settings.update', { patch: { shell: '/bin/zsh', quotaRelay: { auto: true, order: ['opencode', 'codex'] } } }],
    ['merge.configure', { workspaceId: 'w1', enabled: true, checks: null }],
  ]);
  assert.equal(result.snapshot.host.value.relay.auto, true);
  assert.deepEqual(result.snapshot.host.value.relay.order, ['opencode', 'codex', 'claude'], 'el orden del relevo se conserva');
  assert.equal(result.snapshot.host.value.policy.defaults.task.model, 'claude-code/opus');
  assert.equal(result.snapshot.integration.value.enabled, true);
  assert.deepEqual(result.snapshot.preferences.voice.vocabulary, ['Titi']);
});

test('guardado: un rechazo del host no se esconde ni impide guardar lo demás', async t => {
  const dir = await home(t), host = fakeHost();
  const result = await controllerOf(dir, host).save({ policy: { providers: { claude: { enabled: false } } }, shell: '/bin/dash' });
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /^Proveedores y motores: .*no está habilitado/);
  assert.equal(result.snapshot.host.value.policy.providers.claude.enabled, true, 'la foto dice lo que de verdad quedó');
  assert.equal(result.snapshot.host.value.shell, '/bin/dash');
});

test('guardado: el IPC solo admite cambios conocidos y acotados', async t => {
  const dir = await home(t), host = fakeHost(), controller = controllerOf(dir, host);
  for (const bad of [
    { patch: { claudePath: '/tmp/x' } }, { settings: {} }, { shell: 'a\nb' }, { shell: 'x'.repeat(401) },
    { policy: { providers: { gemini: { enabled: true } } } }, { policy: { defaults: { chat: { client: 'claude', model: '' } } } },
    { policy: { defaults: { task: { client: 'claude', model: 'a b; rm' } } } }, { relay: { auto: true, order: ['claude'] } },
    { integration: { auto: true } }, { preferences: { lastExport: '2026-01-01T00:00:00Z' } },
  ]) {
    assert.equal(settingsChangeSchema.safeParse(bad).success, false, JSON.stringify(bad));
    await assert.rejects(controller.save(bad));
  }
  assert.ok(!host.calls.some(([method]) => ['settings.update', 'providers.configure', 'merge.configure'].includes(method)), 'nada llegó al host');
});

test('proveedores: detección real del host, catálogos solo de los habilitados y encontrados, y el fallo de un catálogo con su motivo', async t => {
  const dir = await home(t), host = fakeHost();
  const providers = await controllerOf(dir, host).providers(true);
  assert.deepEqual(host.calls.filter(([method]) => method.startsWith('providers.')).map(([method, payload]) => [method, payload.provider ?? payload.force]).sort(),
    [['providers.list', true], ['providers.models', 'claude'], ['providers.models', 'codex']]);
  assert.deepEqual(providers.models, { claude: ['claude-code/sonnet', 'claude-code/opus'] });
  assert.deepEqual(providers.problems, { codex: 'codex no respondió' });
  assert.deepEqual(providers.providers.find(item => item.id === 'opencode'), { id: 'opencode', label: 'OpenCode', status: 'unavailable', path: 'opencode', version: null, reason: 'No se encontró «opencode»', plan: null, session: null });
  const snapshot = await controllerOf(dir, host).read();
  const facts = settingsFacts(snapshot, { state: 'ready', value: providers }, [{ id: 'codex', label: 'Codex', connected: true, usedPercent: 88, windowMinutes: 10080 }]);
  assert.deepEqual(facts.providers.map(item => [item.id, item.detected.ok, item.plan, item.usage?.usedPercent]), [['claude', true, 'Max', undefined], ['opencode', false, undefined, undefined], ['codex', true, 'sin sesión iniciada', 88]]);
  assert.match(facts.enginesNote, /Codex: codex no respondió/);
  assert.equal(facts.sections.phone.state, 'off');
  assert.equal(facts.sections.connections.state, 'off');
  assert.ok(!facts.live.includes('agents.harnessTimeout') && !facts.live.includes('voice.setup') && !facts.live.includes('advanced.raw'));
});

test('respaldo: exportar devuelve el documento del host; importar valida antes de sustituir nada; detener llama a host.shutdown', async t => {
  const dir = await home(t), host = fakeHost(), controller = controllerOf(dir, host);
  assert.deepEqual(JSON.parse(await controller.exportDocument(true)), { workspaces: [], settings: {}, terminalHistory: [] });
  const big = { request: async () => ({ blob: 'x'.repeat(17 * 1024 * 1024) }) };
  await assert.rejects(controllerOf(dir, big).exportDocument(true), /supera 16 MB\. Quita el historial/);
  for (const bad of ['no es json', '[]', '"texto"', 'null']) await assert.rejects(controller.importDocument(bad), /no es una exportación válida/);
  assert.equal(host.state.imported, undefined);
  // Con terminales vivas (cada sesión tiene la shell de su copia) el host rechaza: se dice en claro qué hacer.
  host.state.liveTerminals = true;
  await assert.rejects(controller.importDocument('{"workspaces":[]}'), /El host no importa con terminales en marcha.*Cierra las sesiones/);
  assert.equal(host.state.imported, undefined);
  host.state.liveTerminals = false;
  await controller.importDocument('{"workspaces":[]}');
  assert.deepEqual(host.state.imported, { workspaces: [] });
  await controller.shutdownHost();
  assert.deepEqual(host.calls.at(-1), ['host.shutdown', {}]);
});

test('ventana: los valores salen de la foto y el borrador se convierte solo en lo que cambió', async t => {
  const dir = await home(t), host = fakeHost({ shell: '/bin/bash' });
  const controller = controllerOf(dir, host);
  await controller.save({ preferences: { shortcuts: { 'canvas.note': 'Shift N', 'tool.hand': 'S' } } });
  const snapshot = await controller.read(), local = { theme: 'dark', density: 'compact', includeHistory: false, now: Date.now() };
  const saved = settingsValues(snapshot, local);
  assert.equal(saved.agents.shell, '/bin/bash');
  assert.deepEqual(saved.agents.enabled, { claude: true, codex: false, opencode: false });
  assert.equal(saved.agents.engines.chats, 'claude|');
  assert.equal(saved.agents.engines.tasks, 'claude|claude-code/sonnet');
  assert.deepEqual(saved.git.integration, { project: 'proyecto', enabled: false, checks: '', detected: 'npm test' });
  assert.deepEqual(saved.shortcuts.overrides, { 'canvas.note': 'Shift N' }, 'un atajo guardado que choca (S es Seleccionar) no se aplica');
  assert.equal(saved.voice.language, 'es-MX');
  assert.equal(saved.data.folder, '/datos/host');
  assert.deepEqual(settingsChange(saved, saved), {});
  assert.deepEqual(settingsChange(saved, { ...saved, appearance: { ...saved.appearance, theme: 'light', density: 'comfortable' } }), {}, 'tema y densidad los guarda el tema, no el main');

  const next = {
    ...saved,
    agents: { ...saved.agents, enabled: { ...saved.agents.enabled, codex: true }, engines: { ...saved.agents.engines, handoffs: 'codex|', judge: 'claude|claude-code/opus' }, relay: true, shell: '/bin/zsh' },
    git: { ...saved.git, integration: { ...saved.git.integration, checks: 'npm run verify' } },
    appearance: { ...saved.appearance, interfaceScale: 125 },
    notices: { ...saved.notices, sound: false, doNotDisturb: { on: true, until: 'tomorrow', label: 'x' } },
    shortcuts: { ...saved.shortcuts, overrides: { 'canvas.note': 'Ctrl Shift N' } },
    voice: { ...saved.voice, language: 'en-US', vocabulary: ['Phantom'] },
  };
  const change = settingsChange(saved, next);
  assert.deepEqual(change, {
    preferences: { interfaceScale: 125, shortcuts: { 'canvas.note': 'Ctrl Shift N' }, notices: { sound: false, doNotDisturb: { until: 'tomorrow' } }, voice: { language: 'en-US', vocabulary: ['Phantom'] } },
    policy: { providers: { codex: { enabled: true } }, defaults: { handoff: { client: 'codex', model: null }, judge: { client: 'claude', model: 'claude-code/opus' } } },
    relay: { auto: true }, shell: '/bin/zsh', integration: { checks: 'npm run verify' },
  });
  assert.equal(settingsChangeSchema.safeParse(change).success, true, 'lo que arma el renderer pasa la validación del main');
  const result = await controller.save(change);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(settingsChange(settingsValues(result.snapshot, local), next), {}, 'tras guardar, la foto coincide con el borrador');
});

test('motores: predeterminado de cada CLI solo en chats y encargos, Codex fuera de tareas y juez, y lo elegido siempre presente', () => {
  const policy = policyOf({ executionDefaults: { task: { client: 'opencode', model: 'openrouter/qwen3' } }, providers: { opencode: { enabled: true } } });
  const options = engineOptions(policy, { claude: ['claude-code/sonnet'], codex: ['gpt-5'] });
  const byId = Object.fromEntries(options.map(option => [option.id, option]));
  assert.deepEqual(byId['claude|'].onlyIn, ['chats', 'handoffs']);
  assert.equal(byId['claude|claude-code/sonnet'].onlyIn, undefined);
  assert.equal(byId['claude|claude-code/sonnet'].label, 'Claude Code · sonnet');
  assert.deepEqual(byId['codex|gpt-5'].onlyIn, ['chats', 'handoffs']);
  assert.equal(byId['opencode|openrouter/qwen3'].provider, 'opencode');
  assert.deepEqual(parseEngineId(engineId('opencode', 'openrouter/qwen3')), { client: 'opencode', model: 'openrouter/qwen3' });
  assert.deepEqual(parseEngineId('codex|'), { client: 'codex', model: null });
  assert.throws(() => parseEngineId('gemini|x'), /Motor desconocido/);
  assert.deepEqual(relayOf({}), { auto: false, order: ['codex', 'opencode', 'claude'] });
  // Al host solo viaja lo que admite (`host/session-relay.mjs`): Claude como destino no se le envía.
  assert.deepEqual(hostRelayOrder({ quotaRelay: { order: ['claude', 'opencode'] } }), ['opencode']);
  assert.deepEqual(hostRelayOrder({}), ['codex', 'opencode']);
});

test('atajos: un reasignado se aplica; el que choca con otro, tapa una secuencia o no tiene tecla se rechaza con su motivo', () => {
  const { overrides, rejected } = validShortcutOverrides({
    'canvas.note': 'Shift N', 'tool.hand': 'S', 'view.minimap': 'G', 'session.new': 'Ctrl', 'no.existe': 'X', 'canvas.browser': 'Ctrl B', 'tool.comment': 'ctrl b',
  });
  assert.deepEqual(overrides, { 'canvas.note': 'Shift N' });
  assert.deepEqual(Object.fromEntries(rejected.map(item => [item.id, item.reason])), {
    'tool.hand': 'Choca con «Seleccionar»', 'view.minimap': 'Choca con «Ir a lo que te necesita»', 'session.new': 'La combinación no tiene tecla',
    'no.existe': 'El comando ya no existe', 'canvas.browser': 'Choca con «Comentario»', 'tool.comment': 'Choca con «Navegador»',
  });
  // Intercambiar dos atajos no es un choque: cada uno deja libre el que toma el otro.
  assert.deepEqual(validShortcutOverrides({ 'tool.select': 'H', 'tool.hand': 'S' }).rejected, []);
  setShortcutOverrides(overrides);
  assert.equal(commandOf('canvas.note').shortcut, 'Shift N');
  assert.equal(commandOf('canvas.browser').shortcut, 'B', 'sin reasignar, el del registro');
  // Al caer un reasignado, su comando vuelve al atajo del registro: quien lo había tomado también cae.
  assert.deepEqual(validShortcutOverrides({ 'tool.select': 'M', 'tool.hand': 'S' }).overrides, {});
  setShortcutOverrides({});
  assert.equal(commandOf('canvas.note').shortcut, 'N');
});

test('voz: idioma y vocabulario de Ajustes llegan al motor; sin elegir idioma manda la variable de entorno', async t => {
  const dir = await home(t), bin = path.join(dir, 'whisper-cli'), model = path.join(dir, 'ggml-small.bin');
  await writeFile(bin, '#!/bin/sh\n', { mode: 0o755 }); await writeFile(model, 'x');
  const files = { bin, model };
  assert.ok(!whisperArgs(files, 'a.wav', { final: true, seconds: 1, language: 'es', threads: 2 }).includes('--prompt'));
  const args = whisperArgs(files, 'a.wav', { final: true, seconds: 1, language: 'en', threads: 2, vocabulary: ['Phantom', 'worktree'] });
  assert.deepEqual(args.slice(args.indexOf('--prompt')), ['--prompt', 'Phantom, worktree']);
  const runs = [];
  let chosen = { language: null, vocabulary: [] };
  const voice = new VoiceBridge({ env: { PHANTOM_VOICE_BIN: bin, PHANTOM_VOICE_MODEL: model, PHANTOM_VOICE_LANG: 'fr' }, tmp: dir, settings: () => chosen, run: async (_bin, argv) => { runs.push(argv); return 'hola'; } });
  t.after(() => voice.close());
  const pcm = new Uint8Array(3200);
  await voice.transcribe(pcm, true);
  chosen = { language: 'en', vocabulary: ['Titi'] };
  await voice.transcribe(pcm, true);
  assert.equal(runs[0][runs[0].indexOf('-l') + 1], 'fr');
  assert.ok(!runs[0].includes('--prompt'));
  assert.equal(runs[1][runs[1].indexOf('-l') + 1], 'en');
  assert.equal(runs[1][runs[1].indexOf('--prompt') + 1], 'Titi');
});

test('permisos predeterminados del proyecto: salen de la foto del proyecto y solo se guardan si cambian', async t => {
  const dir = await home(t), host = fakeHost({});
  const snapshot = await controllerOf(dir, host).read(), local = { theme: 'dark', density: 'compact', includeHistory: false, now: Date.now() };
  // Sin proyecto (o sin el puente) no hay fila que ofrecer ni ajuste conectado.
  assert.equal(settingsValues(snapshot, local).agents.sessionDefaults, undefined);
  assert.equal(settingsFacts(snapshot, { state: 'loading' }).live.includes('agents.sessionDefaults'), false);
  assert.equal(settingsFacts(snapshot, { state: 'loading' }, [], true).live.includes('agents.sessionDefaults'), true);
  const none = settingsValues(snapshot, { ...local, sessionDefaults: { project: 'Proyecto', mode: null } });
  assert.deepEqual(none.agents.sessionDefaults, { project: 'Proyecto', permissionMode: 'host' });
  const auto = settingsValues(snapshot, { ...local, sessionDefaults: { project: 'Proyecto', mode: 'auto' } });
  assert.equal(auto.agents.sessionDefaults.permissionMode, 'auto');
  const pick = (saved, permissionMode) => sessionDefaultsChange(saved, { ...saved, agents: { ...saved.agents, sessionDefaults: { project: 'Proyecto', permissionMode } } });
  assert.equal(pick(none, 'host'), undefined, 'sin cambio no se llama al host');
  assert.equal(pick(none, 'full'), 'full');
  assert.equal(pick(auto, 'host'), null, '«lo decide el host» quita el predeterminado');
  assert.equal(pick(auto, 'ask'), 'ask');
  assert.equal(sessionDefaultsChange(settingsValues(snapshot, local), auto), undefined, 'sin lectura previa no se guarda a ciegas');
  // No viajan en el cambio de ajustes: los guarda el puente del proyecto.
  assert.deepEqual(settingsChange(none, { ...none, agents: { ...none.agents, sessionDefaults: { project: 'Proyecto', permissionMode: 'full' } } }), {});
});

test('sesión nueva sin proveedor: el motor de chats si está habilitado; si no, el primer proveedor habilitado', () => {
  assert.equal(chatProviderOf({ settings: {} }), 'claude', 'sin ajustes, lo de siempre: Claude');
  assert.equal(chatProviderOf({ settings: { providers: { opencode: { enabled: true } }, executionDefaults: { chat: { client: 'opencode', model: null } } } }), 'opencode');
  assert.equal(chatProviderOf({ settings: { providers: { claude: { enabled: false }, opencode: { enabled: true } } } }), 'opencode', 'Claude deshabilitado: el primero habilitado');
  assert.equal(chatProviderOf({ settings: { providers: { claude: { enabled: false } } } }), 'claude', 'nada habilitado: Claude, y el host dirá por qué no');
});

test('modelos: la foto del configurador llena la sección; el archivo va por su canal y los de la app a las preferencias', async t => {
  const dir = await home(t), host = fakeHost({});
  const controller = controllerOf(dir, host);
  const snapshot = await controller.read();
  const document = { version: 1, models: { haiku: { id: 'claude-code/haiku', tier: 1 }, sonnet: { id: 'claude-code/sonnet', tier: 2 } }, planner: { model: 'haiku', variant: 'low' } };
  const models = { project: { name: 'p', path: '/p' }, file: '/p/phantom.models.json', state: 'ready', document, revision: 'abc', problem: null, issues: [],
    catalog: { models: [], file: '/c', problem: null }, contextCap: 140000, app: { coordinator: { provider: 'claude', model: 'haiku' }, titleModel: 'openrouter/google/gemini-3.1-flash-lite', defaults: { coordinator: true, titleModel: true } } };
  const local = { theme: 'dark', density: 'compact', includeHistory: false, now: Date.now(), models };
  const saved = settingsValues(snapshot, local);
  assert.deepEqual(saved.models.file, document);
  assert.deepEqual(settingsValues(snapshot, { ...local, models: undefined }).models.file, null, 'sin foto del configurador no hay archivo que enseñar');
  const facts = modelsFacts(models);
  assert.equal(facts.contextCap, 140000);
  assert.deepEqual(facts.validate({ ...document, planner: { model: 'opus' } }).map(issue => issue.path), ['planner.model'], 'la ventana valida con las reglas del harness');

  const next = { ...saved, models: { file: { ...document, planner: { model: 'sonnet', variant: 'high' } }, app: { coordinator: { provider: 'opencode', model: 'openrouter/z-ai/glm-5.2' }, titleModel: 'openrouter/z-ai/glm-5.2' } } };
  assert.deepEqual(modelsFileChange(saved, next), next.models.file);
  assert.equal(modelsFileChange(saved, saved), undefined);
  const change = settingsChange(saved, next);
  assert.deepEqual(change, { preferences: { models: { coordinator: { provider: 'opencode', model: 'openrouter/z-ai/glm-5.2' }, titleModel: 'openrouter/z-ai/glm-5.2' } } });
  assert.equal((await controller.save(change)).errors.length, 0);
  assert.deepEqual(controller.deps.preferences.get().models, { coordinator: { provider: 'opencode', model: 'openrouter/z-ai/glm-5.2' }, titleModel: 'openrouter/z-ai/glm-5.2' });
  assert.equal(settingsChangeSchema.safeParse({ preferences: { models: { titleModel: 'claude-code/haiku' } } }).success, false, 'el modelo de títulos es de OpenRouter');
});

test('preferencias de antes del configurador de modelos se leen sin apartarse y toman los modelos predeterminados', async t => {
  const dir = await home(t), file = path.join(dir, 'preferences.json');
  const { models: _new, ...old } = defaultPreferences();
  await writeFile(file, JSON.stringify({ ...old, interfaceScale: 125 }));
  const preferences = new Preferences(file);
  assert.equal(preferences.problem, null);
  assert.equal(preferences.get().interfaceScale, 125);
  assert.deepEqual(preferences.get().models, { coordinator: null, titleModel: null });
});
