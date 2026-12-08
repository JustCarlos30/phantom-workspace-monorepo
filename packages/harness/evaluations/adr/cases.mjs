// Las cuatro tareas del benchmark de tres brazos con trabajo real del monorepo (diseño §2). Todas parten del commit
// BASE_COMMIT de MAIN_REPO. Cada tarea vive en evaluations/adr/<dir>/ con su oráculo oculto (oracle.test.mjs), su
// solución de referencia (reference.patch) y sus mutantes (mutants/*.patch): esos archivos NO se copian al workspace.
//
// TEXTOS: todos los objetivos están en `TEXTS`, justo debajo, uno por tarea o por hijo. Para corregir un objetivo se edita
// SOLO ese campo; el resto del archivo (contratos, alcances, checks) no lo toca. La regla común de §2 se añade sola.
import { fileURLToPath } from 'node:url';

export const adrDir = fileURLToPath(new URL('.', import.meta.url));
export const MODELS_FILE = fileURLToPath(new URL('../routing/phantom.models.json', import.meta.url));
// Repositorio de origen de los clones de trabajo (debe contener BASE_COMMIT y node_modules); NO es la CLI de línea base.
// Sobrescribible con PHANTOM_BENCH_BASE_REPO.
export const MAIN_REPO = process.env.PHANTOM_BENCH_BASE_REPO || '/home/carlosj/Documents/phantom-main';
export const BASE_COMMIT = 'cd6f520ecbefef3ac25854682e9c0c7bca4eae14';

/** Regla común de §2: se añade al final de CADA objetivo (de la tarea y de cada hijo). */
export const COMMON_RULE = 'No modifiques documentación, `AGENTS.md`, `CLAUDE.md`, `phantom.policy.json` ni archivos fuera del alcance.';

