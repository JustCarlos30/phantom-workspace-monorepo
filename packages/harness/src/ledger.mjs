import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { listCost, priceTable } from './pricing.mjs';

const sources = ['phantom', 'opencode', 'codex', 'claude'];
const outcomes = ['completed', 'failed', 'cancelled', 'interrupted'];
const tokenFields = ['input', 'cacheRead', 'cacheWrite', 'output', 'reasoning'];
// Judge del run: 'ran' (al menos un veredicto), 'skipped_size' (judge ligero proporcional omitido por tamaño) o null.
const judgeStates = ['ran', 'skipped_size'];
// Perfil del run: el del contrato (abstract|spec), el de la planificación de route o 'classifier' (task.profileTag).
const profileStates = ['abstract', 'spec', 'classifier'];
// Cada valor es el campo del registro o una función que lo convierte en clave de grupo (cadena o null).
const groupFields = {
  day: 'day', source: 'source', model: 'model', project: 'project', session: 'sessionId', status: 'outcome', kind: 'kind', risk: 'risk', mode: 'mode',
  lane: 'lane', finalModel: 'finalModel', escalated: record => record.escalated === null ? null : record.escalated ? 'sí' : 'no', judge: 'judge',
  profile: record => record.profile ?? null,
};
const groupKey = (record, by) => typeof groupFields[by] === 'function' ? groupFields[by](record) : record[groupFields[by]];
const emptyTokens = () => Object.fromEntries(tokenFields.map(key => [key, 0]));
const totalTokens = tokens => tokenFields.reduce((sum, key) => sum + tokens[key], 0);

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} debe ser un objeto`);
  return value;
}

function count(value, name) {
  if (value == null) return 0;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} debe ser un entero no negativo`);
  return value;
}

function nullableNumber(value, name) {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`${name} debe ser un número no negativo`);
  return value;
}

