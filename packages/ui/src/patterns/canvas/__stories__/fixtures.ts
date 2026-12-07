import type { CanvasCheck, CanvasStatus, CanvasTask, CanvasWorkspace } from '../types';

export const BLOCKED_TASK_ID = 'task_tema-claro';

const passed = (...names: string[]): CanvasCheck[] => names.map((name) => ({ name, passed: true }));

const task = (base: Partial<CanvasTask> & Pick<CanvasTask, 'id' | 'goal' | 'status'>): CanvasTask => ({
  kind: 'task',
  lane: 'direct',
  model: 'claude-code/sonnet',
  scope: [],
  checks: [],
  budget: { tokensSpent: 0, maxTokens: 200000 },
  dependencies: [],
  updatedAt: '2026-12-02T09:00:00Z',
  ...base,
});

const defaultTasks: CanvasTask[] = [
  task({
    id: 'task_canvas-v0',
    goal: 'Canvas v0',
    kind: 'card',
    lane: 'coordinated',
    status: 'running',
    model: 'claude-code/opus',
    budget: { tokensSpent: 210000, maxTokens: 600000 },
    updatedAt: '2026-12-02T10:40:00Z',
  }),
  task({
    id: 'task_canvas-modelo',
    parentTaskId: 'task_canvas-v0',
    goal: 'Modelo y layout derivado',
    lane: 'coordinated',
    status: 'completed',
    scope: ['src/patterns/canvas/types.ts', 'src/patterns/canvas/layout.ts'],
    checks: passed('typecheck', 'lint:css'),
    budget: { tokensSpent: 64000, maxTokens: 150000 },
    updatedAt: '2026-12-02T09:50:00Z',
  }),
  task({
    id: 'task_canvas-nodo',
    parentTaskId: 'task_canvas-v0',
    goal: 'TaskNode con zoom semántico',
    lane: 'coordinated',
    status: 'running',
    scope: ['src/patterns/canvas/TaskNode.tsx', 'src/patterns/canvas/TaskNode.module.css'],
    checks: [
      { name: 'typecheck', passed: true },
      { name: 'lint:css' },
    ],
    budget: { tokensSpent: 92000, maxTokens: 150000 },
    dependencies: ['task_canvas-modelo'],
    updatedAt: '2026-12-02T10:35:00Z',
  }),
  task({
    id: 'task_canvas-viewport',
    parentTaskId: 'task_canvas-v0',
    goal: 'Viewport con pan y zoom',
    lane: 'coordinated',
    status: 'ready',
    scope: ['src/patterns/canvas/Canvas.tsx', 'src/patterns/canvas/Canvas.module.css'],
    checks: [
      { name: 'typecheck' },
      { name: 'lint:css' },
    ],
    budget: { tokensSpent: 0, maxTokens: 150000 },
    dependencies: ['task_canvas-nodo'],
    updatedAt: '2026-12-02T09:55:00Z',
  }),
  task({
    id: 'task_foco-controles',
    goal: 'Anillo de foco en controles de formulario',
    status: 'completed',
    scope: ['src/components/Field/Field.module.css', 'src/components/Field/Field.tsx', 'src/components/Field/Field.mdx'],
    checks: passed('typecheck', 'lint:css', 'build-storybook'),
    budget: { tokensSpent: 71000, maxTokens: 120000 },
    updatedAt: '2026-12-02T10:10:00Z',
  }),
  task({
    id: BLOCKED_TASK_ID,
    goal: 'Migrar tokens de color a tema claro',
    status: 'blocked',
    scope: ['tokens/semantic.tokens.json', 'tokens/light.tokens.json', 'src/styles/global.css'],
    checks: [
      { name: 'tokens:build', passed: true },
      { name: 'typecheck', passed: false },
      { name: 'lint:css' },
    ],
    budget: { tokensSpent: 200000, maxTokens: 200000 },
    reason: 'Presupuesto de tokens agotado en la primera ronda',
    cause: 'budget',
    next: `Presupuesto agotado: amplíalo con \`phantom amend ${BLOCKED_TASK_ID} --max-tokens N --reason "..."\` y reanuda con \`phantom run ${BLOCKED_TASK_ID}\`.`,
    updatedAt: '2026-12-02T08:20:00Z',
  }),
  task({
    id: 'task_movimiento-docs',
    goal: 'Documentar foundations de movimiento',
    status: 'verifying',
    scope: ['src/foundations/Motion.mdx'],
    checks: [
      { name: 'typecheck', passed: true },
      { name: 'build-storybook' },
    ],
    budget: { tokensSpent: 38000, maxTokens: 120000 },
    updatedAt: '2026-12-02T10:30:00Z',
  }),
  task({
    id: 'task_docker-base',
    goal: 'Base Docker y Storybook',
    status: 'completed',
    scope: ['Dockerfile', 'compose.yaml', '.storybook/main.ts'],
    checks: passed('verify-in-docker', 'storybook-builds-in-docker'),
    budget: { tokensSpent: 95000, maxTokens: 200000 },
    updatedAt: '2026-12-01T17:00:00Z',
  }),
  task({
    id: 'task_tabla-tokens',
    goal: 'Tabla de tokens en docs-kit',
    status: 'ready',
    scope: ['src/docs-kit/TokenTable.tsx', 'src/docs-kit/TokenTable.module.css'],
    checks: [
      { name: 'typecheck' },
      { name: 'lint:css' },
    ],
    updatedAt: '2026-12-02T09:30:00Z',
  }),
  task({
    id: 'task_prueba-cancelada',
    goal: 'Prototipo de lienzo con ventanas flotantes',
    status: 'cancelled',
    budget: { tokensSpent: 12000, maxTokens: 100000 },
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

const busyStatuses: CanvasStatus[] = ['ready', 'running', 'verifying', 'blocked', 'completed', 'completed', 'running', 'ready'];

const busyTasks: CanvasTask[] = Array.from({ length: 22 }, (_, i) => {
  const status = busyStatuses[i % busyStatuses.length] ?? 'ready';
  const number = String(i + 1).padStart(2, '0');
  const used = status === 'ready' ? 0 : 20000 + ((i * 13000) % 150000);
  return task({
    id: `task_tarea-${number}`,
    goal: `Tarea ${number}: ${['componente', 'documentación', 'tokens', 'accesibilidad'][i % 4]}`,
    status,
    model: i % 3 === 0 ? 'claude-code/opus' : 'claude-code/sonnet',
    lane: i % 5 === 0 ? 'live' : 'direct',
    scope: Array.from({ length: (i % 3) + 1 }, (_, j) => `src/components/Item${number}/Parte${j + 1}.tsx`),
    checks:
      status === 'ready'
        ? [{ name: 'typecheck' }]
        : [
            { name: 'typecheck', passed: true },
            { name: 'lint:css', passed: status === 'blocked' ? false : status === 'completed' ? true : undefined },
          ],
    budget: { tokensSpent: used, maxTokens: 200000 },
    dependencies: i >= 3 && i % 2 === 1 ? [`task_tarea-${String(i - 2).padStart(2, '0')}`] : [],
    reason: status === 'blocked' ? 'Verificación fallida: lint:css' : undefined,
    cause: status === 'blocked' ? 'work' : undefined,
    updatedAt: `2026-12-02T${String(8 + (i % 10)).padStart(2, '0')}:00:00Z`,
  });
});

busyTasks.push(
  task({
    id: 'task_tarea-23',
    goal: 'Tarea descartada',
    status: 'cancelled',
    budget: { tokensSpent: 5000, maxTokens: 100000 },
  }),
  task({
    id: 'task_tarea-24',
    goal: 'Tarea 24: reemplazo con dependencias',
    status: 'verifying',
    supersedes: 'task_tarea-23',
    dependencies: ['task_tarea-01', 'task_tarea-02'],
    scope: ['src/components/Item24/Item24.tsx'],
    checks: [{ name: 'typecheck' }],
    budget: { tokensSpent: 30000, maxTokens: 200000 },
  }),
);

export const busyWorkspace: CanvasWorkspace = {
  name: 'Phantom Workspace',
  branch: 'phantom/rediseno-componentes',
  tasks: busyTasks,
};

/** PRNG determinista (mulberry32): misma semilla, mismos datos. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GEN_STATUSES: CanvasStatus[] = ['ready', 'running', 'verifying', 'blocked', 'completed', 'completed', 'completed', 'expired'];
const GEN_AREAS = ['components', 'patterns', 'tokens', 'docs', 'api', 'cli', 'infra', 'tests'];
const GEN_SUBJECTS = ['Botón', 'Tabla', 'Diálogo', 'Menú', 'Sesión', 'Caché', 'Índice', 'Exportador', 'Webhook', 'Migración'];
const GEN_VERBS = ['Implementar', 'Refactorizar', 'Documentar', 'Probar', 'Optimizar', 'Revisar'];
const GEN_CHECKS = ['typecheck', 'lint:css', 'build-storybook', 'unit', 'e2e'];

export interface GenerateOptions {
  /** Semilla del generador. */
  seed: number;
  /** Número de tareas (sin contar las cards). */
  count: number;
  id?: string;
  name?: string;
  branch?: string;
  /** Tareas por card coordinada; 0 desactiva las cards. */
  cardSize?: number;
}

/** Genera un workspace determinista de `count` tareas con dependencias y cards. */
export function generateWorkspace({
  seed,
  count,
  id,
  name = `Workspace ${seed}`,
  branch = `phantom/semilla-${seed}`,
  cardSize = 6,
}: GenerateOptions): CanvasWorkspace {
  const rand = random(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;
  const tasks: CanvasTask[] = [];
  let card: string | undefined;
  let cardLeft = 0;
  let cardNumber = 0;

  for (let i = 0; i < count; i++) {
    const number = String(i + 1).padStart(4, '0');
    if (cardSize > 0 && cardLeft === 0 && rand() < 0.3) {
      cardNumber += 1;
      card = `task_${seed}-card-${cardNumber}`;
      cardLeft = 2 + Math.floor(rand() * cardSize);
      tasks.push(
        task({
          id: card,
          goal: `Card ${cardNumber}: ${pick(GEN_SUBJECTS)}`,
          kind: 'card',
          lane: 'coordinated',
          status: 'running',
          model: 'claude-code/opus',
          budget: { tokensSpent: Math.floor(rand() * 400000), maxTokens: 600000 },
        }),
      );
    }
    const status = pick(GEN_STATUSES);
    const area = pick(GEN_AREAS);
    const subject = pick(GEN_SUBJECTS);
    const scope = Array.from(
      { length: 1 + Math.floor(rand() * 3) },
      (_, j) => `src/${area}/${subject}/${j === 0 ? `${subject}.tsx` : `parts/${subject}Parte${j}.module.css`}`,
    );
    const checkNames = GEN_CHECKS.slice(0, 1 + Math.floor(rand() * 3));
    const dependencies: string[] = [];
    if (i > 0 && rand() < 0.45) {
      const previous = tasks.filter((t) => t.kind === 'task');
      for (let d = 0; d < 1 + Math.floor(rand() * 2); d++) {
        const dep = previous[Math.max(0, previous.length - 1 - Math.floor(rand() * 8))];
        if (dep && !dependencies.includes(dep.id)) dependencies.push(dep.id);
      }
    }
    const max = 100000 + Math.floor(rand() * 4) * 50000;
    tasks.push(
      task({
        id: `task_${seed}-t${number}`,
        goal: `${pick(GEN_VERBS)} ${subject.toLowerCase()} de ${area}`,
        status,
        parentTaskId: cardLeft > 0 ? card : undefined,
        lane: cardLeft > 0 ? 'coordinated' : rand() < 0.2 ? 'live' : 'direct',
        model: rand() < 0.3 ? 'claude-code/opus' : 'claude-code/sonnet',
        scope,
        checks: checkNames.map((checkName, k): CanvasCheck => ({
          name: checkName,
          passed:
            status === 'completed'
              ? true
              : status === 'ready'
                ? undefined
                : status === 'blocked' && k === checkNames.length - 1
                  ? false
                  : k === 0
                    ? true
                    : undefined,
        })),
        budget: { tokensSpent: status === 'ready' ? 0 : Math.floor(rand() * max), maxTokens: max },
        dependencies,
        ...(status === 'blocked'
          ? pick([
              { reason: 'Verificación fallida en la ronda 2', cause: 'work' as const },
              { reason: 'PHANTOM_GATE_REFUSED: scope solapado con otra tarea', cause: 'contract' as const },
              { reason: 'Presupuesto de tokens agotado', cause: 'budget' as const },
            ])
          : {}),
        updatedAt: `2026-12-0${1 + Math.floor(rand() * 2)}T${String(8 + Math.floor(rand() * 10)).padStart(2, '0')}:00:00Z`,
      }),
    );
    if (cardLeft > 0) cardLeft -= 1;
  }

  return { id: id ?? `seed-${seed}`, name, branch, tasks };
}

/** Diez repos para la story MultiRepo. */
export const repoWorkspaces: CanvasWorkspace[] = [
  'phantom-workspace',
  'design-system',
  'api-gateway',
  'billing',
  'docs-site',
  'mobile-app',
  'infra',
  'auth-service',
  'analytics',
  'cli',
].map((repo, i) =>
  generateWorkspace({ seed: 101 + i, count: 8 + ((i * 7) % 33), id: repo, name: repo, branch: `phantom/${repo}` }),
);
