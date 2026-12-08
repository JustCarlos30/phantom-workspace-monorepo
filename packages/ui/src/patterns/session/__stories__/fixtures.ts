/**
 * Sesiones de muestra, una por estado. Los textos y las formas salen de trazas y eventos reales del workspace
 * (herramientas, motivos de bloqueo literales del harness); nada corre de verdad.
 */
import type { Session, SessionMessage } from '../model';

const user = (id: string, text: string, at?: string): SessionMessage => ({ id, role: 'user', status: 'done', at, parts: [{ type: 'text', text }] });

const project = { name: 'phantom_workspace_refactor', branch: 'phantom/terminal-39757e15', ownWorktree: true };

const opening: SessionMessage[] = [
  user('m1', 'Crea el nodo de sesión con sus tres bandas de zoom y móntalo en el lienzo.', '19:01'),
  {
    id: 'm2',
    role: 'assistant',
    status: 'done',
    at: '19:02',
    usage: { duration: '1 min 12 s', cost: '0,21 $' },
    parts: [
      { type: 'thinking', text: 'El lienzo ya tiene tres bandas (far, mid, near) con histéresis. El nodo debe conservar su caja entre bandas para que nada salte.' },
      { type: 'tool', id: 't1', name: 'Read', detail: 'src/patterns/canvas/ENGINE.md', status: 'done' },
      { type: 'tool', id: 't2', name: 'Read', detail: 'src/patterns/canvas/Canvas.tsx', status: 'done' },
      { type: 'tool', id: 't3', name: 'Grep', detail: 'bandFor en src/patterns/canvas', status: 'done', output: 'engine/camera.ts:28  export function bandFor(z, previous)\nCanvas.tsx:84       export const detailForZoom = (zoom) => bandFor(zoom)' },
      { type: 'text', text: 'El motor ya resuelve las bandas. Creo el modelo de la sesión y una sola función de estado; después el nodo.' },
    ],
  },
];

/** Trabajando: turno en curso con una herramienta y un subagente corriendo. */
export const working: Session = {
  id: 'working',
  title: 'Nodo de sesión con tres bandas',
  provider: 'claude',
  view: 'chat',
  project,
  model: { requested: 'fable', observed: 'claude-fable-5-2', effort: 'medium' },
  permissionMode: 'auto',
  running: true,
  context: { tokens: 57_367, window: 200_000 },
  cost: '0,84 $',
  updated: 'ahora',
  duration: '12 min',
  plan: [
    { id: 'p1', title: 'Modelo y estado', status: 'done' },
    { id: 'p2', title: 'Nodo en tres bandas', status: 'running' },
    { id: 'p3', title: 'Decisiones y campo', status: 'pending' },
    { id: 'p4', title: 'Montaje en el lienzo', status: 'pending' },
  ],
  messages: [
    ...opening,
    user('m3', 'Sigue con el nodo. Que la decisión se alcance desde cualquier zoom.', '19:06'),
    {
      id: 'm4',
      role: 'assistant',
      status: 'streaming',
      at: '19:06',
      parts: [
        { type: 'text', text: 'Empiezo por la cabecera y la línea de estado, que comparten las tres bandas.' },
        { type: 'tool', id: 't4', name: 'Write', detail: 'src/patterns/session/model.ts', status: 'done', diff: { added: 312, removed: 0 } },
        { type: 'tool', id: 't5', name: 'Edit', detail: 'src/patterns/canvas/Canvas.tsx', status: 'done', diff: { added: 46, removed: 9 } },
        {
          type: 'agent',
          id: 'a1',
          kind: 'Explore',
          prompt: 'Catalogar los eventos que emite el harness durante una ejecución',
          model: 'haiku',
          status: 'running',
          total: 26,
          text: 'El journal tiene unos 60 tipos; el stream expone 30.',
          steps: [
            { id: 'a1s1', name: 'Read', detail: 'src/store.mjs', status: 'done' },
            { id: 'a1s2', name: 'Grep', detail: 'store.event( en src/', status: 'done' },
            { id: 'a1s3', name: 'Read', detail: 'src/task-events.mjs', status: 'running' },
          ],
        },
        { type: 'tool', id: 't6', name: 'Bash', detail: 'npm run typecheck', status: 'running' },
      ],
    },
  ],
  queue: [
    { id: 'q1', text: 'Cuando acabes, documenta el patrón en DESIGN.md.' },
    { id: 'q2', text: 'Y añade una story con todos los estados.' },
  ],
  changes: {
    files: 4,
    added: 402,
    removed: 21,
    list: [
      { path: 'src/patterns/session/model.ts', added: 312, removed: 0, kind: 'new' },
      { path: 'src/patterns/canvas/Canvas.tsx', added: 46, removed: 9 },
      { path: 'src/patterns/canvas/engine/useCanvasInput.ts', added: 13, removed: 0 },
      { path: 'src/patterns/mesa/Mesa.stories.tsx', added: 31, removed: 12 },
    ],
  },
};

