import type { CanvasCheck, CanvasStatus, CanvasTask, CanvasWorkspace } from './types';

export const BLOCKED_TASK_ID = 'tema-claro';

const passed = (...names: string[]): CanvasCheck[] => names.map((name) => ({ name, state: 'passed' }));

const task = (base: Partial<CanvasTask> & Pick<CanvasTask, 'id' | 'title' | 'status'>): CanvasTask => ({
  kind: 'task',
  lane: 'direct',
  model: 'claude-code/sonnet',
  scope: [],
  checks: [],
  budget: { usedTokens: 0, maxTokens: 200000 },
  dependencies: [],
  updatedAt: '2026-12-02T09:00:00Z',
  ...base,
});

const defaultTasks: CanvasTask[] = [
  task({
    id: 'canvas-v0',
    title: 'Canvas v0',
    kind: 'card',
    lane: 'coordinated',
    status: 'running',
    model: 'claude-code/opus',
    budget: { usedTokens: 210000, maxTokens: 600000 },
    phase: 'Ejecución',
    updatedAt: '2026-12-02T10:40:00Z',
  }),
  task({
    id: 'canvas-modelo',
    parentId: 'canvas-v0',
    title: 'Modelo y layout derivado',
    lane: 'coordinated',
    status: 'completed',
    scope: ['src/patterns/canvas/types.ts', 'src/patterns/canvas/layout.ts'],
    checks: passed('typecheck', 'lint:css'),
    budget: { usedTokens: 64000, maxTokens: 150000 },
    updatedAt: '2026-12-02T09:50:00Z',
  }),
  task({
    id: 'canvas-nodo',
    parentId: 'canvas-v0',
    title: 'TaskNode con zoom semántico',
    lane: 'coordinated',
    status: 'running',
    scope: ['src/patterns/canvas/TaskNode.tsx', 'src/patterns/canvas/TaskNode.module.css'],
    checks: [
      { name: 'typecheck', state: 'passed' },
      { name: 'lint:css', state: 'running' },
    ],
    budget: { usedTokens: 92000, maxTokens: 150000 },
    dependencies: ['canvas-modelo'],
    phase: 'Implementación',
    updatedAt: '2026-12-02T10:35:00Z',
  }),
  task({
    id: 'canvas-viewport',
    parentId: 'canvas-v0',
    title: 'Viewport con pan y zoom',
    lane: 'coordinated',
    status: 'ready',
    scope: ['src/patterns/canvas/Canvas.tsx', 'src/patterns/canvas/Canvas.module.css'],
    checks: [
      { name: 'typecheck', state: 'pending' },
      { name: 'lint:css', state: 'pending' },
    ],
    budget: { usedTokens: 0, maxTokens: 150000 },
    dependencies: ['canvas-nodo'],
    updatedAt: '2026-12-02T09:55:00Z',
  }),
  task({
    id: 'foco-controles',
    title: 'Anillo de foco en controles de formulario',
    status: 'review',
    scope: ['src/components/Field/Field.module.css', 'src/components/Field/Field.tsx', 'src/components/Field/Field.mdx'],
    checks: passed('typecheck', 'lint:css', 'build-storybook'),
    budget: { usedTokens: 71000, maxTokens: 120000 },
    updatedAt: '2026-12-02T10:10:00Z',
  }),
  task({
    id: BLOCKED_TASK_ID,
    title: 'Migrar tokens de color a tema claro',
    status: 'blocked',
    scope: ['tokens/semantic.tokens.json', 'tokens/light.tokens.json', 'src/styles/global.css'],
    checks: [
      { name: 'tokens:build', state: 'passed' },
      { name: 'typecheck', state: 'failed' },
      { name: 'lint:css', state: 'pending' },
    ],
    budget: { usedTokens: 200000, maxTokens: 200000 },
    reason: 'budget agotado en la primera ronda',
    updatedAt: '2026-12-02T08:20:00Z',
  }),
  task({
    id: 'movimiento-docs',
    title: 'Documentar foundations de movimiento',
    status: 'running',
    scope: ['src/foundations/Motion.mdx'],
    checks: [
      { name: 'typecheck', state: 'passed' },
      { name: 'build-storybook', state: 'running' },
    ],
    budget: { usedTokens: 38000, maxTokens: 120000 },
    updatedAt: '2026-12-02T10:30:00Z',
  }),
  task({
    id: 'docker-base',
    title: 'Base Docker y Storybook',
    status: 'completed',
    scope: ['Dockerfile', 'compose.yaml', '.storybook/main.ts'],
    checks: passed('verify-in-docker', 'storybook-builds-in-docker'),
    budget: { usedTokens: 95000, maxTokens: 200000 },
    updatedAt: '2026-12-01T17:00:00Z',
  }),
  task({
    id: 'tabla-tokens',
    title: 'Tabla de tokens en docs-kit',
    status: 'ready',
    scope: ['src/docs-kit/TokenTable.tsx', 'src/docs-kit/TokenTable.module.css'],
    checks: [
      { name: 'typecheck', state: 'pending' },
      { name: 'lint:css', state: 'pending' },
    ],
    updatedAt: '2026-12-02T09:30:00Z',
  }),
  task({
    id: 'prueba-cancelada',
    title: 'Prototipo de lienzo con ventanas flotantes',
    status: 'cancelled',
    budget: { usedTokens: 12000, maxTokens: 100000 },
    reason: 'descartado: el canvas muestra trabajo, no ventanas',
    updatedAt: '2026-12-01T12:00:00Z',
  }),
];

