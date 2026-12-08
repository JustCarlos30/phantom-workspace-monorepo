import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { paletteMatches, fold } = await loadModule('../../../packages/ui/src/patterns/mesa/palette.ts');
const { paletteItems, placeOf } = await loadModule('../src/renderer/mesa/palette.ts');

const facts = {
  sessions: [{ id: 's1', title: 'Migrar tokens de V3', icon: 'bot', word: 'Trabajando' }, { id: 's2', title: 'Sesión de la suma' }],
  objects: [{ id: 'n1', title: 'Notas de la suma', type: 'Nota', icon: 'note' }, { id: 'b1', title: 'Documentación', type: 'Navegador' }],
  tasks: [{ id: 'task_1', goal: 'Corregir la suma del proyecto', state: 'Lista' }, { id: 'task_2', goal: 'Auditar tokens', state: 'Bloqueada' }],
  projects: [{ id: 'p1', name: 'phantom', branch: 'main' }, { id: 'p2', name: 'tokens-v3', branch: 'dev' }],
  activeProjectId: 'p1',
};
const items = paletteItems(facts);
const found = text => paletteMatches(text, items).map(item => `${item.kind}:${item.label}`);

test('la mesa ofrece sesiones, objetos, tareas y los demás proyectos, cada uno con su clase', () => {
  assert.deepEqual(items.map(item => item.id), ['session:s1', 'session:s2', 'object:n1', 'object:b1', 'task:task_1', 'task:task_2', 'project:p2']);
  assert.deepEqual(items.find(item => item.id === 'session:s1'), { id: 'session:s1', kind: 'session', label: 'Migrar tokens de V3', detail: 'Trabajando', icon: 'bot' });
  assert.equal(items.find(item => item.id === 'object:n1').detail, 'Nota');
  assert.equal(items.find(item => item.id === 'task:task_2').detail, 'Bloqueada');
  assert.equal(items.find(item => item.id === 'project:p2').detail, 'dev');
  assert.equal(items.some(item => item.id === 'project:p1'), false, 'el proyecto abierto no se sugiere');
  assert.deepEqual(items.map(placeOf), ['s1', 's2', 'n1', 'b1', 'task_1', 'task_2', 'p2']);
});

test('sugerir es buscar en lo que ya hay: sin acentos, por todas las palabras y con lo que empieza así primero', () => {
  assert.equal(fold('Sesión de la SUMA'), 'sesion de la suma');
  assert.deepEqual(found('s'), [], 'con una letra no se sugiere');
  assert.deepEqual(found('/suma'), [], 'la barra es de los comandos');
  assert.deepEqual(found('sesion'), ['session:Sesión de la suma']);
  // Una palabra que empieza así va antes que una coincidencia en medio; a igualdad, sesión, objeto, tarea, proyecto.
  assert.deepEqual(found('suma'), ['session:Sesión de la suma', 'object:Notas de la suma', 'task:Corregir la suma del proyecto']);
  assert.deepEqual(found('tokens'), ['project:tokens-v3', 'session:Migrar tokens de V3', 'task:Auditar tokens']);
  assert.deepEqual(found('suma corregir'), ['task:Corregir la suma del proyecto']);
  // El detalle también cuenta: el estado de una tarea, el tipo de objeto, la rama.
  assert.deepEqual(found('bloqueada'), ['task:Auditar tokens']);
  assert.deepEqual(found('navegador'), ['object:Documentación']);
  assert.deepEqual(found('no existe'), []);
  const many = Array.from({ length: 20 }, (_, index) => ({ id: `task:t${index}`, kind: 'task', label: `Tarea ${index}` }));
  assert.equal(paletteMatches('tarea', many).length, 6);
  assert.equal(paletteMatches('tarea', many, 3).length, 3);
});
