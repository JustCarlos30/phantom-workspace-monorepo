/**
 * Árboles reales del workspace, leídos el 2026-12-04 de `phantom events`, de la base del harness
 * (`~/.local/state/phantom/phantom.sqlite`: tareas, corridas y `tokensSpent`), del estado del host
 * (`state.json`: encargos, fases y `agent.step`), de `agent processes`, `agent env list` y de las trazas de
 * subagentes. Horas en local (CST). No se inventa nada: lo que el host no da, no está.
 */
import type { Session } from '../model';
import type { SessionTreeData, TaskLaunch } from '../tree';

const ACCEPTED = 'Aceptación declarada comprobada sobre el artefacto final';

/**
 * «Cadena de sesiones y avisos» (phantom-workspace, terminal af27c792): llegó como encargo de la Organizadora
 * y lanzó una card de seis hijos. Los seis entregaron, pero la verificación conjunta agotó su tiempo y la card
 * se bloqueó a las 00:36; a las 08:50 seguía así.
 */
const cadenaCard: TaskLaunch = {
  kind: 'card',
  id: 'task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6',
  taskId: 'task_acc4ee51',
  title: 'Cadena de sesiones y avisos: seis frentes con archivos disjuntos',
  at: '00:20',
  duration: '16 min',
  lane: 'coordinated',
  phase: 'blocked',
  round: 1,
  model: 'claude-code/sonnet',
  concurrency: 4,
  budget: { tokensSpent: 376_064, maxTokens: 2_600_000 },
  checks: [
    { name: 'suite', passed: false },
    { name: 'build', passed: true },
  ],
  blocker: {
    category: 'work',
    autonomy: 'orchestrator',
    summary: 'La verificación conjunta falló; las entregas permanecen aisladas',
    remedy: '«suite» agotó sus 300 s; «build» pasó en 13 s',
    commands: ['phantom show task_acc4ee51', 'phantom amend task_acc4ee51 --reason …'],
    minutes: 494,
  },
  children: [
    { key: 'hooks', taskId: 'task_255b8760', status: 'completed', duration: '54 s', tokens: { tokensSpent: 37_602, maxTokens: 300_000 }, reason: ACCEPTED },
    { key: 'estados', taskId: 'task_aa7f6d7e', status: 'completed', duration: '1 min', tokens: { tokensSpent: 62_343, maxTokens: 450_000 }, reason: ACCEPTED },
    { key: 'cadena', taskId: 'task_4046e010', status: 'completed', duration: '3 min', tokens: { tokensSpent: 72_597, maxTokens: 450_000 }, reason: ACCEPTED },
    { key: 'subagentes', taskId: 'task_230a1e25', status: 'completed', duration: '1 min', tokens: { tokensSpent: 40_717, maxTokens: 350_000 }, reason: ACCEPTED },
    { key: 'avisos', taskId: 'task_8b414f5a', status: 'completed', duration: '4 min', tokens: { tokensSpent: 114_560, maxTokens: 500_000 }, reason: ACCEPTED },
    { key: 'titulos', taskId: 'task_8b70e554', status: 'completed', duration: '1 min', tokens: { tokensSpent: 48_245, maxTokens: 300_000 }, reason: ACCEPTED },
  ],
};

export const cadena: SessionTreeData = {
  origin: { from: 'handoff', session: 'Organizadora · plan del inventario', project: 'phantom_workspace_refactor', at: '00:06' },
  launches: [cadenaCard],
};

/**
 * La Organizadora (este repo, terminal 4d1c94f3): Carlos le aprobó el plan; tiene seis fases, una tarea que
 * dejó el servicio `vista`, un proceso de prueba y doce encargos repartidos en tres proyectos.
 */