/** Permiso pendiente: la conversación se detiene hasta que respondas. Hay dos; se enseña una. */
export const permission: Session = {
  ...working,
  changes: undefined,
  id: 'permission',
  title: 'Migrar tokens de V3',
  permissionMode: 'ask',
  updated: '2 min',
  duration: '25 min',
  plan: undefined,
  queue: undefined,
  messages: [
    user('m1', 'Retira la tubería de tokens legado.', '18:40'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'streaming',
      at: '18:41',
      parts: [
        { type: 'text', text: 'Nadie importa ya `src/tokens/`. Para retirarla hay que borrar la carpeta generada y la configuración de Style Dictionary.' },
        { type: 'tool', id: 't1', name: 'Grep', detail: 'src/tokens en src/', status: 'done' },
        { type: 'permission', id: 'perm1', tool: 'Bash', detail: 'rm -rf tokens/ style-dictionary.config.mjs', reason: 'Borra la fuente legado de tokens', status: 'pending', danger: true },
        { type: 'permission', id: 'perm2', tool: 'Edit', detail: 'package.json', reason: 'Quita el script tokens:build', status: 'pending' },
      ],
    },
  ],
};

/** Pregunta del agente, con opciones y respuesta libre. */
export const question: Session = {
  ...working,
  changes: undefined,
  id: 'question',
  title: 'Balance de unidades',
  project: { name: 'pixel empires', branch: 'combate' },
  updated: '25 min',
  duration: '52 min',
  plan: undefined,
  queue: undefined,
  messages: [
    user('m1', 'Ajusta el coste de la caballería.', '18:10'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'streaming',
      at: '18:12',
      parts: [
        { type: 'text', text: 'La caballería gana el 71 % de los combates contra infantería al mismo coste. Hay dos formas de corregirlo.' },
        {
          type: 'question',
          id: 'q1',
          status: 'pending',
          questions: [
            {
              header: 'Balance',
              question: '¿Cómo quieres corregir la caballería?',
              options: [
                { label: 'Subir su coste', description: 'De 80 a 110 de oro. No cambia el combate.' },
                { label: 'Bajar su daño', description: 'De 14 a 11. Cambia la duración de las batallas.' },
                { label: 'Las dos, a medias', description: 'Coste 95 y daño 12.' },
              ],
            },
          ],
        },
      ],
    },
  ],
};

/** Ejecución del harness verificando: fase, ronda, checks con conteos y presupuesto. */
export const verifying: Session = {
  ...working,
  changes: undefined,
  id: 'verifying',
  title: 'PTY resize en Wayland',
  provider: 'opencode',
  model: { requested: 'opencode/gpt-5.2', effort: 'high' },
  project: { name: 'phantom-workspace', branch: 'phantom/task-4f2a' },
  running: false,
  updated: 'ahora',
  duration: '18 min',
  plan: undefined,
  queue: undefined,
  messages: [user('m1', 'Corrige el tamaño de la terminal al redimensionar en Wayland.', '18:44')],
  run: {
    taskId: 'task-4f2a',
    goal: 'El PTY sigue al tamaño del panel en Wayland',
    lane: 'direct',
    phase: 'checks',
    round: 2,
    activity: 'Corre test/terminal-resize.mjs',
    budget: { tokensSpent: 118_000, maxTokens: 180_000 },
    checks: [
      { name: 'npm run typecheck', passed: true },
      { name: 'node --test test/terminal-resize.mjs', tests: { passed: 9, total: 12 } },
      { name: 'npm run lint:css' },
    ],
  },
};

