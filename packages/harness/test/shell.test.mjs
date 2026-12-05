import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { contract } from '../src/contract.mjs';
import { authorize, startGate } from '../src/gate.mjs';
import { startOpenCode } from '../src/opencode.mjs';
import { promptFor } from '../src/runtime.mjs';
import { cliFile } from '../src/package-info.mjs';

const command = 'git status --short';

test('shell valida estrictamente forma, límites y carril y conserva strings literales', async t => {
  const { spec } = await fixture(t);
  assert.equal(contract(spec).shell, undefined);
  for (const shell of [null, [], 'bash', {}, { commands: [] }, { commands: command },
    { commands: [null] }, { commands: [1] }, { commands: Array(1) }, { commands: [''] }, { commands: [' \n'] },
    { commands: ['a\0b'] }, { commands: [command], extra: true },
    { commands: Array(33).fill(command) }, { commands: ['é'.repeat(4097)] },
    { commands: Array(9).fill('x'.repeat(8192)) }]) {
    assert.throws(() => contract({ ...spec, shell }), /shell/);
  }
  const commands = ['  git status --short\n', 'echo arbitrary && echo content', 'x'.repeat(8192)];
  const normalized = contract({ ...spec, shell: { commands } });
  assert.deepEqual(normalized.shell.commands, commands);
  assert.notEqual(normalized.shell.commands, commands);
  for (const literal of commands) await authorize(spec.workspace, normalized, 'bash', { command: literal });
  for (const lane of ['inspect', 'coordinated']) {
    assert.throws(() => contract({ ...spec, lane, ...(lane === 'inspect' ? { scope: [], checks: [] } : {}), shell: { commands: [command] } }), /shell requiere.*direct/);
  }
  const { workspace, lane, ...child } = spec;
  assert.throws(() => contract({ ...spec, lane: 'coordinated', coordination: {
    children: [{ ...child, key: 'sum', shell: { commands: [command] } }],
  } }), /Campo de hijo desconocido: shell/);
});

test('bash requiere coincidencia exacta y root real, sin escapes ni enlaces', async t => {
  const { root, home, spec } = await fixture(t);
  const normalized = contract({ ...spec, shell: { commands: [command] } });
  for (const workdir of [undefined, root, '.']) {
    assert.deepEqual(await authorize(root, normalized, 'bash', { command, ...(workdir === undefined ? {} : { workdir }) }), spec.scope);
  }
  for (const altered of [` ${command}`, `${command} `, `${command}\n`, `${command} && touch x`, `${command}; touch x`, `${command} | cat`, 'git status', null]) {
    await assert.rejects(authorize(root, normalized, 'bash', { command: altered }), /coincidencia exacta/);
  }
  await mkdir(path.join(root, 'nested'));
  await symlink(root, path.join(root, 'alias'));
  await symlink(root, path.join(home, 'root-alias'));
  for (const workdir of [null, 1, '', '/tmp', '..', 'nested', 'nested/..', 'alias', 'alias/..', path.join(home, 'root-alias'), `${root}/../repo`, '.git', 'a\0b', '.\\']) {
    await assert.rejects(authorize(root, normalized, 'bash', { command, workdir }));
  }
  for (const denied of [contract(spec), { ...normalized, lane: 'inspect' }, { ...normalized, lane: 'coordinated' }, { lane: 'conversation' }]) {
    await assert.rejects(authorize(root, denied, 'bash', { command }));
  }
  await assert.rejects(authorize(root, normalized, 'task', {}));
  await assert.rejects(authorize(root, normalized, 'edit', { filePath: 'personal.txt' }), /alcance/);
});

test('npm ci solo se autoriza con la cadena exacta declarada, sin ejecutar instalación', async t => {
  const { root, spec } = await fixture(t);
  const install = 'npm ci --ignore-scripts --no-audit --no-fund';
  const normalized = contract({ ...spec, shell: { commands: [install] } });
  assert.deepEqual(await authorize(root, normalized, 'bash', { command: install }), spec.scope);
  for (const altered of ['npm ci', 'npm install --ignore-scripts --no-audit --no-fund',
    'npm ci --no-audit --no-fund', 'npm ci --ignore-scripts --no-fund --no-audit',
    `${install} --offline`, ` ${install}`, `${install}\n`, `${install} && npm test`, `${install}; npm test`]) {
    await assert.rejects(authorize(root, normalized, 'bash', { command: altered }), /coincidencia exacta/);
  }
  await assert.rejects(authorize(root, contract(spec), 'bash', { command: install }), /coincidencia exacta/);
});

