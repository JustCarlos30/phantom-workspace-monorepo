/**
 * Datos de la hoja Contexto sacados de Phantom el 2026-12-04, solo lectura: `phantom memory-list` y
 * `memory-history` de los proyectos de `agent projects`, `phantom skill-list --global` y por proyecto, los
 * `skill.json` de la app, el toolkit del harness, `~/.claude/skills` y los `.md` de este repositorio.
 * Se conservan títulos, claves, tipos, fechas, revisiones, rutas de evidencia relativas y números. Los cuerpos no
 * se traen. Las propuestas son lo único inventado: Phantom no guarda ninguna (ver `MemoryProposal`).
 */
import type { ContextData, ContextProject, MemoryRecord, SkillEntry } from '../model';

const ORIGIN = { kind: 'local_operator', declared: true };

/** Lo común de una entrada vigente sin evidencia, que es lo más frecuente (10 de 14). */
const entry = (fields: Pick<MemoryRecord, 'id' | 'key' | 'kind' | 'title' | 'createdAt'> & Partial<MemoryRecord>): MemoryRecord => ({
  scope: '.',
  space: 'project',
  revision: 1,
  state: 'active',
  validity: { status: 'current', changedEvidence: [] },
  evidence: [],
  origin: ORIGIN,
  updatedAt: fields.createdAt,
  expiresAt: null,
  ...fields,
});

/* ---------- Memoria por proyecto ---------- */

const phantomWorkspace: ContextProject = {
  id: 'phantom-workspace',
  name: 'phantom-workspace',
  tone: 'purple',
  memories: [
    entry({ id: 'mem_5e35bac5', key: 'workspace-plugins-phantom-v1', kind: 'decision', title: 'Plugins propios: primer plugin Phantom con Cards y Skills visuales', createdAt: '2026-11-11T15:08:37.003Z' }),
    entry({ id: 'mem_f088d3c5', key: 'terminal-bind-after-task-create', kind: 'rule', title: 'Vincular la terminal justo después de crear una task o card', createdAt: '2026-11-12T14:45:00.000Z' }),
    entry({ id: 'mem_88c5fa02', key: 'phantom-mobile-react-native-security', kind: 'decision', title: 'App móvil: React Native + TypeScript, seguridad Android en Kotlin', createdAt: '2026-11-13T21:52:00.000Z' }),
    entry({
      id: 'mem_ed5df695',
      key: 'storybook-inventory-nested-worktrees',
      kind: 'fact',
      title: 'El inventario de Storybook excluye repositorios y worktrees anidados',
      space: 'workspace',
      createdAt: '2026-11-18T18:10:00.000Z',
      validity: {
        status: 'stale',
        changedEvidence: [
          { path: 'scripts/storybook-inventory.mjs', reason: 'hash_changed' },
          { path: 'test/storybook-inventory.test.mjs', reason: 'hash_changed' },
        ],
      },
      evidence: [
        { path: 'scripts/storybook-inventory.mjs', observedAt: '2026-11-18T18:10:00.000Z' },
        { path: 'test/storybook-inventory.test.mjs', observedAt: '2026-11-18T18:10:00.000Z' },
      ],
    }),
    entry({ id: 'mem_cf95d08c', key: 'claude-code-only-execution', kind: 'decision', title: 'Claude Code para todo el flujo nuevo de Workspace y harness', createdAt: '2026-11-19T16:12:00.000Z' }),
    entry({ id: 'mem_64876d24', key: 'mobile-parity-integration-secure-pairing', kind: 'decision', title: 'Phantom Mobile: paridad visual y funcional, integración plugin y vinculación fiable', createdAt: '2026-11-21T00:30:00.000Z' }),
    entry({
      id: 'mem_e6303ca4',
      key: 'design-system-v3-fase-1',
      kind: 'decision',
      title: 'Sistema de diseño v3: leer docs/design-system-v3.md antes de tocar UI',
      scope: 'design-system',
      revision: 2,
      createdAt: '2026-11-30T15:27:00.424Z',
      updatedAt: '2026-11-30T15:53:12.669Z',
      /* Real: Phantom la da por `current` aunque el documento que la sostiene ya no existe. */
      validity: { status: 'current', changedEvidence: [{ path: 'docs/design-system-v3.md', reason: 'ENOENT: no such file or directory' }] },
      evidence: [{ path: 'docs/design-system-v3.md', observedAt: '2026-11-30T15:53:12.669Z' }],
      bodyTasks: ['task_760d5633'],
      history: [
        { revision: 1, reason: 'created', at: '2026-11-30T15:27:00.424Z', title: 'Sistema de diseño v3: primera fase cerrada como portal en Storybook; producción sin cambios' },
        {
          revision: 2,
          reason:
            'La entrada era demasiado larga y, con alcance de todo el proyecto, las normas pertinentes no cabían en el presupuesto de memoria al admitir encargos (bloqueo memory_budget en task_760d5633). Se deja el resumen y el puntero al documento; Carlos pidió corregirlo el 2026-11-30.',
          at: '2026-11-30T15:53:12.669Z',
          title: 'Sistema de diseño v3: leer docs/design-system-v3.md antes de tocar UI',
        },
      ],
    }),
  ],
  proposals: [
    {
      id: 'prop-aviso-enter',
      op: 'add',
      kind: 'fact',
      key: 'host-aviso-y-enter-en-un-write',
      title: 'El aviso y el Enter van en un solo write: Claude Code lo toma como texto pegado',
      scope: 'host/server.mjs',
      reason: 'Dos avisos de bloqueo se quedaron sin enviar en el campo y el host los contó como entregados.',
      evidence: ['host/server.mjs'],
      recall: 'Al tocar la entrega de avisos a terminales: «aviso no enviado Enter write».',
      from: { kind: 'session', id: 'b5326801', title: 'Terminal' },
      proposedAt: '2026-12-04T22:10:00.000Z',
    },
    {
      id: 'prop-inventario-stale',
      op: 'edit',
      kind: 'fact',
      key: 'storybook-inventory-nested-worktrees',
      title: 'El inventario de Storybook excluye repositorios y worktrees anidados',
      scope: 'scripts/storybook-inventory.mjs',
      reason: 'Cambió el hash de sus dos fuentes. Releerlas y renovar la evidencia si la regla sigue igual.',
      evidence: ['scripts/storybook-inventory.mjs', 'test/storybook-inventory.test.mjs'],
      target: { id: 'mem_ed5df695', revision: 1 },
      from: { kind: 'chat', title: 'Phantom, al abrir Contexto' },
      proposedAt: '2026-12-04T22:30:00.000Z',
    },
  ],
  documents: [],
  /* Salida de `phantom docs-check` (MCP `docs`): documentos con `sources:` y si su código cambió después. */
  drift: [
    {
      path: 'docs/arquitectura/sesiones-host.md',
      status: 'stale',
      sources: ['apps/desktop/src/main/workspace.ts', 'apps/desktop/src/main/host-rpc.ts'],
      commits: [{ hash: '7cb811c', date: '2026-12-07', subject: 'App: el selector de modelo ofrece el catálogo real del host' }],
      commitCount: 1,
      uncommitted: ['apps/desktop/src/main/workspace.ts'],
    },
    { path: 'docs/arquitectura/voz.md', status: 'current', sources: ['apps/desktop/src/main/voice.ts'] },
  ],
};