export const organizadora: SessionTreeData = {
  origin: { from: 'you' },
  planTitle: 'Cumplir el inventario del rediseño',
  chain: false,
  phases: [
    { id: 'frentes', title: 'Frentes en paralelo: app, harness y sistema de diseño', status: 'running' },
    { id: 'integrar', title: 'Integrar las ramas listas, con tu sí', status: 'pending' },
    { id: 'propagar', title: 'Propagar skills: reinstalar el harness y release de la app', status: 'pending' },
    { id: 'ds-fase2', title: 'DS: navegador, nota, imagen, grupo, ajustes, espacios y minimapa', status: 'pending' },
    { id: 'ds-arbol', title: 'DS: árbol de subdelegación', status: 'pending' },
    { id: 'mobile', title: 'phantom-mobile al sistema nuevo', status: 'pending' },
  ],
  launches: [
    {
      kind: 'task',
      id: 'task_ccd4c5ee-d174-45f3-81ac-57acfba9d3ca',
      taskId: 'task_ccd4c5ee',
      title: 'Servicio `vista` en compose.yaml: un Storybook por sesión en un puerto libre',
      at: '00:05',
      duration: '46 s',
      lane: 'direct',
      phase: 'completed',
      acceptance: 'accepted',
      round: 1,
      model: 'claude-code/haiku',
      checks: [{ name: 'compose válido', passed: true }],
    },
    {
      kind: 'process',
      id: '633ad04a-f58f-4514-9c3c-5d0e6a73d66b',
      title: 'Prueba: proxy *.localhost (6100)',
      command: 'node /tmp/titi-exp/proxy.mjs',
      at: 'ayer 18:08',
      state: 'stopped',
      port: 6100,
      owner: { self: true },
    },
    {
      kind: 'handoff',
      id: '7db4e9a3',
      title: 'Skill: doctrina de delegación y deberes del orquestador',
      at: 'ayer 18:53',
      to: { project: 'harness_engineer', session: 'Skill: doctrina de delegación y deberes del orquestador', branch: 'phantom/terminal-7db4e9a3' },
      status: 'review',
      step: 'Encargo task_72d446dd terminado: verifica que funciona de verdad y si necesita algo más',
    },
    {
      kind: 'handoff',
      id: '5132ca7f',
      title: 'Skills: entorno, organizadora y deberes de las terminales',
      at: 'ayer 18:53',
      to: { project: 'phantom-workspace', session: 'Skills: entorno, organizadora y deberes de las terminales', branch: 'phantom/terminal-5132ca7f' },
      status: 'review',
      step: 'Encargo task_a31a1c8e terminado: verifica que funciona de verdad y si necesita algo más',
    },
    {
      kind: 'handoff',
      id: 'af27c792',
      title: 'Cadena de sesiones y avisos',
      at: '00:06',
      to: { project: 'phantom-workspace', session: 'Cadena de sesiones y avisos', branch: 'phantom/terminal-af27c792' },
      status: 'blocked',
      step: 'Encargo task_acc4ee51 sin completar: La verificación conjunta falló; las entregas permanecen aisladas',
    },
    {
      kind: 'handoff',
      id: 'c3be2fcf',
      title: 'Previews: un Docker por proyecto y una vista por sesión',
      at: '00:06',
      to: { project: 'phantom-workspace', session: 'Previews: un Docker por proyecto y una vista por sesión', branch: 'phantom/terminal-c3be2fcf' },
      status: 'blocked',
      step: 'Leyendo encargo de previews e inventario',
    },
    {
      kind: 'handoff',
      id: '40ea988e',
      title: 'Arreglos sueltos: zonas, review, arrange y dueño de procesos',
      at: '00:07',
      to: { project: 'phantom-workspace', session: 'Arreglos sueltos: zonas, review, arrange y dueño de procesos', branch: 'phantom/terminal-40ea988e' },
      status: 'review',
      step: 'Encargo task_044df147 terminado: verifica que funciona de verdad y si necesita algo más',
    },
    {
      kind: 'handoff',
      id: 'cc1ed18b',
      title: 'Retención de worktrees de corridas y «Sin cerrar» en el tablero',
      at: '00:07',
      to: { project: 'harness_engineer', session: 'Retención de worktrees de corridas y «Sin cerrar» en el tablero', branch: 'phantom/terminal-cc1ed18b' },
      status: 'review',
      step: 'Encargo task_cb61fd1f terminado: verifica que funciona de verdad y si necesita algo más',
    },
    {
      kind: 'handoff',
      id: 'dc32317b',
      title: 'Titi organiza: ADR, estados y autonomía',
      at: '00:07',
      to: { project: 'phantom_workspace_refactor', session: 'Titi organiza: ADR, estados y autonomía', branch: 'phantom/terminal-dc32317b' },
      status: 'integrated',
      step: 'Integrada en main (a0096f7)',
    },
    {
      kind: 'handoff',
      id: '9d5ee233',
      title: 'Pegar imágenes en el chat, la terminal y las sesiones',
      at: '08:47',
      to: { project: 'phantom-workspace', session: 'Pegar imágenes en el chat, la terminal y las sesiones', branch: 'phantom/terminal-9d5ee233' },
      status: 'working',
    },
    {
      kind: 'handoff',
      id: '148304a6',
      title: 'Objetos del lienzo: navegador, nota e imagen',
      at: '08:47',
      to: { project: 'phantom_workspace_refactor', session: 'Objetos del lienzo: navegador, nota e imagen', branch: 'phantom/terminal-148304a6' },
      status: 'working',
      step: 'Leyendo inventario y SessionNode',
    },
    {
      kind: 'handoff',
      id: 'f66d4a8b',
      title: 'Árbol de subdelegación en la sesión',
      at: '08:47',
      to: { project: 'phantom_workspace_refactor', session: 'Árbol de subdelegación en la sesión', branch: 'phantom/terminal-f66d4a8b' },
      status: 'working',
      step: 'Escribiendo SessionTree con datos reales',
    },
    {
      kind: 'handoff',
      id: 'e2cd48a6',
      title: 'Ajustes: las ocho secciones, Avisos y Atajos',
      at: '08:48',
      to: { project: 'phantom_workspace_refactor', session: 'Ajustes: las ocho secciones, Avisos y Atajos', branch: 'phantom/terminal-e2cd48a6' },
      status: 'working',
      step: 'Leyendo inventario y patrones',
    },
    {
      kind: 'handoff',
      id: '44ef6158',
      title: 'Espacios y minimapa',
      at: '08:48',
      to: { project: 'phantom_workspace_refactor', session: 'Espacios y minimapa', branch: 'phantom/terminal-44ef6158' },
      status: 'working',
      step: 'Levantando vista y diseñando espacios y minimapa',
    },
  ],
};

