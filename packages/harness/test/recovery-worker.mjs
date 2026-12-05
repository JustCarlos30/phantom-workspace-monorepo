import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { snapshot } from '../src/workspace.mjs';
import { execute } from '../src/runtime.mjs';
import { Knowledge } from '../src/knowledge.mjs';

const options = JSON.parse(process.argv[2]), store = new Store(options.data);
if (options.mode === 'execute') {
  process.send?.({ type: 'launched' });
  const result = await execute(store, options.taskId, { ...options.options, artifacts: options.artifacts });
  process.send?.({ type: 'finished', result }); store.close();
} else {
  const task = store.task(options.taskId), root = task.contract.workspace;
  const memory = new Knowledge(path.join(path.dirname(options.data), 'knowledge.sqlite'));
  const prepared = await memory.prepareContext(root, task.contract); memory.close();
  const base = await snapshot(root), run = store.begin(task.id, base, root), directory = path.join(options.artifacts, run.id);
  await mkdir(directory, { recursive: true });
  store.patchRun(run.id, { artifacts: directory, policyStamp: prepared.policyStamp });
  const originals = {};
  for (const file of task.contract.scope) originals[file] = (await readFile(path.join(root, file))).toString('base64');
  await writeFile(path.join(directory, 'originals.json'), JSON.stringify(originals));
  if (options.mode === 'unconfirmed') {
    store.event(task.id, run.id, 'action.intended', { callID: 'uncertain', tool: 'edit', args: { filePath: 'sum.mjs', oldString: '-', newString: '+' } });
    await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  }
  process.send?.({ type: 'ready', runId: run.id });
  setInterval(() => {}, 1000);
}