const harness: ContextProject = {
  id: 'harness_engineer',
  name: 'harness_engineer',
  tone: 'cyan',
  memories: [
    entry({ id: 'mem_695a5f64', key: 'benchmark-harness-vs-opencode-virgin', kind: 'rule', title: 'Validar cambios del harness frente a OpenCode limpio', createdAt: '2026-11-14T00:21:00.000Z' }),
    entry({ id: 'mem_53a90026', key: 'odd-objective-continuity-governance', kind: 'decision', title: 'ODD: continuidad del objetivo con gobernanza y documentación durante el flujo', createdAt: '2026-11-27T07:44:00.000Z' }),
  ],
  proposals: [
    {
      id: 'prop-check-base',
      op: 'add',
      kind: 'fact',
      key: 'cards-bloqueadas-sin-retomar-2026-12-04',
      title: 'Dos cards bloqueadas que nadie retomó: el check ya fallaba en la base',
      scope: '.',
      reason: 'El harness midió la base, vio que npm test no terminaba en 300 s y aun así corrió los nueve hijos. Deja una regla: un check que falla en la base no se admite.',
      evidence: ['docs/adr/0009-la-app-nace-aqui.md'],
      recall: 'Al admitir un contrato con checks: «check falla en la base».',
      from: { kind: 'task', id: 'task_acc4ee51', title: 'Cadena de sesiones y avisos' },
      proposedAt: '2026-12-04T16:17:00.000Z',
    },
    {
      id: 'prop-fuente-perdida',
      op: 'add',
      kind: 'fact',
      key: 'memory-list-current-sin-fuente',
      title: 'memory-list da por vigente una memoria cuya fuente ya no existe',
      scope: '.',
      reason: 'design-system-v3-fase-1 sale con status current y ENOENT en changedEvidence. Debería salir stale o missing.',
      evidence: [],
      recall: 'Al tocar la validez de la memoria: «ENOENT current changedEvidence».',
      from: { kind: 'session', id: 'fe49ab3b', title: 'Contexto: memoria y skills por proyecto' },
      proposedAt: '2026-12-04T23:00:00.000Z',
    },
  ],
  documents: [],
};