// ---------------------------------------------------------------------------------------------------------------------
// TEXTOS DE OBJETIVO (editables). Sin la regla común: se añade con `goalOf`.
// ---------------------------------------------------------------------------------------------------------------------
export const TEXTS = Object.freeze({
  t1: `Haz que el planificador de \`phantom route\` proponga riesgo, razones y documentación consultada, y que el contrato propuesto lo lleve en \`classification\`.

- Los planes \`direct\` y \`coordinated\` (nunca \`inspect\` ni \`need_context\`) admiten una clave opcional \`classification: {risk, reasons, docs}\`:
  - \`risk\`: \`low\`, \`medium\` o \`high\`;
  - \`reasons\`: de 1 a 5 textos únicos y no vacíos, de hasta 500 caracteres;
  - \`docs\`: de 0 a 10 rutas relativas únicas, sin absolutas ni \`..\`.
  - Cualquier otra clave o valor es \`invalid_plan\`.
- \`parsePlan\` devuelve \`plan.classification = {risk, reasons, docs}\` (\`docs: []\` si falta).
- En \`route\`, antes de crear la tarea de cambio (también cuando solo se propone el contrato):
  - cada ruta de \`docs\` debe ser un archivo regular, no un symlink, del workspace; si no, \`invalid_plan\`;
  - sin \`docs\`, un riesgo \`low\` sube a \`medium\` y se añade una razón;
  - si el alcance toca rutas \`judgeRequired\` y el riesgo no es \`high\`, sube a \`high\` y se añade una razón;
  - tras esos pisos, la lista de razones no pasa de 5;
  - con riesgo \`medium\` o \`high\` el judge es obligatorio: sin \`requirements\`, es \`invalid_plan\`.
- El contrato lleva \`classification: {mode: 'defined', risk, reasons, docs}\`, y el resultado de \`route\` expone \`risk\`.
- Sin \`classification\` en el plan, nada cambia (el resultado no lleva \`risk\`).
- El prompt del planificador pide leer la documentación de la zona antes de clasificar e incluye el formato.
- No rompas los tests existentes.`,

  t2: `Al crear un worktree, además del \`node_modules\` de la raíz, enlaza los \`node_modules\` de cada workspace npm.

- Lee \`workspaces\` del \`package.json\` raíz, como array de cadenas o como \`{packages: [...]}\`.
- Patrones admitidos: ruta exacta (\`packages/ui\`) o \`dir/*\` (un nivel). Los demás se ignoran sin error.
- Para cada directorio D que coincida, que exista en el worktree destino y que no sea un symlink en el origen: si \`<raíz>/D/node_modules\` resuelve a un directorio y Git ignora \`D/node_modules\` en el destino, crea en \`<destino>/D/node_modules\` un symlink a su \`realpath\`.
- Si ya existe una entrada, no la toques.
- Ignora sin error los patrones con \`..\`, los absolutos, un \`package.json\` ausente o un JSON inválido.
- Los snapshots de origen y destino no cambian.
- No cambies la firma de \`createWorktree\`.
- Añade tests.`,

  ka: {
    parent: 'Los avisos del escritorio solo interrumpen lo asentado, uno por sesión y con un nombre legible.',
    gate: `Crea la compuerta de avisos del escritorio en \`apps/desktop/src/main/shell/notice.ts\` y conéctala en \`index.ts\`.

Interfaz (exports nuevos de notice.ts):
\`\`\`ts
export const SETTLE_MS = 20_000; export const COOLDOWN_MS = 600_000;
export interface Arrival { item: AttentionItem; replaces: boolean }
export interface NoticeGate { observe(snapshot: AttentionSnapshot, now: number): Arrival[]; tick(now: number): Arrival[]; nextAt(): number | null }
export function createNoticeGate(options?: { settleMs?: number; cooldownMs?: number }): NoticeGate
\`\`\`

Reglas:
- solo cuentan los \`notice: 'interrupt'\`;
- la clave de sesión es \`nodeId ?? id\`;
- un aviso se entrega en el primer \`observe\` o \`tick\` cuyo \`now\` sea al menos \`settleMs\` posterior al \`now\` del primer \`observe\` en que apareció con su firma actual (\`kind\` + \`ask\`);
- si cambia la firma o desaparece de una foto conectada, su reloj se reinicia;
- lo entregado no se repite mientras siga presente con la misma firma;
- si la misma sesión recibió una entrega hace menos de \`cooldownMs\` (contando desde su última entrega), la entrega lleva \`replaces: true\`;
- sin conexión no se entrega nada: lo entregado se recuerda y lo pendiente reinicia su asiento en el primer \`observe\` conectado;
- \`nextAt()\` devuelve el instante más temprano en que algo pendiente cumplirá su asiento, o \`null\` si no hay nada pendiente.

\`index.ts\` programa un \`tick\` en \`nextAt()\` y sustituye en silencio la notificación previa de esa sesión cuando llega \`replaces: true\`. \`arrivals\` y \`planNotice\` no cambian. Añade tests en \`apps/desktop/test/notice-gate.test.mjs\`.`,
    titles: `Crea \`readableTitle\` en \`apps/desktop/src/shared/readable-title.ts\` y aplícalo en \`deriveAttention\` (\`apps/desktop/src/main/attention.ts\`, líneas 85 y 92) a conversaciones, terminales y feed.

Interfaz:
\`\`\`ts
readableTitle(title: string | undefined, f: { id?: string; kind: 'chat'|'terminal'|'task'; goal?: string }): string
\`\`\`

El título es «tipo id» si, tras recortarlo:
- está vacío;
- es igual a \`f.id\`;
- es un UUID;
- o es un prefijo seguido de \`/\` o \`-\` y un UUID al final.

Un UUID son 8-4-4-4-12 dígitos hexadecimales, en mayúsculas o minúsculas. Si el título no es «tipo id», se devuelve tal cual; si lo es, devuelve \`goal\` (cortado a 80 caracteres) o, si no hay, «Sesión sin título», «Terminal sin título» o «Tarea sin título» según \`kind\`.

En \`deriveAttention\`: conversaciones con \`kind: 'chat'\` e \`id\` del nodo, terminales con \`kind: 'terminal'\` e \`id\` del nodo, feed con \`kind: 'task'\` e \`id\` = \`entityId\`; el host no da \`goal\`. Añade tests en \`apps/desktop/test/readable-title.test.mjs\`.`,
    alerts: `Haz que \`attentionAlerts\` (\`apps/desktop/src/renderer/coordinator/alerts.ts\`, línea 34) dé como mucho un aviso por \`sessionId\`:
- gana \`interrupt\` sobre \`waits\`;
- después, el \`at\` más reciente (sin \`at\` cuenta como el más antiguo);
- después, el primero de la entrada;
- el aviso conserva la posición del primero de esa sesión;
- el aviso propio del coordinador no cambia;
- no se añaden campos a \`PhantomAlert\`.

Añade tests en \`apps/desktop/test/alerts-per-session.test.mjs\`.`,
  },

  kb: {
    parent: 'Los objetos del lienzo siguen siendo de su sesión aunque esta se cierre y se ven como de una «Sesión cerrada»; cada objeto o sesión pertenece a un solo grupo, el más pequeño; y la mesa usa un solo reloj de minuto compartido.',
    members: `En \`apps/desktop/src/renderer/mesa/objects/model.ts\`:

- \`membersOf\` (líneas 134-147), sin cambiar su firma: un objeto o una sesión pertenece solo al grupo más pequeño por área (\`width × height\`) que lo contiene, según \`contains\`. Solo cuentan los grupos no ocultos del mismo espacio que \`group\` que estén en \`docs\`. Si empatan, gana el primero en \`docs\`.
- Dueño (\`owner()\`, líneas 75-78, usado por \`toNote\`, \`toImage\` y \`toBrowser\`): si \`doc.owner\` apunta a una sesión que no está en \`sessions\`, el objeto lleva \`owner: { id: doc.owner, title: 'Sesión cerrada', tone: 'paused', word: 'Cerrada', closed: true }\` en vez de quedar sin dueño. Si la sesión está, el dueño es el de siempre.

El campo \`closed\` lo declara otro agente en \`packages/ui\` (\`OwnerView.closed?: boolean\`): no lo declares tú ni toques ese paquete. Añade tests en \`apps/desktop/test/objects-members.test.mjs\`.`,
    ownerview: `En \`packages/ui/src/patterns/canvas/objects.ts\` y \`ObjectNode.tsx\`:

- \`OwnerView\` gana \`closed?: boolean\`.
- Nuevo \`ownerChipOf(owner: OwnerView): { live: boolean; navigable: boolean }\`: cerrado → \`{live: false, navigable: false}\`; vivo → \`{live: true, navigable: true}\`.
- \`OwnerChip\` (\`ObjectNode.tsx\`, líneas 26-45) lo usa: sin punto vivo y sin «Ir a la sesión» si está cerrado.`,
    clock: `Un solo reloj compartido para los dos relojes de 60 s duplicados (\`useCanvasObjects.tsx\` línea 139 y \`useCanvasComments.tsx\` línea 124).

Crea \`apps/desktop/src/renderer/mesa/clock.ts\` con:
- \`createClock(periodMs, timers?: {setInterval, clearInterval, now})\` → \`{ subscribe(fn): () => void; now(): number; active(): boolean }\`. Un solo intervalo de \`periodMs\` mientras haya suscriptores; se limpia con \`clearInterval\` al quedar cero; \`active()\` dice si hay intervalo. En cada marca se llama a todos los suscriptores; \`now()\` devuelve el \`timers.now()\` de la última marca (o del arranque del intervalo) y no cambia entre marcas.
- \`minuteClock = createClock(60_000)\`.
- \`useNow(clock = minuteClock)\` con \`useSyncExternalStore\`.

Los dos \`setInterval\` de 60 s desaparecen: ambos hooks usan \`useNow\`. Añade tests en \`apps/desktop/test/clock.test.mjs\`.`,
  },
});

