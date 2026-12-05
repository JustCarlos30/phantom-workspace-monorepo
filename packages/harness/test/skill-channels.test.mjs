import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, nativeFiles, cases, corpusHash, digest, promptFor, retrievalFor } from '../evaluations/skill-channels/protocol.mjs';
import { callTool } from '../evaluations/skill-channels/server.mjs';
import { analyze } from '../evaluations/skill-channels/analysis.mjs';

test('diez skills: igualdad de cuerpos entre archivos nativos y MCP, sin cuerpos en el prompt', () => {
  assert.equal(catalog.length, 10); assert.equal(new Set(catalog.map(s => s.name)).size, 10);
  const files = nativeFiles(); assert.equal(Object.keys(files).length, 10);
  const listing = callTool('cobalto', 'resolve', {});
  assert.equal(listing.totalSkills, 10); assert.equal(listing.skills.length, 10); assert.equal(listing.corpusHash, corpusHash());
  for (const s of listing.skills) {
    assert.equal(Object.hasOwn(s, 'body'), false);
    const markdown = files[`.opencode/skills/${s.name}/SKILL.md`];
    const body = markdown.split('\n---\n\n')[1].trimEnd();
    const loaded = callTool('cobalto', 'load', s);
    assert.equal(loaded.body, body); assert.equal(digest(body), s.sha256);
    for (const mode of ['native', 'mcp']) assert.equal(promptFor(cases[0], mode).includes(body), false);
  }
});

test('misma información accesible: filtra por conveniencia pero permite leer cualquier skill', () => {
  const selected = callTool('jade', 'resolve', { action: 'commit.prepare' }).skills;
  assert.deepEqual(selected.map(s => s.id), ['general/prepare-commit', 'project/jade/commit']);
  assert.deepEqual(callTool('jade', 'resolve', { action: 'code.fix-arithmetic' }).skills, []);
  const otherProject = catalog.find(s => s.id === 'project/cobalto/commit');
  assert.equal(callTool('jade', 'load', otherProject).body, otherProject.body);
  assert.throws(() => callTool('jade', 'load', { ...otherProject, version: '0.0.0' }), /desconocidos/);
});

test('métricas cuentan cuerpos por skill y lectura directa, duplicados y cargas ajenas', () => {
  const relevant = catalog.find(s => s.id === 'project/cobalto/commit'), irrelevant = catalog.find(s => s.id === 'general/release-notes');
  const event = (tool, body, second, args = {}) => ({ at: `2026-11-09T12:00:0${second}.000Z`, type: 'action.observed', data: { tool, args, output: body } });
  const events = [
    { at: '2026-11-09T12:00:00.000Z', type: 'action.intended', data: { tool: 'skill', args: { name: relevant.name } } },
    event('skill', `<skill_content>${relevant.body}</skill_content>`, 1, { name: relevant.name }),
    event('read', `12: ${irrelevant.body}`, 2), event('read', relevant.body, 3),
    { at: '2026-11-09T12:00:04.000Z', type: 'action.intended', data: { tool: 'edit' } },
  ];
  const metrics = retrievalFor(cases[0], 'native', { skillEvents: [] }, events);
  assert.equal(metrics.loads, 3); assert.equal(metrics.duplicateLoads, 1);
  assert.deepEqual(metrics.irrelevant, [irrelevant.id]); assert.equal(metrics.requiredLoaded, true);
  assert.equal(metrics.loadedBeforeEdit, true); assert.equal(metrics.nativeCallsWithoutObservedBody, 0);
});

test('análisis empareja por caso y repetición y no convierte tokens faltantes en cero', () => {
  const make = (mode, repetition, total) => ({ case: 'case', mode, repetition, qualified: true, tokens: { total }, seconds: 1, turns: 1, tools: 1,
    conventions: { total: 1 }, retrieval: { loads: 1, duplicateLoads: 0, irrelevant: [], requiredLoaded: true } });
  const result = analyze([make('native', 1, 100), make('mcp', 1, 120), make('native', 2, 140), make('mcp', 2, 110)]);
  assert.deepEqual(result.pairs.map(p => p.tokenDifference), [20, -30]);
  assert.equal(result.groups.native.tokens.mean, 120); assert.equal(result.groups.mcp.tokens.median, 115);
  assert.deepEqual(result.pairedTokenWins, { mcp: 1, native: 1, tied: 0, comparable: 2 });
  assert.equal(analyze([make('native', 1, null)]).groups.native.tokens.total, null);
});