test('bash pasa autoridad, skills y política antes de consumir; registra e invalida después', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create({ ...spec, shell: { commands: [command] }, budget: { ...spec.budget, maxTools: 1 } });
  const run = store.begin(task.id, {}, root);
  const order = [];
  let failure;
  const gate = await startGate({ root, spec: task.contract, store, runId: run.id, policyStamp: 'policy',
    assertAuthority: () => { order.push('authority'); if (failure === 'authority') throw new Error('authority revoked'); },
    skills: { assertReady() { order.push('skills'); if (failure === 'skills') throw new Error('skills revoked'); } },
    knowledge: {
      async assertPolicy(r, scope, stamp) {
        order.push('policy'); assert.equal(r, root); assert.deepEqual(scope, spec.scope); assert.equal(stamp, 'policy');
        if (failure === 'policy') throw new Error('policy changed');
      },
      async invalidate(r, scope) {
        assert.equal(store.events(task.id).at(-1).type, 'action.observed');
        assert.equal(r, root); assert.deepEqual(scope, spec.scope); order.push('invalidate');
      },
    },
  });
  t.after(() => gate.close()); gate.bind('session');
  const send = (endpoint, data = {}) => fetch(`${gate.url}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify(data) });
  const action = { sessionID: 'session', callID: 'bash-1', tool: 'bash', args: { command } };
  assert.equal(gate.capabilities.bash, true);
  assert.equal((await (await send('/hello')).json()).capabilities.bash, true);
  for (failure of ['authority', 'skills', 'policy']) {
    assert.equal((await send('/before', action)).status, 403);
    assert.equal(store.run(run.id).tools, 0);
    assert.equal(store.events(task.id).some(e => e.type === 'action.intended'), false);
  }
  failure = undefined; order.length = 0;
  assert.equal((await send('/before', { ...action, sessionID: 'other' })).status, 403);
  assert.equal((await send('/after', action)).status, 403);
  assert.equal((await send('/before', action)).status, 200);
  assert.deepEqual(order, ['authority', 'skills', 'policy']);
  assert.equal(store.run(run.id).tools, 1);
  assert.equal(store.events(task.id).at(-1).type, 'action.intended');
  assert.equal((await send('/before', action)).status, 403);
  assert.equal((await send('/before', { ...action, callID: 'over-budget' })).status, 403);
  assert.equal(store.run(run.id).tools, 1);
  assert.equal((await send('/after', { ...action, output: 'status result' })).status, 200);
  assert.equal(order.at(-1), 'invalidate');
  assert.equal(store.events(task.id).filter(e => e.type === 'action.intended').length, 1);
  assert.equal(store.events(task.id).filter(e => e.type === 'action.observed').length, 1);
});

test('prompt, capacidad y configuración del motor deniegan por defecto y habilitan solo direct autorizado', async t => {
  const { root, spec } = await fixture(t);
  for (const current of [contract(spec), contract({ ...spec, shell: { commands: [command] } }), { ...spec, lane: 'inspect', shell: { commands: [command] } }]) {
    const enabled = current.lane === 'direct' && Boolean(current.shell);
    const gate = await startGate({ root, spec: current });
    try {
      assert.equal(gate.capabilities.bash, enabled);
      const prompt = promptFor(current, {});
      if (enabled) {
        assert.doesNotMatch(prompt, /No delegues ni ejecutes shell/);
        assert.match(prompt, /coincidencia exacta/); assert.match(prompt, /workdir.*root real/);
      } else assert.match(prompt, /No delegues ni ejecutes shell/);
      let config;
      await assert.rejects(startOpenCode({ root, gate, budget: spec.budget, tracker: {
        async prepare({ env }) { config = JSON.parse(env.OPENCODE_CONFIG_CONTENT); throw new Error('captured config'); },
      } }), /captured config/);
      const permissions = config.agent.phantom.permission;
      assert.equal(permissions['*'], 'deny');
      assert.equal(permissions.bash, enabled ? 'allow' : undefined);
      assert.equal(permissions.task, undefined);
    } finally { await gate.close(); }
  }
});

test('CLI do acumula comandos exactos, create/run los conservan e inspect/card rechazan el flag', async t => {
  const { root, home, spec, store } = await fixture(t);
  const data = path.join(home, 'state');
  const cli = (...args) => spawnSync(process.execPath, [cliFile, ...args, '--data', data], { encoding: 'utf8' });
  for (const lane of ['inspect', 'card']) {
    const result = cli(lane, 'objetivo', '--shell-command', command);
    assert.equal(result.status, 1); assert.match(result.stderr, /--shell-command solo se utiliza con do/);
  }
  const commands = [command, '  echo literal  '];
  // Modelo inválido detiene la admisión ejecutora antes de arrancar un motor o llamar a un proveedor.
  const result = cli('do', 'objetivo', '--workspace', root, '--scope', 'sum.mjs', '--check', JSON.stringify(['node', 'check.mjs']),
    '--shell-command', commands[0], '--shell-command', commands[1], '--model', 'invalid', '--json');
  assert.equal(result.status, 1, result.stderr);
  const created = JSON.parse(result.stdout).task;
  assert.deepEqual(created.contract.shell.commands, commands);
  const file = path.join(home, 'contract.json');
  await writeFile(file, JSON.stringify({ ...spec, shell: { commands } }));
  const fromJSON = cli('create', file);
  assert.equal(fromJSON.status, 0, fromJSON.stderr);
  const task = JSON.parse(fromJSON.stdout);
  assert.deepEqual(task.contract.shell.commands, commands);
  const run = cli('run', task.id, '--model', 'invalid', '--json');
  assert.equal(run.status, 1, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout).task.contract.shell.commands, commands);
  assert.deepEqual(store.task(task.id).contract.shell.commands, commands);
});