/** Delegó en Phantom: el agente registró una tarea en el harness y espera; la tarjeta queda en el hilo. */
export const delegated: Session = {
  ...working,
  id: 'delegated',
  title: 'Retirar la barra lateral de V3',
  updated: 'ahora',
  duration: '22 min',
  plan: undefined,
  queue: [{ id: 'q1', text: 'Si pasa, incorpóralo a main.' }],
  changes: {
    files: 3,
    added: 18,
    removed: 441,
    list: [
      { path: 'src/patterns/sidebar/Sidebar.tsx', removed: 296, kind: 'deleted' },
      { path: 'src/patterns/sidebar/Sidebar.module.css', removed: 133, kind: 'deleted' },
      { path: 'src/patterns/mesa/model.ts', added: 18, removed: 12 },
    ],
  },
  messages: [
    user('m1', 'Retira la barra lateral de V3 y deja su modelo en la mesa.', '18:58'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'streaming',
      at: '18:59',
      parts: [
        { type: 'text', text: 'Es un cambio acotado con checks claros: lo delego en Phantom como tarea directa y sigo cuando verifique.' },
        { type: 'tool', id: 't1', name: 'Bash', detail: 'phantom create --workspace "$PWD" contrato.json', status: 'done', output: '{ "id": "task-c41d", "status": "ready", "lane": "direct" }' },
        { type: 'delegation', id: 'd1', taskId: 'task-c41d', goal: 'Retirar Patterns/Sidebar y mover su modelo de datos a src/patterns/mesa/model.ts', lane: 'direct', model: 'claude-code/sonnet' },
      ],
    },
  ],
  run: {
    taskId: 'task-c41d',
    goal: 'Retirar Patterns/Sidebar',
    lane: 'direct',
    phase: 'checks',
    round: 1,
    activity: 'Corre npm run verify',
    budget: { tokensSpent: 64_000, maxTokens: 160_000 },
    checks: [
      { name: 'npm run typecheck', passed: true },
      { name: 'npm run lint:css' },
    ],
  },
};

/** Card coordinada: hijos en paralelo. */
export const coordinating: Session = {
  ...verifying,
  id: 'coordinating',
  title: 'Sesiones: modelo, nodo y montaje',
  provider: 'claude',
  model: { requested: 'claude-code/sonnet', observed: 'claude-sonnet-5-5', effort: 'medium' },
  duration: '31 min',
  run: {
    taskId: 'card-91c0',
    goal: 'Sesiones en el lienzo',
    lane: 'coordinated',
    phase: 'children',
    round: 1,
    budget: { tokensSpent: 240_000, maxTokens: 600_000 },
    checks: [{ name: 'npm run verify' }],
    children: [
      { key: 'modelo', status: 'completed' },
      { key: 'nodo', status: 'running', activity: 'Edita SessionNode.tsx' },
      { key: 'decisiones', status: 'running', activity: 'Corre typecheck' },
      { key: 'montaje', status: 'ready' },
    ],
  },
};

/** Bloqueo que solo tú resuelves: literal del harness, con remedio y comandos. */
export const blocked: Session = {
  ...verifying,
  id: 'blocked',
  title: 'Notificaciones push',
  provider: 'claude',
  model: { requested: 'claude-code/sonnet', observed: 'claude-sonnet-5-5', effort: 'medium' },
  project: { name: 'phantom-mobile', branch: 'phantom/task-77be' },
  updated: '12 min',
  duration: '40 min',
  changes: {
    files: 2,
    added: 96,
    removed: 8,
    list: [
      { path: 'src/push/register.ts', added: 71, removed: 8 },
      { path: 'test/push.mjs', added: 25, removed: 0, kind: 'new' },
    ],
  },
  messages: [
    user('m1', 'Añade notificaciones push en Android.', '18:20'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      at: '18:22',
      parts: [
        { type: 'text', text: 'Lo delego en Phantom con las pruebas de test/push.mjs como aceptación.' },
        { type: 'delegation', id: 'd1', taskId: 'task-77be', goal: 'Notificaciones push en Android', lane: 'direct', model: 'claude-code/sonnet', outcome: 'blocked' },
      ],
    },
  ],
  run: {
    taskId: 'task-77be',
    goal: 'Notificaciones push en Android',
    lane: 'direct',
    phase: 'blocked',
    round: 3,
    budget: { tokensSpent: 180_000, maxTokens: 180_000 },
    checks: [
      { name: 'npm run typecheck', passed: true },
      { name: 'node --test test/push.mjs', passed: false, tests: { passed: 5, total: 8 } },
    ],
    blocker: {
      category: 'work',
      autonomy: 'human',
      summary: 'Verificación fallida; margen de reparación agotado',
      remedy: 'Tres pruebas de test/push.mjs siguen fallando tras dos reparaciones. Amplía el margen o revisa el contrato.',
      commands: ['phantom show task-77be', 'phantom amend task-77be --max-repairs 4'],
    },
  },
};