function nullableString(value, name) {
  if (value == null) return null;
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} debe ser una cadena no vacía`);
  return value;
}

function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new Error('day debe ser YYYY-MM-DD');
  return value;
}

function localDay(startedAt) {
  const date = new Date(startedAt);
  if (!Number.isFinite(date.getTime())) throw new Error('startedAt debe ser una fecha ISO');
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Complete a plain ledger record without reinterpreting provider token counters. */
export function normalizeRecord(obj) {
  object(obj, 'record');
  if (!sources.includes(obj.source)) throw new Error('source inválido o ausente');
  if (typeof obj.sessionId !== 'string' || !obj.sessionId.trim()) throw new Error('sessionId ausente o inválido');
  const day = validDay(obj.day);
  const startedAt = obj.startedAt ?? new Date(`${day}T00:00:00`).toISOString();
  if (typeof startedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(startedAt) || !Number.isFinite(Date.parse(startedAt))) throw new Error('startedAt debe ser una fecha ISO');
  const kind = obj.kind ?? (obj.source === 'phantom' ? 'run' : 'main');
  if (!['main', 'subagent', 'run'].includes(kind)) throw new Error('kind inválido');
  const project = nullableString(obj.project, 'project');
  if (project !== null && !path.isAbsolute(project)) throw new Error('project debe ser una ruta absoluta');
  const outcome = obj.outcome ?? null;
  if (outcome !== null && !outcomes.includes(outcome)) throw new Error('outcome inválido');
  const compacted = obj.compacted ?? null;
  if (compacted !== null && typeof compacted !== 'boolean') throw new Error('compacted debe ser boolean o null');
  const rawTokens = obj.tokens == null ? {} : object(obj.tokens, 'tokens');
  const tokens = Object.fromEntries(tokenFields.map(key => [key, count(rawTokens[key], `tokens.${key}`)]));
  const rawTools = obj.tools == null ? {} : object(obj.tools, 'tools');
  const tools = Object.fromEntries(Object.entries(rawTools).map(([name, value]) => {
    object(value, `tools.${name}`);
    return [name, { calls: count(value.calls, `tools.${name}.calls`), outputBytes: count(value.outputBytes, `tools.${name}.outputBytes`) }];
  }));
  return {
    source: obj.source, sessionId: obj.sessionId, parentId: nullableString(obj.parentId, 'parentId'), kind, project,
    model: nullableString(obj.model, 'model'), effort: nullableString(obj.effort, 'effort'), startedAt, day,
    calls: count(obj.calls, 'calls'), tokens, maxContext: count(obj.maxContext, 'maxContext'), compacted, outcome,
    durationMs: nullableNumber(obj.durationMs, 'durationMs'), tools, imageReads: count(obj.imageReads, 'imageReads'),
    cost: nullableNumber(obj.cost, 'cost'),
    // Solo aparece cuando el llamador aportó tabla de precios.
    ...(obj.listCost === undefined ? {} : { listCost: nullableNumber(obj.listCost, 'listCost') }),
    risk: nullableString(obj.risk, 'risk'), mode: nullableString(obj.mode, 'mode'),
    lane: nullableString(obj.lane, 'lane'), finalModel: nullableString(obj.finalModel, 'finalModel'),
    escalated: obj.escalated == null ? null : typeof obj.escalated === 'boolean' ? obj.escalated : (() => { throw new Error('escalated debe ser boolean o null'); })(),
    judge: obj.judge == null ? null : judgeStates.includes(obj.judge) ? obj.judge : (() => { throw new Error(`judge debe ser ${judgeStates.join('|')} o null`); })(),
    // Perfil de tarea (abstract|spec) o 'classifier' para el run del clasificador; solo aparece si el registro lo trae.
    ...(obj.profile == null ? {} : { profile: profileStates.includes(obj.profile) ? obj.profile : (() => { throw new Error(`profile debe ser ${profileStates.join('|')} o null`); })() }),
    // Judge en cascada: rondas por desenlace y costo de cada rol; solo aparece si el run usó la cascada.
    ...(obj.judgeCascade == null ? {} : { judgeCascade: Object.fromEntries(cascadeOutcomes.map(key => [key, count(object(obj.judgeCascade, 'judgeCascade')[key], `judgeCascade.${key}`)])) }),
    ...(obj.judgeCost == null ? {} : { judgeCost: Object.fromEntries(['first', 'final'].map(key => [key, nullableNumber(object(obj.judgeCost, 'judgeCost')[key], `judgeCost.${key}`)])) }),
  };
}

// saved: el barato aprobó y el fuerte no corrió; confirmed: ambos rechazaron; overturned: el fuerte aprobó lo que el barato
// rechazó (falso rechazo del barato); skipped: la cascada no se aplicó en esa ronda y corrió solo el fuerte.
const cascadeOutcomes = ['saved', 'confirmed', 'overturned', 'skipped'];

// Costo de los veredictos de un rol: el estimado del motor o la suma de reports; con `prices`, a precio de lista. null si falta alguno.
function roleCost(verdicts, role, prices) {
  const selected = verdicts.filter(verdict => verdict.role === role);
  if (!selected.length) return 0;
  let total = 0;
  for (const verdict of selected) {
    const reports = verdict.usage?.reports ?? [];
    let value = null;
    if (prices) {
      value = 0;
      for (const report of reports) {
        const raw = report.tokens ?? {};
        const price = prices.get(report.model?.includes('/') || !report.provider ? report.model : `${report.provider}/${report.model}`) ?? prices.get(report.model);
        const cost = listCost({ input: raw.input ?? 0, cacheRead: raw.cache?.read ?? 0, cacheWrite: raw.cache?.write ?? 0, output: raw.output ?? 0, reasoning: raw.reasoning ?? 0 }, price);
        if (cost === null) { value = null; break; }
        value += cost;
      }
    } else if (Number.isFinite(verdict.usage?.estimatedCost)) value = verdict.usage.estimatedCost;
    else if (reports.length && reports.every(report => Number.isFinite(report.cost))) value = reports.reduce((sum, report) => sum + report.cost, 0);
    if (value === null) return null;
    total += value;
  }
  return total;
}

/**
 * Tabla de precios (Map id -> precio) desde un phantom.models.json. Lee el JSON crudo: `parseModelPlan` rellena
 * `price: {}` en modelos sin precio y `priceTable` lo rechazaría. Con `optional`, un archivo ausente devuelve null.
 */
export async function loadPriceTable(file, { optional = false } = {}) {
  let text;
  try { text = await readFile(file, 'utf8'); }
  catch (error) {
    if (optional && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return null;
    throw new Error(`models_invalid: ${error.message}`);
  }
  let doc;
  try { doc = JSON.parse(text); }
  catch (error) { throw new Error(`models_invalid: JSON ilegible en ${file}: ${error.message}`); }
  return priceTable(doc);
}

/** One row per run, including attempts preceding task.latestRun. Reads only. */
/** Con `prices` (Map de priceTable) añade `listCost`: costo a precio de lista por petición (report) y sumado; null si algún report con tokens no tiene precio. */
export function phantomRecords(store, { exclusiveSessions = false, prices } = {}) {
  const records = [];
  const owners = exclusiveSessions ? new Map(store.db.prepare('SELECT document FROM runs').all().map(row => {
    const run = JSON.parse(row.document);
    return [run.id, run];
  })) : null;
  for (const task of store.list()) {
    const ids = new Set();
    if (task.latestRun) ids.add(task.latestRun);
    // The table also covers historical imports without a run.started event.
    for (const row of store.db.prepare('SELECT id FROM runs WHERE task_id=? ORDER BY rowid').all(task.id)) ids.add(row.id);
    for (const id of ids) {
      const run = store.run(id);
      let reports = [...(run.usage?.reports ?? [])];
      // Todos los veredictos del run (`judges`, también los que rechazaron); los runs anteriores solo traen el último.
      const verdicts = Array.isArray(run.judges) && run.judges.length ? run.judges : run.judge ? [run.judge] : [];
      if (!reports.some(report => report.role === 'judge' && report.runId === run.id)) {
        for (const verdict of verdicts) reports.push(...(verdict.usage?.reports ?? []));
      }
      const reported = reports.length;
      if (owners) reports = reports.filter(report => {
        const owner = owners.get(report.runId);
        return !owner?.sessionId || owner.id === run.id || report.messageId == null ||
          !owner.usage?.reports?.some(item => item.messageId === report.messageId);
      });
      const tokens = emptyTokens(), models = new Set();
      let sum = 0, priced = true, measured = false;
      let maxContext = 0;
      for (const report of reports) {
        if (report.model) models.add(report.model.includes('/') || !report.provider
          ? report.model : `${report.provider}/${report.model}`);
        const raw = report.tokens ?? {};
        const message = {
          input: count(raw.input, 'input'), cacheRead: count(raw.cache?.read, 'cache.read'),
          cacheWrite: count(raw.cache?.write, 'cache.write'), output: count(raw.output, 'output'), reasoning: count(raw.reasoning, 'reasoning'),
        };
        for (const key of tokenFields) tokens[key] += message[key];
        if (prices && totalTokens(message)) {
          // El tramo por tamaño de prompt depende de cada petición: se tarifa report por report y se suma.
          const label = report.model ? (report.model.includes('/') || !report.provider ? report.model : `${report.provider}/${report.model}`) : null;
          const value = listCost(message, prices.get(label) ?? prices.get(report.model));
          if (value === null) priced = false; else { sum += value; measured = true; }
        }
        maxContext = Math.max(maxContext, message.input + message.cacheRead + message.cacheWrite);
      }
      // A multi-model run remains one record; keep every reported model label.
      const model = models.size ? [...models].sort().join(', ') : null;
      const reportedCost = (reports.length || reported !== reports.length) && reports.every(report => Number.isFinite(report.cost))
        ? reports.reduce((sum, report) => sum + report.cost, 0) : null;
      const cost = verdicts.some(verdict => verdict.usage) || reported !== reports.length ? reportedCost : run.usage?.estimatedCost ?? reportedCost;
      const runListCost = prices ? (priced && measured ? sum : null) : undefined;
      records.push(normalizeRecord({
        source: 'phantom', sessionId: run.id, parentId: run.parentRunId ?? task.parentRunId ?? null, kind: 'run',
        // Legacy runs without an observed workspace retain their historical fallback.
        project: run.workspace ?? (typeof task.project === 'string' ? task.project : task.contract?.workspace ?? null),
        model, effort: run.effort ?? run.requestedVariant ?? null, startedAt: run.startedAt, day: localDay(run.startedAt), calls: reports.length,
        tokens, maxContext, compacted: run.compacted ?? null, outcome: outcomes.includes(run.status) ? run.status : null,
        durationMs: run.timings?.totalMs ?? null, tools: run.tools && typeof run.tools === 'object' ? run.tools
          : Object.fromEntries(Object.entries(run.toolOutput ?? {}).map(([name, value]) => [name, { calls: value.calls, outputBytes: value.outputBytes }])),
        imageReads: run.imageReads ?? 0, cost, listCost: runListCost,
        risk: task.contract?.classification?.risk ?? null, mode: task.contract?.classification?.mode ?? null,
        // Runs anteriores al ruteo no tienen finalModel ni escalations: modelo final = pedido, sin escalado.
        lane: task.contract?.lane ?? null, finalModel: run.finalModel ?? run.requestedModel ?? null,
        escalated: (run.escalations ?? 0) > 0,
        judge: verdicts.length ? 'ran' : run.judgeSkipped ? 'skipped_size' : null,
        profile: task.contract?.profile ?? task.profileTag ?? null,
        ...(verdicts.some(verdict => verdict.cascade) ? {
          judgeCascade: Object.fromEntries(cascadeOutcomes.map(key => [key, verdicts.filter(verdict => verdict.cascade === key).length])),
          judgeCost: { first: roleCost(verdicts, 'first', prices), final: roleCost(verdicts, 'final', prices) },
        } : {}),
      }));
    }
  }
  return records.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.sessionId.localeCompare(b.sessionId));
}

/** Rates use individual outcomes, never averages of previously computed rates. */
export function aggregate(records, { by, since, project } = {}) {
  if (!Object.hasOwn(groupFields, by)) throw new Error('by inválido');
  if (since !== undefined) validDay(since);
  const groups = new Map();
  for (const input of records) {
    const record = normalizeRecord(input);
    if (since !== undefined && record.day < since || project !== undefined && record.project !== project) continue;
    const key = groupKey(record, by);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return [...groups].map(([key, members]) => {
    const tokens = emptyTokens();
    let calls = 0, completed = 0, failed = 0, resolved = 0, wastedTokens = 0, maxContext = 0;
    const durations = [];
    // listCost solo aparece si algún miembro lo trae; un miembro sin costo (null o ausente) lo vuelve null, nunca una suma parcial.
    const withCost = members.some(record => record.listCost !== undefined);
    let listCostSum = 0, listCostKnown = true;
    const cascade = members.some(record => record.judgeCascade) ? Object.fromEntries(cascadeOutcomes.map(key => [key, 0])) : null;
    for (const record of members) {
      if (cascade && record.judgeCascade) for (const key of cascadeOutcomes) cascade[key] += record.judgeCascade[key];
      if (typeof record.listCost === 'number') listCostSum += record.listCost; else listCostKnown = false;
      calls += record.calls;
      completed += Number(record.outcome === 'completed');
      failed += Number(record.outcome === 'failed');
      resolved += Number(record.outcome !== null);
      for (const field of tokenFields) tokens[field] += record.tokens[field];
      if (record.outcome !== null && record.outcome !== 'completed') wastedTokens += record.tokens.input + record.tokens.cacheRead + record.tokens.output;
      if (record.durationMs !== null) durations.push(record.durationMs);
      maxContext = Math.max(maxContext, record.maxContext);
    }
    durations.sort((a, b) => a - b);
    const middle = Math.floor(durations.length / 2);
    return {
      key, records: members.length, calls, completed, failed, acceptanceRate: resolved ? completed / resolved : null, tokens,
      // wastedTokens only covers records with a known non-completed outcome; 0 with
      // knownOutcomes=0 means "no data", not "no waste". Check outcomeCoverage.
      knownOutcomes: resolved, unknownOutcomes: members.length - resolved, outcomeCoverage: resolved / members.length,
      wastedTokens, tokensPerCompleted: completed ? totalTokens(tokens) / completed : null,
      medianDurationMs: durations.length ? (durations[middle] + durations[Math.floor((durations.length - 1) / 2)]) / 2 : null,
      maxContext,
      ...(withCost ? { listCost: listCostKnown ? listCostSum : null } : {}),
      ...(cascade ? { judgeCascade: cascade } : {}),
    };
  }).sort((a, b) => a.key === b.key ? 0 : a.key === null ? -1 : b.key === null ? 1 : a.key.localeCompare(b.key));
}

export function alerts(records, { contextLimit = 200000, pollTools = ['wait', 'sleep', 'wait_agent', 'list_agents'], highEfforts = ['high', 'xhigh', 'max', 'ultra'] } = {}) {
  const result = [];
  for (const input of records) {
    const record = normalizeRecord(input);
    const add = (type, detail) => result.push({ type, source: record.source, sessionId: record.sessionId, project: record.project, detail, tokens: totalTokens(record.tokens) });
    if (record.maxContext > contextLimit && record.compacted !== true) add('long_session', `maxContext=${record.maxContext}; contextLimit=${contextLimit}; compacted=${record.compacted === null ? 'unknown' : record.compacted}`);
    const polling = [...new Set(pollTools)].reduce((sum, name) => sum + (Object.hasOwn(record.tools, name) ? record.tools[name].calls : 0), 0);
    if (polling >= 5 && polling >= record.calls * 0.1) add('polling', `pollCalls=${polling}; calls=${record.calls}`);
    if (highEfforts.includes(record.effort)) add('high_effort', `effort=${record.effort}`);
    if (record.outcome === 'failed') add('failed_run', 'outcome=failed');
    if (record.imageReads >= 20) add('image_reads', `imageReads=${record.imageReads}`);
  }
  return result.sort((a, b) => b.tokens - a.tokens);
}