const mobile: ContextProject = {
  id: 'phantom-mobile',
  name: 'phantom-mobile',
  tone: 'green',
  memories: [
    entry({ id: 'mem_88c60316', key: 'android-app-resume-contract-20261113', kind: 'decision', title: 'Phantom Android: SDK37.0 y compatibilidad completa cliente gateway escritorio', createdAt: '2026-11-13T23:58:00.000Z', bodyTasks: ['task_2f450eec'] }),
    entry({
      id: 'mem_830c966c',
      key: 'android-recovered-continue-20261114',
      kind: 'decision',
      title: 'Continuar reparación sobre fuentes ya recuperadas y APK generado',
      space: 'workspace',
      revision: 2,
      createdAt: '2026-11-14T01:05:26.056Z',
      updatedAt: '2026-11-14T01:13:07.992Z',
      bodyTasks: ['task_f9b2905b'],
      history: [
        { revision: 1, reason: 'created', at: '2026-11-14T01:05:26.056Z', title: 'Continuar reparación sobre fuentes ya recuperadas y APK generado' },
        { revision: 2, reason: 'Aclarar exclusión de cache CMake antes de continuar reparación; fuentes y checks permanecen visibles', at: '2026-11-14T01:13:07.992Z', title: 'Continuar reparación sobre fuentes ya recuperadas y APK generado' },
      ],
    }),
  ],
  proposals: [],
  documents: [],
};

const career: ContextProject = {
  id: 'career-plan',
  name: 'career-plan',
  tone: 'yellow',
  memories: [
    entry({
      id: 'mem_33e905b9',
      key: 'career-plan.revision-documental-2026-11-20',
      kind: 'fact',
      title: 'Revisión pendiente de base de conocimiento y plan personal',
      space: 'workspace',
      revision: 2,
      state: 'retired',
      validity: { status: 'retired' },
      createdAt: '2026-11-20T23:00:01.318Z',
      updatedAt: '2026-11-20T23:01:00.792Z',
      evidence: ['08-bitacora.md', 'README.md', '05-finanzas.md', '06-investigacion.md', '01-punto-de-partida.md'].map((path) => ({ path, observedAt: '2026-11-20T23:00:01.315Z' })),
      bodyTasks: ['task_1a4594eb'],
      history: [
        { revision: 1, reason: 'created', at: '2026-11-20T23:00:01.318Z', title: 'Revisión pendiente de base de conocimiento y plan personal' },
        { revision: 2, reason: 'Revisión resuelta en los mismos documentos; tarea completed observada. Retirar pendiente obsoleto; la base durable permanece en README y documentos 01-09.', at: '2026-11-20T23:01:00.792Z', title: 'Revisión pendiente de base de conocimiento y plan personal' },
      ],
    }),
    entry({
      id: 'mem_f054f089',
      key: 'mapa30-preview-review',
      kind: 'fact',
      title: 'QA local requiere MIME mjs y metadata por servicio',
      scope: 'compose.yaml',
      space: 'workspace',
      createdAt: '2026-11-21T00:42:27.122Z',
      validity: {
        status: 'stale',
        changedEvidence: [
          { path: 'compose.yaml', reason: 'hash_changed' },
          { path: 'dist/index.html', reason: 'hash_changed' },
        ],
      },
      evidence: [
        { path: 'compose.yaml', observedAt: '2026-11-21T00:42:27.122Z' },
        { path: 'dist/index.html', observedAt: '2026-11-21T00:42:27.123Z' },
      ],
      bodyTasks: ['task_44642d88'],
    }),
  ],
  proposals: [],
  documents: [],
};

const videos: ContextProject = {
  id: 'taller-videos',
  name: 'taller-videos',
  tone: 'pink',
  memories: [entry({ id: 'mem_0a50deb3', key: 'video.claude-wrapped.skill', kind: 'decision', title: 'Claude Wrapped: rehacer con otros datos vía skill taller.claude-wrapped', createdAt: '2026-12-03T22:20:00.000Z' })],
  proposals: [],
  documents: [],
};

/* ---------- Este repo: 0 memorias y todo escrito en .md ---------- */

