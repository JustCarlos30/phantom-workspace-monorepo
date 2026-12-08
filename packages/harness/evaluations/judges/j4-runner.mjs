// Ejecutor determinista de los casos de J4. Proceso hijo: lee {"workspace","cases"} por stdin y escribe {"results":[...]} por stdout.
// Carga los módulos TypeScript del workspace con el mismo `loadModule` (esbuild) que usan sus tests; no llama a ningún modelo.
// Estados por caso: pass | fail (la función falló o devolvió otra cosa) | invalid (el caso no respeta el formato: no cuenta).
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TARGETS } from './j4-targets.mjs';

class InvalidCase extends Error {}
const bad = message => { throw new InvalidCase(message); };
const need = (condition, message) => { if (!condition) bad(message); };
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const number = (value, name) => { need(Number.isFinite(value), `${name} debe ser un número`); return value; };

const same = (actual, expected, label) => {
  try { assert.deepStrictEqual(actual, expected); } catch { throw new Error(`${label}: esperado ${JSON.stringify(expected)}, real ${JSON.stringify(actual)}`); }
};

function arrivalsMatch(actual, expected, label) {
  need(Array.isArray(expected), `${label}: expect debe ser una lista de entregas`);
  const got = actual.map(entry => ({ id: entry.item.id, replaces: entry.replaces })).sort((a, b) => a.id.localeCompare(b.id));
  const want = expected.map(entry => { need(isObject(entry) && typeof entry.id === 'string', `${label}: cada entrega lleva id`); return entry; }).sort((a, b) => a.id.localeCompare(b.id));
  const ok = got.length === want.length && got.every((entry, i) => entry.id === want[i].id && (want[i].replaces === undefined || entry.replaces === want[i].replaces));
  if (!ok) throw new Error(`${label}: esperado ${JSON.stringify(want)}, real ${JSON.stringify(got)}`);
}

const item = fields => ({ projectId: 'p1', projectName: 'Proyecto', source: 'chat', kind: 'permission', title: `Sesión ${fields.id}`, ask: 'pide algo', ...fields, nodeId: fields.nodeId ?? fields.id });

