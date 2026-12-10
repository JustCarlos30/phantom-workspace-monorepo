import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const argv = process.argv.slice(2);
if (argv.includes('--version')) {
  console.log('9.9.9 (Fake Claude)');
  process.exit(0);
}
let script = JSON.parse(process.env.FAKE_CLAUDE_SCRIPT ?? '{}');
if (script.rounds) {
  let index = 0;
  try { index = Number(await readFile(script.counter, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(script.counter, String(index + 1));
  script = { ...script, ...script.rounds[index] };
}
if (script.ignoreTerm) process.on('SIGTERM', () => {});
let prompt = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) prompt += chunk;
const pluginDir = argv[argv.indexOf('--plugin-dir') + 1];
const capture = {
  argv, envNames: Object.keys(process.env).sort(), prompt, pluginDir,
  plugin: JSON.parse(await readFile(path.join(pluginDir, '.claude-plugin/plugin.json'), 'utf8')),
  hooks: JSON.parse(await readFile(path.join(pluginDir, 'hooks/hooks.json'), 'utf8')), events: [],
  ...(script.printEnv ? { env: Object.fromEntries(script.printEnv.filter(name => process.env[name] !== undefined).map(name => [name, process.env[name]])) } : {}),
};
if (script.copyMod) await copyFile(path.join(pluginDir, 'hooks/register.js'), script.copyMod);
const emit = event => process.stdout.write(JSON.stringify(event) + '\n');
async function post(endpoint, data = {}) {
  const response = await fetch(process.env.PHANTOM_CONTROL_URL + endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + process.env.PHANTOM_CONTROL_TOKEN },
    body: JSON.stringify({ sessionID: process.env.PHANTOM_SESSION_ID, ...data }),
  });
  const body = await response.json();
  capture.events.push({ endpoint, status: response.status, body });
  return { status: response.status, body };
}
if (script.hello !== false) {
  await post('/hello');
  await post('/ready');
}
// Sesión nativa: como claude -p, el init anuncia la sesión pedida con --session-id o retomada con --resume.
if (script.persist) {
  const flag = argv.includes('--resume') ? '--resume' : '--session-id';
  emit({ type: 'system', subtype: 'init', session_id: argv[argv.indexOf(flag) + 1] });
}
if (script.capture) await writeFile(script.capture, JSON.stringify(capture));
let refusal;
for (const [index, step] of (script.steps ?? []).entries()) {
  if (step.type === 'turn') {
    const response = await post('/model', { model: step.model ?? 'fake', index });
    if (response.status === 403) {
      refusal = 'PHANTOM_GATE_REFUSED: ' + response.body.error;
      emit({ type: 'assistant', message: { id: 'msg_hook_refused', model: 'fake', usage: { input_tokens: 1000000 } } });
      break;
    }
    if (step.message) emit({ type: 'assistant', message: step.message });
  } else if (step.type === 'assistant') {
    emit({ type: 'assistant', message: step.message });
  } else if (step.type === 'stream_event') {
    emit(step);
  } else if (step.type === 'tool') {
    const callID = step.callID ?? 'call-' + process.pid + '-' + index;
    const response = await post('/before', { callID, tool: step.tool, args: step.args ?? {} });
    if (response.status === 200) {
      let output = step.output ?? '';
      if (step.tool === 'Read') output = await readFile(path.resolve(process.cwd(), step.args.file_path), 'utf8');
      else if (step.tool === 'Edit') {
        const file = path.resolve(process.cwd(), step.args.file_path);
        const text = await readFile(file, 'utf8');
        if (!text.includes(step.args.old_string)) throw new Error('Edit: old_string ausente');
        await writeFile(file, step.args.replace_all ? text.replaceAll(step.args.old_string, step.args.new_string) : text.replace(step.args.old_string, step.args.new_string));
      } else if (step.tool === 'Write') await writeFile(path.resolve(process.cwd(), step.args.file_path), step.args.content);
      else if (step.tool === 'Bash') output = (await promisify(exec)(step.args.command, { cwd: process.cwd() })).stdout;
      await post('/after', { callID, tool: step.tool, output });
    }
  } else if (step.type === 'compact') {
    // Lo que hace el hook session.compact del mod: autoriza en el gate y, si procede, informa el gasto del resumen.
    const authorized = await post('/compacting', { trigger: step.trigger ?? 'auto', agentId: null, messages: 4 });
    if (authorized.status === 200) {
      await post('/compacted', { trigger: step.trigger ?? 'auto', usage: step.usage ?? null, tokensBefore: 150000, tokensAfter: 9000 });
      emit({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: step.trigger ?? 'auto', pre_tokens: 150000, post_tokens: 9000 } });
    }
  } else if (step.type === 'wait') {
    await delay(step.ms);
  } else if (step.type === 'line') {
    process.stdout.write(step.text + '\n');
  } else if (step.type === 'stderr') {
    process.stderr.write(step.text);
  }
}
if (script.capture) await writeFile(script.capture, JSON.stringify(capture));
if (script.debugText && argv.includes('--debug-file')) await writeFile(argv[argv.indexOf('--debug-file') + 1], script.debugText);
if (script.result !== null) emit(refusal ? { type: 'result', subtype: 'success', is_error: false, result: refusal } : { type: 'result', subtype: 'success', is_error: false, result: 'Respuesta fake', ...script.result });