/**
 * Una terminal de este repo (d419b744) revisó el commit de «Titi organiza» con un subagente en segundo plano
 * y, con lo que encontró, mandó un encargo. Su rama ya entró (`fdcbf8d`).
 */
export const revision: SessionTreeData = {
  launches: [
    {
      kind: 'subagent',
      id: 'toolu_01FdaXTTH9hJUFtxpJNRoczv',
      agent: 'revisor',
      title: 'Review Titi organiza commit',
      at: '00:33',
      status: 'done',
      steps: 34,
      background: true,
      activity: 'Revisé c9e5147 sobre main (874a3fd). El typecheck pasa. Encontré un bug de comportamiento y varios riesgos y menores.',
    },
    {
      kind: 'handoff',
      id: 'e7c782b4',
      title: 'Titi organiza: avisos por notice y tres arreglos',
      at: '00:37',
      to: { project: 'phantom_workspace_refactor', session: 'Encargo: Titi organiza: avisos por notice y tres arreglos', branch: 'phantom/terminal-e7c782b4' },
      status: 'review',
      step: 'Rama lista para revisión: avisos por notice y tres arreglos',
    },
  ],
};

/**
 * La card de los fundamentos del sistema de diseño (2026-12-02), en su minuto 08:50:30: «standards» ya entregó,
 * «platform» trabaja y «foundation-docs» espera su entrega (`dependencies: ["platform"]`). Acabó aceptada a
 * las 08:54 con 143 663 tokens de 750 000. El gasto no llega como evento, se consulta: en esta foto no hay
 * presupuesto ni gasto de los hijos en marcha porque nadie lo consultó en ese minuto.
 */
export const fundamentos: SessionTreeData = {
  origin: { from: 'you' },
  launches: [
    {
      kind: 'card',
      id: 'task_37638c1f-2c17-49d0-a117-63ab7572397b',
      taskId: 'task_37638c1f',
      title: 'Fundamentos del sistema de diseño Phantom: platform, standards y foundation-docs',
      at: '08:49',
      duration: '1 min',
      lane: 'coordinated',
      phase: 'children',
      round: 1,
      concurrency: 2,
      checks: [
        { name: 'verify-image' },
        { name: 'storybook-static-build' },
      ],
      children: [
        { key: 'platform', taskId: 'task_3f3b377e', status: 'running' },
        { key: 'standards', taskId: 'task_261585c0', status: 'completed', duration: '55 s', tokens: { tokensSpent: 23_439, maxTokens: 200_000 }, reason: ACCEPTED },
        { key: 'foundation-docs', taskId: 'task_5758297b', status: 'ready', dependsOn: ['platform'] },
      ],
    },
  ],
};