export const defaultWorkspace: CanvasWorkspace = {
  name: 'Phantom Workspace',
  branch: 'phantom/canvas-v0',
  tasks: defaultTasks,
};

export const emptyWorkspace: CanvasWorkspace = {
  name: 'Workspace nuevo',
  branch: 'main',
  tasks: [],
};

const busyStatuses: CanvasStatus[] = ['ready', 'running', 'review', 'blocked', 'completed', 'completed', 'running', 'ready'];

const busyTasks: CanvasTask[] = Array.from({ length: 22 }, (_, i) => {
  const status = busyStatuses[i % busyStatuses.length] ?? 'ready';
  const number = String(i + 1).padStart(2, '0');
  const used = status === 'ready' ? 0 : 20000 + ((i * 13000) % 150000);
  return task({
    id: `tarea-${number}`,
    title: `Tarea ${number}: ${['componente', 'documentación', 'tokens', 'accesibilidad'][i % 4]}`,
    status,
    model: i % 3 === 0 ? 'claude-code/opus' : 'claude-code/sonnet',
    lane: i % 5 === 0 ? 'live' : 'direct',
    scope: Array.from({ length: (i % 3) + 1 }, (_, j) => `src/components/Item${number}/Parte${j + 1}.tsx`),
    checks:
      status === 'ready'
        ? [{ name: 'typecheck', state: 'pending' }]
        : [
            { name: 'typecheck', state: 'passed' },
            { name: 'lint:css', state: status === 'running' ? 'running' : status === 'blocked' ? 'failed' : 'passed' },
          ],
    budget: { usedTokens: used, maxTokens: 200000 },
    dependencies: i >= 3 && i % 2 === 1 ? [`tarea-${String(i - 2).padStart(2, '0')}`] : [],
    reason: status === 'blocked' ? 'lint:css falla y la tarea no puede continuar' : undefined,
    updatedAt: `2026-12-02T${String(8 + (i % 10)).padStart(2, '0')}:00:00Z`,
  });
});

busyTasks.push(
  task({
    id: 'tarea-23',
    title: 'Tarea descartada',
    status: 'cancelled',
    budget: { usedTokens: 5000, maxTokens: 100000 },
  }),
  task({
    id: 'tarea-24',
    title: 'Tarea 24: reemplazo con dependencias',
    status: 'running',
    dependencies: ['tarea-01', 'tarea-02'],
    scope: ['src/components/Item24/Item24.tsx'],
    checks: [{ name: 'typecheck', state: 'running' }],
    budget: { usedTokens: 30000, maxTokens: 200000 },
  }),
);

export const busyWorkspace: CanvasWorkspace = {
  name: 'Phantom Workspace',
  branch: 'phantom/rediseno-componentes',
  tasks: busyTasks,
};