export const refactorDocuments: ContextProject['documents'] = [
  {
    path: 'DESIGN.md',
    title: 'Sistema de diseño y «Tres decisiones»',
    lines: 251,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'memory', kind: 'decision', what: 'Las tres decisiones del 2026-12-04 (cola, grupos, hubs), una entrada cada una con su porqué.' },
  },
  {
    path: 'docs/INVENTARIO.md',
    title: 'Lo que falta frente a la app y el harness',
    lines: 428,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'skill', skill: 'phantom-organizar', what: 'La tabla de §12 (qué se aprendió y dónde se enseña) y los deberes del orquestador. El resto es un documento de trabajo.' },
  },
  {
    path: 'docs/STANDARDS.md',
    title: 'Lineamientos del sistema de diseño',
    lines: 100,
    updated: '2026-12-03',
    readBy: [],
    proposal: { to: 'skill', skill: 'sistema-de-diseno', what: 'Las normas DEBE / NO DEBE: tokens, CSS Modules, React Aria y orden de stories. Es la skill que INVENTARIO §12 deja para cuando empiece la migración.' },
  },
  {
    path: 'docs/adr/0009-la-app-nace-aqui.md',
    title: 'ADR 0009: La app nace aquí',
    lines: 32,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'memory', kind: 'fact', what: 'El incidente de las dos cards bloqueadas y sus tres reglas; la decisión, como decisión aparte.' },
  },
  {
    path: 'docs/adr/0008-titi-organiza.md',
    title: 'ADR 0008: Titi organiza',
    lines: 92,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'skill', skill: 'phantom-organizar', what: 'Los verbos con su nivel (Ver, Sugerir, Con tu sí, Sola) y qué sube a «Te esperan».' },
  },
  {
    path: 'docs/adr/0007-registro-de-comandos.md',
    title: 'ADR 0007: Registro de comandos',
    lines: 28,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'memory', kind: 'rule', what: 'Los atajos se declaran en el registro y nadie más escucha teclas.' },
  },
  {
    path: 'PRODUCT.md',
    title: 'Producto, usuarios y marca',
    lines: 36,
    updated: '2026-12-03',
    readBy: [],
    proposal: { to: 'stay', what: 'Es para personas; sus compromisos ya están en DESIGN.md.' },
  },
  {
    path: 'README.md',
    title: 'Cómo arrancar el repositorio',
    lines: 23,
    updated: '2026-12-04',
    readBy: [],
    proposal: { to: 'memory', kind: 'rule', what: 'Cómo ver el trabajo: env up vista, verify dentro del contenedor y env down al terminar.' },
  },
];

const refactor: ContextProject = {
  id: 'phantom_workspace_refactor',
  name: 'phantom_workspace_refactor',
  tone: 'blue',
  memories: [],
  proposals: [],
  documents: refactorDocuments,
};

/* ---------- Skills ---------- */

const published = (id: string, version: string, actions: string[], description: string): SkillEntry => ({ id, origin: 'catalog', version, actions, state: 'published', description });
const app = (id: string, version: string, actions: string[], description: string): SkillEntry => ({ id, origin: 'app', version, actions, state: 'local', description });
const ofProject = (project: string, id: string, actions: string[], description: string): SkillEntry => ({ id, origin: 'project', project, version: '1.0.0', actions, state: 'published', description });