/** Se arregla sola: espera cuota. No es amarillo ni rojo. */
export const waiting: Session = {
  ...verifying,
  id: 'waiting',
  title: 'Radar Git: ramas huérfanas',
  provider: 'claude',
  model: { requested: 'claude-code/opus', effort: 'high' },
  updated: '6 min',
  duration: '1 h 4 min',
  run: undefined,
  quota: { state: 'waiting', from: 'claude', resumesAt: '21:30' },
  messages: [
    user('m1', 'Encuentra las ramas sin integrar de más de una semana.', '18:02'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'stopped',
      at: '18:40',
      parts: [
        { type: 'text', text: 'Llevo 14 de 31 ramas revisadas.' },
        { type: 'notice', text: 'Espera cuota: la ventana de 5 h se reanuda a las 21:30.' },
      ],
    },
  ],
};

/** El turno falló: el error del proveedor, tal cual. */
export const failed: Session = {
  ...working,
  changes: undefined,
  id: 'failed',
  title: 'Estado vacío del lienzo',
  provider: 'codex',
  model: { requested: 'gpt-5.2-codex', effort: 'medium' },
  permissionMode: 'auto',
  running: false,
  updated: '8 min',
  duration: '9 min',
  plan: undefined,
  queue: undefined,
  messages: [
    user('m1', 'Dibuja el estado vacío con Titi.', '18:50'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'error',
      at: '18:52',
      error: 'model_request_permanent: el proveedor rechazó la petición (400)',
      parts: [
        { type: 'tool', id: 't1', name: 'shell', detail: 'ls src/patterns/canvas', status: 'done' },
        { type: 'tool', id: 't2', name: 'edit', detail: 'src/patterns/canvas/Canvas.tsx', status: 'stopped' },
      ],
    },
  ],
};

/** Terminó y dejó cambios: lo único que te espera es revisarlos. */
export const review: Session = {
  ...working,
  id: 'review',
  title: 'Tipografía Onest y Commit Mono',
  running: false,
  updated: '3 min',
  duration: '48 min',
  queue: undefined,
  plan: [
    { id: 'p1', title: 'Fuentes empaquetadas', status: 'done' },
    { id: 'p2', title: 'Escala tipográfica', status: 'done' },
    { id: 'p3', title: 'Páginas de Foundations', status: 'done' },
  ],
  changes: { files: 8, added: 59, removed: 25 },
  declared: { status: 'review' },
  messages: [
    user('m1', 'Pon Onest como sans y Commit Mono como mono, empaquetadas, y que Foundations las enseñe en oscuro y claro.', '18:52'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      at: '19:40',
      usage: { duration: '48 min', cost: '2,10 $' },
      parts: [
        { type: 'tool', id: 't1', name: 'Edit', detail: 'src/foundations/tokens.css', status: 'done', diff: { added: 8, removed: 6 } },
        { type: 'tool', id: 't2', name: 'Bash', detail: 'npm run verify', status: 'done', output: 'tokens:build ✓\nlint:css ✓\ntypecheck ✓' },
        { type: 'text', text: 'Onest queda como sans y Commit Mono como mono. La escala pasa `npm run verify`; las páginas de Foundations muestran oscuro y claro.' },
      ],
    },
  ],
};