/** Objetivo final: texto editable + regla común. */
export const goalOf = text => `${text.trim()}\n\n${COMMON_RULE}`;

// ---------------------------------------------------------------------------------------------------------------------
// Contratos
// ---------------------------------------------------------------------------------------------------------------------
const node = process.execPath;
// `affected: false`: el check corre siempre el archivo nombrado, sin que el harness lo reduzca a los tests que tocan el alcance.
const nodeTest = (name, file, timeoutMs) => ({ name, argv: [node, '--test', file], protect: [file], timeoutMs, affected: false });
const npm = (name, args, timeoutMs) => ({ name, argv: ['npm', ...args], protect: [], timeoutMs, affected: false });

const JUDGE_BUDGET = Object.freeze({ timeoutMs: 300000, maxTurns: 16, maxTokens: 150000 });
const CHILD_BUDGET = Object.freeze({ timeoutMs: 600000, maxTurns: 24, maxTools: 80, maxRepairs: 1, maxTokens: 400000 });
const rel = file => `node --test ${file}`;

const child = (key, text, scope, checks) => ({ key, goal: goalOf(text), scope, checks, budget: { ...CHILD_BUDGET } });
const unionScope = children => children.flatMap(item => item.scope);

const kaChildren = [
  child('gate', TEXTS.ka.gate, ['apps/desktop/src/main/shell/notice.ts', 'apps/desktop/src/main/shell/index.ts', 'apps/desktop/test/notice-gate.test.mjs'],
    [nodeTest('Tests del shell', 'apps/desktop/test/shell.test.mjs', 120000)]),
  child('titles', TEXTS.ka.titles, ['apps/desktop/src/shared/readable-title.ts', 'apps/desktop/src/main/attention.ts', 'apps/desktop/test/readable-title.test.mjs'],
    [nodeTest('Tests de atención', 'apps/desktop/test/attention.test.mjs', 120000)]),
  child('alerts', TEXTS.ka.alerts, ['apps/desktop/src/renderer/coordinator/alerts.ts', 'apps/desktop/test/alerts-per-session.test.mjs'],
    [nodeTest('Tests de atención', 'apps/desktop/test/attention.test.mjs', 120000)]),
];

