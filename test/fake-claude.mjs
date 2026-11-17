import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const script = JSON.parse(process.env.FAKE_CLAUDE_SCRIPT ?? '{}');
if (script.ignoreTerm) process.on('SIGTERM', () => {});
let prompt = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) prompt += chunk;
const argv = process.argv.slice(2);
const pluginDir = argv[argv.indexOf('--plugin-dir') + 1];
const capture = {
  argv, envNames: Object.keys(process.env).sort(), prompt, pluginDir,
  plugin: JSON.parse(await readFile(path.join(pluginDir, '.claude-plugin/plugin.json'), 'utf8')),
  hooks: JSON.parse(await readFile(path.join(pluginDir, 'hooks/hooks.json'), 'utf8')), events: [],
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
  } else if (step.type === 'tool') {
    const callID = step.callID ?? 'call-' + index;
    const response = await post('/before', { callID, tool: step.tool, args: step.args ?? {} });
    if (response.status === 200) {
      const output = step.tool === 'Read' ? await readFile(path.resolve(process.cwd(), step.args.file_path), 'utf8') : step.output ?? '';
      await post('/after', { callID, tool: step.tool, output });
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
if (script.result !== null) emit(refusal ? { type: 'result', subtype: 'success', is_error: false, result: refusal } : { type: 'result', subtype: 'success', is_error: false, result: 'Respuesta fake', ...script.result });