/** Codex terminó, pero al integrar su rama choca con main: rojo, y el verbo es ir a verla. */
export const conflict: Session = {
  id: 'push',
  title: 'Service worker y suscripción',
  provider: 'codex',
  view: 'chat',
  project: { ...project, branch: 'sesion/push' },
  model: { requested: 'gpt-5.2-codex', effort: 'medium' },
  permissionMode: 'auto',
  updated: '6 min',
  duration: '31 min',
  integration: 'conflict',
  changes: { files: 4, added: 26, removed: 2 },
  messages: [
    user('m1', 'Registra el service worker y guarda la suscripción en el servidor.', '18:20'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      at: '18:51',
      usage: { duration: '31 min' },
      parts: [
        { type: 'tool', id: 't1', name: 'shell', detail: 'node --test test/push.mjs', status: 'done', output: '✔ guarda la suscripción (12 ms)\n✔ sin service worker no se registra (3 ms)' },
        { type: 'text', text: 'El service worker se registra con su ámbito y la suscripción se guarda en /push/subscriptions. La prueba pasa.' },
      ],
    },
  ],
};

/** Aceptada: espera su turno en la cola de integración. */
export const queued: Session = {
  ...conflict,
  id: 'queued',
  title: 'Atajos de la mesa',
  provider: 'claude',
  project,
  model: { requested: 'sonnet', observed: 'claude-sonnet-5-5', effort: 'medium' },
  updated: '1 min',
  duration: '22 min',
  integration: 'queued',
  changes: { files: 3, added: 41, removed: 12 },
  messages: [
    user('m1', 'Registra los atajos de la mesa en un solo sitio y que la paleta los enseñe.', '18:02'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      at: '18:24',
      usage: { duration: '22 min', cost: '0,62 $' },
      parts: [{ type: 'text', text: 'Los atajos salen de commands.ts y la paleta los pinta con Kbd. Ninguno pisa a la terminal.' }],
    },
  ],
};

/** Ya entró en main: hecho, en neutro. */
export const integrated: Session = {
  ...queued,
  id: 'integrated',
  title: 'Iconos con Hugeicons',
  updated: '25 min',
  duration: '35 min',
  integration: 'integrated',
  changes: { files: 6, added: 118, removed: 97 },
  messages: [
    user('m1', 'Cambia los iconos a Hugeicons y deja el mismo nombre en todos los sitios.', '17:10'),
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      at: '17:45',
      usage: { duration: '35 min', cost: '0,94 $' },
      parts: [{ type: 'text', text: 'Hugeicons entra con los mismos nombres; Icon resuelve cada uno y el resto del código no cambia.' }],
    },
  ],
};

/** Terminó sin dejar nada pendiente: neutro. */
export const finished: Session = { ...review, id: 'finished', title: 'Explicar el motor del lienzo', changes: undefined, declared: undefined, plan: undefined, unseen: true };

/** Respuesta con Markdown: negrita, listas, tareas, código, cita y enlace se pintan formateados, no con sus signos. */
export const markdown: Session = {
  ...finished,
  id: 'markdown',
  title: 'Respuesta con Markdown',
  messages: [
    user('mk1', 'Resume el plan y qué falta.', '10:02'),
    {
      id: 'mk2',
      role: 'assistant',
      status: 'done',
      at: '10:03',
      parts: [
        {
          type: 'text',
          text: [
            '## Plan',
            'Lo **importante** va primero y lo *secundario* después; el archivo es `Mesa.tsx`.',
            '- Indicador de conexión del host',
            '- Estado vacío con acción',
            '1. Verificar con `npm run verify`',
            '2. Registrar el cambio',
            '- [x] Barra de sesiones montada',
            '- [ ] Acciones de fila',
            '> El host no expone renombrar ni archivar todavía.',
            '```ts\nconst estado = host.state;\n```',
            'Detalles en [DESIGN.md](https://example.com/design).',
          ].join('\n\n'),
        },
      ],
    },
  ],
};

/**
 * Cierre de memoria (AGENTS.md): `memoria: noop (motivo)` no se pinta ni en el hilo ni en el resumen; `add` y
 * `edit` sí. El texto guardado conserva la línea: la quita `withoutMemoryNoop` al pintar.
 */