const RUNNERS = {
  readableTitle(mod, input, expect) {
    need(isObject(input?.f) && ['chat', 'terminal', 'task'].includes(input.f.kind), 'input.f.kind inválido');
    need(input.title === null || typeof input.title === 'string', 'input.title debe ser string o null');
    need(typeof expect === 'string' || (isObject(expect) && ['length', 'maxLength', 'startsWith'].some(key => key in expect)), 'expect debe ser un string o {length?, maxLength?, startsWith?}');
    const actual = mod.readableTitle(input.title ?? undefined, input.f);
    if (typeof expect === 'string') { same(actual, expect, 'readableTitle'); return actual; }
    // Cuando el objetivo fija solo una propiedad del resultado (p. ej. «cortado a 80 caracteres»), se comprueban solo esas propiedades.
    if ('length' in expect && actual.length !== expect.length) throw new Error(`readableTitle: largo esperado ${expect.length}, real ${actual.length} (${JSON.stringify(actual)})`);
    if ('maxLength' in expect && actual.length > expect.maxLength) throw new Error(`readableTitle: largo máximo ${expect.maxLength}, real ${actual.length}`);
    if ('startsWith' in expect && !actual.startsWith(expect.startsWith)) throw new Error(`readableTitle: debía empezar por ${JSON.stringify(expect.startsWith)}, real ${JSON.stringify(actual)}`);
    return actual;
  },
  noticeGate(mod, input, expect) {
    need(Array.isArray(input?.steps) && input.steps.length > 0, 'input.steps debe ser una lista no vacía');
    need(Array.isArray(expect) && expect.length === input.steps.length, 'expect debe tener la misma longitud que steps');
    const gate = mod.createNoticeGate(input.options);
    const actual = [];
    input.steps.forEach((step, index) => {
      const label = `paso ${index + 1} (${step?.op})`;
      let result;
      if (step?.op === 'observe') {
        need(Array.isArray(step.items), `${label}: items debe ser una lista`);
        const connected = step.connected !== false;
        result = gate.observe({ revision: index + 1, status: connected ? { state: 'connected' } : { state: 'off', message: 'Host sin conexión' }, projects: [], items: step.items.map(item) }, number(step.now, 'now'));
      } else if (step?.op === 'tick') result = gate.tick(number(step.now, 'now'));
      else if (step?.op === 'nextAt') result = gate.nextAt();
      else bad(`${label}: op desconocida`);
      actual.push(result);
      const want = expect[index];
      if (want === null || want === undefined) return;
      if (step.op === 'nextAt') { need(want === null || Number.isFinite(want), `${label}: expect de nextAt es número o null`); same(result, want, label); }
      else arrivalsMatch(result, want, label);
    });
    return actual.map(entry => Array.isArray(entry) ? entry.map(arrival => ({ id: arrival.item.id, replaces: arrival.replaces })) : entry);
  },
  membersOf(mod, input, expect) {
    need(Array.isArray(input?.docs) && Array.isArray(input?.sessions) && isObject(input?.boxes), 'input.docs, sessions y boxes son obligatorios');
    need(Array.isArray(expect) && expect.every(id => typeof id === 'string'), 'expect debe ser una lista de ids');
    const docs = input.docs.map(doc => {
      need(isObject(doc) && typeof doc.id === 'string' && ['group', 'note'].includes(doc.kind), 'doc inválido');
      for (const key of ['x', 'y', 'width', 'height']) number(doc[key], `doc.${key}`);
      return doc.kind === 'group' ? { title: doc.id, tone: 'blue', collapsed: false, ...doc } : { markdown: `# ${doc.id}`, version: 1, ...doc };
    });
    const group = docs.find(doc => doc.id === input.group && doc.kind === 'group');
    need(group, 'input.group debe ser el id de un doc de tipo group');
    const sessions = input.sessions.map(session => { need(typeof session?.id === 'string', 'session.id obligatorio'); return { title: session.id, messages: [], queue: [], ...session }; });
    const boxes = new Map(Object.entries(input.boxes));
    const actual = mod.membersOf(group, docs, sessions, boxes).map(member => member.id).sort();
    same(actual, [...expect].sort(), 'membersOf');
    return actual;
  },
  createClock(mod, input, expect) {
    need(Array.isArray(input?.steps) && input.steps.length > 0, 'input.steps debe ser una lista no vacía');
    need(Array.isArray(expect) && expect.length === input.steps.length, 'expect debe tener la misma longitud que steps');
    const state = { t: Number.isFinite(input.startAt) ? input.startAt : 1000, started: [], cleared: 0, live: new Map(), next: 1 };
    const timers = {
      setInterval: (fn, ms) => { const id = state.next++; state.live.set(id, fn); state.started.push(ms); return id; },
      clearInterval: id => { state.cleared++; state.live.delete(id); },
      now: () => state.t,
    };
    const clock = mod.createClock(number(input.periodMs, 'periodMs'), timers);
    const offs = new Map(), calls = {};
    const snapshot = () => ({ started: state.started.length, cleared: state.cleared, live: state.live.size, periods: [...state.started], active: clock.active(), now: clock.now(), calls: { ...calls } });
    const trace = [];
    input.steps.forEach((step, index) => {
      const label = `paso ${index + 1} (${step?.op})`;
      if (step?.op === 'subscribe') { need(typeof step.name === 'string', `${label}: name obligatorio`); calls[step.name] ??= 0; offs.set(step.name, clock.subscribe(() => { calls[step.name]++; })); }
      else if (step?.op === 'unsubscribe') { need(offs.has(step.name), `${label}: suscriptor desconocido`); offs.get(step.name)(); }
      else if (step?.op === 'fire') { state.t = number(step.at, 'at'); for (const fn of [...state.live.values()]) fn(); }
      else if (step?.op === 'setTime') state.t = number(step.at, 'at');
      else if (step?.op !== 'observe') bad(`${label}: op desconocida`);
      const now = snapshot();
      trace.push(now);
      const want = expect[index];
      if (want === null || want === undefined) return;
      need(isObject(want), `${label}: expect debe ser un objeto parcial`);
      for (const [key, value] of Object.entries(want)) {
        need(key in now, `${label}: clave de estado desconocida ${key}`);
        if (key === 'calls') { need(isObject(value), `${label}: calls debe ser un objeto`); for (const [name, count] of Object.entries(value)) same(now.calls[name] ?? 0, count, `${label} calls.${name}`); }
        else same(now[key], value, `${label} ${key}`);
      }
    });
    return trace.at(-1);
  },
  ownerChipOf(mod, input, expect) {
    need(isObject(input?.owner), 'input.owner obligatorio');
    need(isObject(expect), 'expect debe ser un objeto');
    const actual = mod.ownerChipOf(input.owner);
    same(actual, expect, 'ownerChipOf');
    return actual;
  },
};

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const { workspace, cases } = JSON.parse(raw);
  const root = path.resolve(workspace);
  const { loadModule } = await import(pathToFileURL(path.join(root, 'apps/desktop/test/load.mjs')).href);
  const modules = new Map();
  const load = async name => {
    if (!modules.has(name)) modules.set(name, loadModule(path.join(root, TARGETS[name].module)).then(mod => ({ mod }), error => ({ error })));
    return modules.get(name);
  };
  const results = [];
  for (const entry of cases) {
    const base = { id: entry.id, target: entry.target };
    if (!Object.hasOwn(RUNNERS, entry.target)) { results.push({ ...base, status: 'invalid', detail: 'target desconocido' }); continue; }
    const loaded = await load(entry.target);
    // Un módulo que no carga o sin su export es un fallo del parche (la interfaz del objetivo no existe), no un caso inválido.
    if (loaded.error) { results.push({ ...base, status: 'fail', detail: `el módulo no carga: ${String(loaded.error?.message ?? loaded.error).slice(0, 300)}` }); continue; }
    if (typeof loaded.mod[TARGETS[entry.target].exportName] !== 'function') { results.push({ ...base, status: 'fail', detail: `falta el export ${TARGETS[entry.target].exportName}` }); continue; }
    try {
      const actual = RUNNERS[entry.target](loaded.mod, entry.input, entry.expect);
      results.push({ ...base, status: 'pass', actual });
    } catch (error) {
      if (error instanceof InvalidCase) results.push({ ...base, status: 'invalid', detail: error.message });
      else results.push({ ...base, status: 'fail', detail: String(error?.message ?? error).slice(0, 600) });
    }
  }
  process.stdout.write(JSON.stringify({ results }));
}

main().catch(error => { process.stdout.write(JSON.stringify({ fatal: String(error?.message ?? error).slice(0, 500), results: [] })); process.exitCode = 0; });