export const skills: SkillEntry[] = [
  { id: 'phantom', origin: 'toolkit', actions: [], state: 'local', lines: 81, description: 'Tareas, cards, decisiones y procedimientos de Phantom. Llega por el MCP.' },
  { id: 'phantom-card', origin: 'toolkit', version: '1.4.0', actions: ['card.prepare'], state: 'local', description: 'Preparar y revisar un cambio con alcance, aprobación y evidencia.' },
  { id: 'phantom-memory', origin: 'toolkit', version: '1.2.0', actions: ['memory.recall', 'memory.consolidate'], state: 'local', description: 'Consultar y consolidar memoria sin convertir hipótesis en normas.' },

  published('phantom-canvas', '1.0.0', ['canvas.comments', 'canvas.organize', 'canvas.references'], 'Ordena el lienzo, sus zonas, referencias y comentarios.'),
  published('phantom-card', '1.2.0', ['card.prepare'], 'Preparar y revisar un cambio con alcance, aprobación y evidencia.'),
  published('phantom-entorno', '1.0.0', ['env.job', 'env.service', 'env.up'], 'Feedback ejecutable con servicios de compose.yaml.'),
  published('phantom-integrar', '1.0.0', ['branch.integrate', 'branch.merge', 'branch.publish'], 'Integra ramas, publica y limpia sin perder trabajo.'),
  published('phantom-memory', '1.2.0', ['memory.consolidate', 'memory.recall'], 'Consultar y consolidar memoria sin convertir hipótesis en normas.'),
  published('phantom-research', '1.0.0', ['research.collect', 'research.expand', 'research.triage'], 'Investiga y lo lleva a un espacio del lienzo para triage.'),

  app('phantom-canvas', '1.0.0', ['canvas.organize', 'canvas.references', 'canvas.comments'], 'Ordena el lienzo, sus zonas, referencias y comentarios.'),
  app('phantom-continuar', '1.0.0', ['chat.terminal.prepare'], 'Resumen editable para seguir una conversación en otra terminal.'),
  app('phantom-entorno', '1.1.0', ['env.service', 'env.job', 'env.up'], 'Feedback ejecutable con servicios de compose.yaml.'),
  app('phantom-integrar', '1.0.0', ['branch.integrate', 'branch.merge', 'branch.publish'], 'Integra ramas, publica y limpia sin perder trabajo.'),
  app('phantom-organizar', '1.0.0', ['titi.organize', 'titi.notices', 'titi.duties'], 'Guía a Titi: ordenar sesiones, filtrar avisos y revisar deberes.'),
  app('phantom-release', '1.0.0', ['release.build', 'release.package'], 'Construye y empaqueta una release local.'),
  app('phantom-research', '1.0.0', ['research.collect', 'research.triage', 'research.expand'], 'Investiga y lo lleva a un espacio del lienzo para triage.'),
  app('phantom-verificar', '1.0.0', ['verify.prepublish', 'verify.run'], 'Prepara y registra la verificación previa a publicar.'),

  ofProject('phantom-workspace', 'impeccable/voice-capture-references', ['voice.integrate'], 'Referencias de Impeccable para el dictado por voz.'),
  ofProject('phantom-workspace', 'local/impeccable-sidebar', ['ui.sidebar'], 'Guías de pulido para la barra lateral oscura.'),
  ofProject('phantom-workspace', 'phantom-release', ['release.build', 'release.package'], 'Construye y empaqueta una release local.'),
  ofProject('phantom-workspace', 'phantom-verificar', ['verify.prepublish', 'verify.run'], 'Prepara y registra la verificación previa a publicar.'),
  ofProject('phantom-workspace', 'workspace/main-ui-craft-floor', ['workspace.main-ui'], 'Suelo de calidad para la interfaz principal.'),
  ofProject('taller-videos', 'taller.claude-wrapped', ['video.wrapped', 'video.wrapped.data'], 'Vídeo vertical estilo Wrapped con datos reales de uso.'),

  { id: 'impeccable', origin: 'claude', actions: [], state: 'local', description: 'Diseño, crítica y pulido de interfaces.' },
  { id: 'phantom', origin: 'claude', actions: [], state: 'local', lines: 54, description: 'La skill phantom instalada para Claude Code.' },
  { id: 'reverse-engineer-anything', origin: 'claude', actions: [], state: 'local', description: 'Ingeniería inversa de binarios, apps y firmware.' },
  { id: 'superset', origin: 'claude', version: '0.3.4', actions: [], state: 'local', bundle: { name: 'plugin', count: 15 }, description: 'Plugin de Paradev: orquestar, páginas, paneles, navegador.' },
  { id: 'anthropic-skills', origin: 'claude', actions: [], state: 'local', bundle: { name: 'sincronizadas', count: 15 }, description: 'Documentos, PDF, hojas, presentaciones y navegador.' },
];

/* ---------- Conjunto ---------- */

export const context: ContextData = {
  projects: [refactor, phantomWorkspace, harness, mobile, career, videos],
  skills,
};

/** Este repo tal cual: 0 memorias y 0 propuestas, solo documentos. */
export const emptyRepo: ContextData = { projects: [refactor], skills };

/** Con las propuestas del incidente ya colgadas de este repo: lo primero que se guardaría. */
export const withProposals: ContextData = {
  ...context,
  projects: context.projects.map((project) =>
    project.id === refactor.id
      ? {
          ...project,
          proposals: [
            {
              id: 'prop-vista',
              op: 'add',
              kind: 'rule',
              key: 'ver-el-trabajo-con-vista',
              title: 'Ver el trabajo: env up vista, verify dentro del contenedor y env down al terminar',
              scope: '.',
              reason: 'Cada encargo lo repite en su brief; ninguna sesión lo encuentra por sí sola.',
              evidence: ['README.md', 'docs/STANDARDS.md'],
              recall: 'Al empezar un encargo de interfaz: «cómo veo mi Storybook».',
              from: { kind: 'session', id: 'b5326801', title: 'Terminal' },
              proposedAt: '2026-12-04T22:18:54.325Z',
            },
          ],
        }
      : project,
  ),
};