/** La misma card al acabar (08:54): conjunto integrado y comprobado sobre el workspace final. */
export const fundamentosAceptada: SessionTreeData = {
  origin: { from: 'you' },
  launches: [
    {
      kind: 'card',
      id: 'task_37638c1f-2c17-49d0-a117-63ab7572397b',
      taskId: 'task_37638c1f',
      title: 'Fundamentos del sistema de diseño Phantom: platform, standards y foundation-docs',
      at: '08:49',
      duration: '5 min',
      lane: 'coordinated',
      phase: 'completed',
      acceptance: 'accepted',
      round: 1,
      concurrency: 2,
      budget: { tokensSpent: 143_663, maxTokens: 750_000 },
      checks: [
        { name: 'verify-image', passed: true },
        { name: 'storybook-static-build', passed: true },
      ],
      children: [
        { key: 'platform', taskId: 'task_3f3b377e', status: 'completed', duration: '2 min', tokens: { tokensSpent: 48_285, maxTokens: 300_000 }, reason: ACCEPTED },
        { key: 'standards', taskId: 'task_261585c0', status: 'completed', duration: '55 s', tokens: { tokensSpent: 23_439, maxTokens: 200_000 }, reason: ACCEPTED },
        { key: 'foundation-docs', taskId: 'task_5758297b', status: 'completed', dependsOn: ['platform'], duration: '3 min', tokens: { tokensSpent: 71_939, maxTokens: 250_000 }, reason: ACCEPTED },
      ],
    },
  ],
};

/**
 * Esta misma sesión (f66d4a8b) mientras se escribía: encargo de la Organizadora y su Storybook propio,
 * levantado con `env up vista` en un puerto libre.
 */
export const arbol: SessionTreeData = {
  origin: { from: 'handoff', session: 'Organizadora · plan del inventario', project: 'phantom_workspace_refactor', at: '08:47' },
  launches: [
    {
      kind: 'service',
      id: 'vista',
      service: 'vista',
      title: 'Storybook de esta sesión',
      purpose: 'Storybook de una sesión en un puerto libre; varias a la vez sin chocar',
      lifecycle: 'ephemeral',
      status: 'running',
      url: 'http://127.0.0.1:32775/',
      at: '08:51',
      owner: { self: true },
    },
  ],
};

/** La sesión «Cadena» como la ve el lienzo: delegó la card y declaró el bloqueo. */
export const cadenaSession: Session = {
  id: 'af27c792-85f1-4ae9-a590-29fae8e59295',
  title: 'Cadena de sesiones y avisos',
  provider: 'claude',
  view: 'chat',
  project: { name: 'phantom-workspace', branch: 'phantom/terminal-af27c792', ownWorktree: true },
  model: { requested: 'opus', effort: 'high' },
  permissionMode: 'auto',
  messages: [
    {
      id: 'm1',
      role: 'assistant',
      status: 'done',
      at: '00:20',
      parts: [
        { type: 'delegation', id: 'd1', taskId: 'task_acc4ee51', goal: cadenaCard.title, lane: 'coordinated', model: 'claude-code/sonnet', outcome: 'blocked' },
        { type: 'text', text: 'Encargo task_acc4ee51 sin completar: La verificación conjunta falló; las entregas permanecen aisladas' },
      ],
    },
  ],
  run: { ...cadenaCard, goal: cadenaCard.title, children: cadenaCard.children },
  declared: { status: 'blocked', reason: 'La verificación conjunta falló; las entregas permanecen aisladas' },
  updated: '8 h',
  duration: '8 h 44 min',
};

/**
 * La misma sesión con su vista previa como servicio de alcance `session` (§4) y el Storybook del proyecto
 * («En vivo», 6006) que levantó otra sesión. La fila «Vista previa» queda fija bajo la cabecera.
 */
export const vistaPrevia: SessionTreeData = {
  ...arbol,
  launches: [
    {
      kind: 'service',
      id: 'vista',
      service: 'vista',
      title: 'Vista previa',
      scope: 'session',
      host: 'arbol-de-subdelegacion.phantom-workspace-refactor.localhost',
      lifecycle: 'ephemeral',
      status: 'healthy',
      url: 'http://127.0.0.1:32775/',
      at: '08:51',
      owner: { self: true },
    },
    {
      kind: 'service',
      id: 'storybook',
      service: 'storybook',
      title: 'En vivo',
      scope: 'project',
      purpose: 'Storybook dev del sistema de diseño',
      lifecycle: 'persistent',
      status: 'healthy',
      url: 'http://127.0.0.1:6006/',
      at: 'ayer',
      owner: { self: false, title: 'Terminal' },
    },
  ],
};

/** Se durmió: había cuatro vistas vivas y era la que menos se miraba. */
export const vistaDormida: SessionTreeData = {
  ...vistaPrevia,
  launches: vistaPrevia.launches.map((launch) => (launch.id === 'vista' && launch.kind === 'service' ? { ...launch, asleep: true, detail: 'hace 18 min' } : launch)),
};

/** Levantando: instala dependencias en la imagen del lockfile. */
export const vistaLevantando: SessionTreeData = {
  ...vistaPrevia,
  launches: vistaPrevia.launches.map((launch) => (launch.id === 'vista' && launch.kind === 'service' ? { ...launch, status: 'starting', detail: 'Instalando dependencias' } : launch)),
};