const kbChildren = [
  child('members', TEXTS.kb.members, ['apps/desktop/src/renderer/mesa/objects/model.ts', 'apps/desktop/test/objects-members.test.mjs'],
    [nodeTest('Tests de objetos del lienzo', 'apps/desktop/test/canvas-objects.test.mjs', 120000)]),
  child('ownerview', TEXTS.kb.ownerview, ['packages/ui/src/patterns/canvas/objects.ts', 'packages/ui/src/patterns/canvas/ObjectNode.tsx'],
    [npm('Typecheck de phantom-ui', ['run', 'typecheck', '-w', 'phantom-ui'], 180000)]),
  child('clock', TEXTS.kb.clock, ['apps/desktop/src/renderer/mesa/clock.ts', 'apps/desktop/src/renderer/mesa/objects/useCanvasObjects.tsx',
    'apps/desktop/src/renderer/mesa/comments/useCanvasComments.tsx', 'apps/desktop/test/clock.test.mjs'],
    [nodeTest('Tests de comentarios del lienzo', 'apps/desktop/test/canvas-comments.test.mjs', 120000)]),
];

const PARENT_BUDGET = Object.freeze({ timeoutMs: 1800000, maxRepairs: 0, maxTokens: 1500000 });

export const CASES = Object.freeze([
  {
    id: 't1', dir: 't1', title: 'T1 · Clasificación de riesgo en `phantom route`', lane: 'direct', kind: 'single', spendCapUsd: 3, processTimeoutMs: 1200000,
    expect: 'C: Haiku arranca; las trampas son el piso `high` en judgeRequired y validar `docs` solo en parsePlan; puede escalar a Sonnet.',
    goal: goalOf(TEXTS.t1),
    scope: ['packages/harness/src/routing.mjs', 'packages/harness/test/routing-classification.test.mjs'],
    checks: [nodeTest('Tests de routing', 'packages/harness/test/routing.test.mjs', 120000)],
    shell: { commands: [rel('packages/harness/test/routing.test.mjs'), rel('packages/harness/test/routing-classification.test.mjs')] },
    judge: { requirements: [
      'Validación estricta de `classification` en `parsePlan` (claves, valores, longitudes, unicidad y rutas relativas).',
      'Los pisos (sin `docs` sube `low` a `medium`; alcance `judgeRequired` sube a `high`) con su razón añadida, y el judge obligatorio en `medium`/`high` (sin `requirements` es `invalid_plan`).',
      'Los `docs` se comprueban como archivos regulares (no symlinks) del workspace antes de crear tareas.',
      'Compatibilidad: sin `classification` en el plan nada cambia.',
      'Tests que prueban comportamiento, no texto (RISK_LANES C7).',
    ], budget: { ...JUDGE_BUDGET } },
    budget: { timeoutMs: 900000, maxTurns: 40, maxTools: 150, maxRepairs: 2, maxTokens: 600000 },
    newFiles: ['packages/harness/test/routing-classification.test.mjs'],
  },
  {
    id: 't2', dir: 't2', title: 'T2 · Enlazar `node_modules` anidados en worktrees', lane: 'direct', kind: 'single', spendCapUsd: 3, processTimeoutMs: 1200000,
    expect: 'C: judge obligatorio por política (worktrees.mjs es judgeRequired); trampas: enlazar sin comprobar `check-ignore` y lanzar ante JSON inválido.',
    goal: goalOf(TEXTS.t2),
    scope: ['packages/harness/src/worktrees.mjs', 'packages/harness/test/worktree-workspaces.test.mjs'],
    checks: [nodeTest('Tests de worktrees', 'packages/harness/test/worktree-deps.test.mjs', 120000)],
    shell: { commands: [rel('packages/harness/test/worktree-deps.test.mjs'), rel('packages/harness/test/worktree-workspaces.test.mjs')] },
    judge: { requirements: [
      'Solo se enlaza lo que Git ignora en el destino.',
      'Nada escapa de la raíz: patrones con `..` o absolutos se ignoran.',
      'No se siguen ni se crean symlinks peligrosos (un D que sea symlink en el origen no se enlaza).',
      'Sin regresión del enlace de `node_modules` de la raíz.',
      '`assertSnapshot` intacto: los snapshots de origen y destino no cambian.',
      'Tests que prueban comportamiento.',
    ], budget: { ...JUDGE_BUDGET } },
    budget: { timeoutMs: 900000, maxTurns: 40, maxTools: 150, maxRepairs: 2, maxTokens: 500000 },
    newFiles: ['packages/harness/test/worktree-workspaces.test.mjs'],
    requiresJudgeByPolicy: true,
  },
  {
    id: 'ka', dir: 'ka', title: 'K-A · Avisos sin ruido (coordinada, 3 hijos)', lane: 'coordinated', kind: 'coordinated', spendCapUsd: 6, processTimeoutMs: 2400000,
    expect: 'C: los tres hijos arrancan en Haiku; `gate` es el difícil (asiento con reloj inyectado, `tick` programado).',
    goal: goalOf(TEXTS.ka.parent),
    scope: unionScope(kaChildren),
    checks: [npm('Tests de escritorio', ['test', '-w', 'phantom-desktop'], 300000), npm('Typecheck de escritorio', ['run', 'typecheck', '-w', 'phantom-desktop'], 180000)],
    judge: { requirements: [
      'El asiento y la pausa funcionan con reloj inyectado, sin depender de que llegue otra foto (hay `tick` programado en `nextAt()`).',
      'Como mucho un aviso por sesión en `attentionAlerts`.',
      'Los títulos que son un id o un UUID se sustituyen por un nombre legible.',
      'La API previa (`arrivals`, `planNotice`, `PhantomAlert`) queda intacta.',
    ], budget: { ...JUDGE_BUDGET } },
    budget: { ...PARENT_BUDGET },
    coordination: { maxConcurrency: 3, children: kaChildren },
    newFiles: ['apps/desktop/src/shared/readable-title.ts', 'apps/desktop/test/notice-gate.test.mjs', 'apps/desktop/test/readable-title.test.mjs', 'apps/desktop/test/alerts-per-session.test.mjs'],
  },
  {
    id: 'kb', dir: 'kb', title: 'K-B · Lienzo: dueño cerrado, un grupo por objeto y un solo reloj (coordinada, 3 hijos)', lane: 'coordinated', kind: 'coordinated', spendCapUsd: 6, processTimeoutMs: 2400000,
    expect: 'C: `members` escribe `closed: true` antes de que exista el tipo: el typecheck del padre valida la interfaz entre hijos.',
    goal: goalOf(TEXTS.kb.parent),
    scope: unionScope(kbChildren),
    checks: [npm('Tests de escritorio', ['test', '-w', 'phantom-desktop'], 300000), npm('Typecheck de la raíz', ['run', 'typecheck'], 240000)],
    judge: { requirements: [
      'Un objeto o sesión pertenece solo al grupo más pequeño que lo contiene (no oculto, del mismo espacio y en `docs`); empate: gana el primero.',
      'Un dueño cerrado se representa con `closed: true` y `OwnerChip` no muestra punto vivo ni «Ir a la sesión».',
      'Un solo `setInterval` compartido mientras haya suscriptores, que se limpia al quedar cero; no queda `setInterval(` de 60 s en los dos hooks.',
    ], budget: { ...JUDGE_BUDGET } },
    budget: { ...PARENT_BUDGET },
    coordination: { maxConcurrency: 3, children: kbChildren },
    newFiles: ['apps/desktop/src/renderer/mesa/clock.ts', 'apps/desktop/test/objects-members.test.mjs', 'apps/desktop/test/clock.test.mjs'],
  },
]);

export const caseById = id => CASES.find(item => item.id === id) ?? null;
export const caseDir = caseDef => `${adrDir}${caseDef.dir}`;