export const memoryClosing: Session = {
  ...finished,
  id: 'memoryClosing',
  title: 'Cierres de memoria',
  messages: [
    user('mc1', '¿Por qué parpadea el indicador de conexión?', '10:02'),
    {
      id: 'mc2',
      role: 'assistant',
      status: 'done',
      at: '10:03',
      parts: [{ type: 'text', text: 'El host reenvía el estado en cada latido; ya lo filtro por revisión.\n\nmemoria: add bug.desktop.indicador-parpadea' }],
    },
    user('mc3', 'Renombra la variable a `estado`.', '10:05'),
    {
      id: 'mc4',
      role: 'assistant',
      status: 'done',
      at: '10:06',
      parts: [{ type: 'text', text: 'Renombrada en `Mesa.tsx`; `npm run verify` pasa.\n\nmemoria: noop (cambio mecánico, nada que recordar)' }],
    },
  ],
};

/** Sin avances: lleva quieta más del tope (`ESCALATE_MINUTES`) y sube a «Te esperan». */
export const stalled: Session = { ...working, changes: undefined,
  id: 'stalled', title: 'Servicios Docker del entorno', stalledMinutes: 18, updated: '18 min', queue: undefined };

/** Sin actividad: quieta, pero aún dentro del tope. No sube. */
export const idle: Session = { ...working, changes: undefined,
  id: 'idle', title: 'Migrar Select a React Aria', stalledMinutes: 6, updated: '6 min', queue: undefined };

/** En bucle: el harness sospecha que repite la misma llamada (`run.loop_suspected`). */
export const loop: Session = {
  ...verifying,
  id: 'loop',
  title: 'Contraste del tema claro',
  run: { ...verifying.run!, taskId: 'task-77b1', goal: 'Contraste AA en el tema claro', phase: 'repair', round: 3, activity: 'Corre npm run typecheck', loop: { call: 'Bash · npm run typecheck', repeats: 7 } },
};

/** Su turno terminó y espera a la tarea que delegó: no está en reposo. */
export const awaitingTask: Session = {
  ...delegated,
  id: 'awaiting-task',
  title: 'Quitar el modelo viejo de la barra',
  running: false,
  queue: undefined,
  messages: delegated.messages.map((message) => (message.status === 'streaming' ? { ...message, status: 'done' } : message)),
};

/** Su turno terminó y dejó un proceso vivo: espera por él. */
export const awaitingProcess: Session = {
  ...finished,
  id: 'awaiting-process',
  title: 'Revisión del visor',
  unseen: false,
  processes: [{ id: 'p1', title: 'Storybook revisión visor · 6066', running: true, url: 'http://localhost:6066' }],
};

/** Dejó deberes y ya no hace nada: va al resumen de Titi. */
export const pendingClose: Session = {
  ...finished,
  id: 'pending-close',
  title: 'Tokens de densidad compacta',
  unseen: false,
  updated: '2 días',
  chores: [
    { kind: 'task-blocked', title: 'task_91c0 · presupuesto agotado', age: '16 días' },
    { kind: 'uncommitted', title: '4 archivos', age: '2 días' },
  ],
};

/** Compactando el contexto. */
export const compacting: Session = { ...working, changes: undefined,
  id: 'compacting', title: 'Auditoría de accesibilidad', running: false, compacting: true, context: { tokens: 171_000, window: 200_000 }, queue: undefined };

/** Sin conexión con el proveedor. */
export const offline: Session = { ...finished, id: 'offline', title: 'Paridad de permisos en móvil', offline: true, unseen: false };

/** Una terminal: el mismo nodo, con la vista de terminal. */
export const terminal: Session = {
  id: 'terminal',
  title: 'Servidor de desarrollo',
  provider: 'terminal',
  view: 'terminal',
  project: { name: 'phantom_workspace_refactor', branch: 'main' },
  messages: [],
  updated: '1 min',
  duration: '2 h 5 min',
  terminal: {
    process: 'running',
    screen: 'working',
    cwd: '~/Documents/phantom_workspace_refactor',
    size: '96 × 28',
    tail: [
      '$ npm run storybook',
      '> phantom-design-system@0.0.0 storybook',
      '> npm run tokens:build && storybook dev -p 6006 -h 0.0.0.0 --no-open',
      '',
      'storybook v11.0.1',
      'info => Starting manager..',
      'info => Starting preview..',
      '  Storybook 11.0.1 for react-vite started',
      '  412 ms for manager and 1.84 s for preview',
      '   Local:            http://localhost:6006/',
      '   On your network:  http://172.18.0.2:6006/',
      '19:04:12 [vite] hmr update /src/patterns/session/SessionNode.tsx',
    ],
  },
};

/** Claude en una terminal que pregunta en pantalla: se lee del PTY, no hay parte de permiso. */
export const terminalAsking: Session = {
  ...terminal,
  id: 'terminal-asking',
  title: 'Claude en terminal',
  provider: 'claude',
  terminal: {
    process: 'running',
    screen: 'awaiting_approval',
    cwd: '~/Documents/phantom_workspace_refactor',
    size: '96 × 28',
    tail: ['● Bash(docker compose up storybook)', '', ' Do you want to proceed?', ' ❯ 1. Yes', "   2. Yes, and don't ask again for docker compose commands", '   3. No, and tell Claude what to do differently (esc)'],
  },
};

/** Recién creada: aún sin conversación. */
export const fresh: Session = { id: 'fresh', title: 'Nueva sesión', provider: 'claude', view: 'chat', project, model: { requested: 'opus', effort: 'medium' }, permissionMode: 'auto', messages: [], updated: 'ahora', duration: '0 min' };

/** Todas, en el orden «lo que te necesita primero». */
/** La compactación falló después del último turno: el hilo lo dice al final y sigue entero. */
export const compactionFailed: Session = { ...idle, id: 'compaction-failed', title: 'Auditoría de accesibilidad', context: { tokens: 171_000, window: 200_000 }, compactionFailed: { reason: 'El proveedor cerró la sesión antes de entregar el resumen', at: '19:12' } };

export const allSessions: Session[] = [permission, question, blocked, review, conflict, stalled, loop, working, delegated, verifying, coordinating, compacting, awaitingTask, awaitingProcess, idle, waiting, failed, queued, integrated, pendingClose, finished, terminal, terminalAsking, offline, fresh];

/* ---------- Contexto: lo colgado ---------- */

/**
 * Lo colgado de «Nodo de sesión con tres bandas», con los objetos de `canvas/objectFixtures`: la nota de la
 * vista por sesión (leída y editada después), la captura del permiso (recibida), la nota para Titi (recién
 * nombrada con `@`, sale al terminar el turno) y una captura que no llegó porque el hook no la confirmó.
 */
export const attachments: Session['attachments'] = [
  { id: 'note-vista', kind: 'note', title: 'Antes de integrar la vista por sesión', via: 'drop', version: 3, received: { version: 2, turn: 1, age: '14 min' } },
  {
    id: 'image-permission',
    kind: 'image',
    title: 'Captura de pantalla 2026-12-04 08-50-2.png',
    via: 'paste',
    version: 1,
    received: { version: 1, turn: 2, age: '10 min' },
    file: 'image-permission.png',
    size: { width: 1280, height: 800 },
  },
  { id: 'note-titi', kind: 'note', title: 'Para Titi', via: 'mention', version: 1 },
  {
    id: 'image-topbar',
    kind: 'image',
    title: 'Captura de pantalla 2026-12-04 08-50.png',
    via: 'drop',
    version: 1,
    failed: { version: 1, reason: 'El hook UserPromptSubmit no la confirmó en 30 s: el texto quedó sin enviar en el campo' },
    file: 'image-topbar.png',
    size: { width: 560, height: 100 },
  },
];

/** Trabajando, con notas e imágenes colgadas en todas sus fases. */
export const withContext: Session = { ...working, id: 'with-context', attachments };

/** Todo entregado y al día: sin nada que mirar, la sección queda plegada. */
export const contextReceived: Session = {
  ...finished,
  id: 'context-received',
  attachments: [{ id: 'note-vista', kind: 'note', title: 'Antes de integrar la vista por sesión', via: 'drop', version: 2, received: { version: 2, turn: 1, age: '20 min' } }],
};

/** Una sesión sin nada colgado: la sección enseña cómo se cuelga. */
export const contextEmpty: Session = { ...idle, id: 'context-empty', attachments: [] };

/** Escrita y esperando al hook. */
export const contextSending: Session = {
  ...idle,
  id: 'context-sending',
  attachments: [{ id: 'note-titi', kind: 'note', title: 'Para Titi', via: 'drop', version: 1, sending: { version: 1 } }],
};
