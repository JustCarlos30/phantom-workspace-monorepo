import type { Meta, StoryObj } from '@storybook/react-vite';
import type { CSSProperties, ReactNode } from 'react';
import { fn } from 'storybook/test';
import { Status } from '../../../components/Status/Status';
import { BrowserNode, PreviewRow } from '../../canvas/BrowserNode';
import { Canvas, type CanvasFreeNode } from '../../canvas/Canvas';
import { emptyWorkspace } from '../../canvas/__stories__/fixtures';
import { LEGACY_ZONE_TONE, type CanvasGroup } from '../../canvas/group';
import { GroupNode } from '../../canvas/GroupNode';
import { OBJECT_NODE_SIZE, type BrowserObject } from '../../canvas/objects';
import type { CanvasDetail } from '../../canvas/types';
import { onMesa } from '../../mesa/__stories__/Mesa.decorators';
import type { SidebarProject, SidebarSession } from '../../mesa/model';
import { Phantom, type PhantomAlert } from '../../mesa/Phantom';
import { SessionRail } from '../../mesa/SessionRail';
import { railSession } from '../../session/mesa';
import type { Session } from '../../session/model';
import { SESSION_NODE_SIZE, SessionNode } from '../../session/SessionNode';
import { Figures, LimitCase, Timeline, type Finding } from './LimitCase';
import {
  blockSummary,
  checkVerdicts,
  COOLDOWN_MS,
  DELIVERY_WORD,
  deliveryVerdict,
  entryWord,
  frameClashes,
  groupsOf,
  interruptions,
  interrupts,
  isIdTitle,
  ownership,
  previewHealth,
  readableTitle,
  settle,
  spanMinutes,
  tally,
  transitions,
  waitList,
  type HostEvent,
} from './limits';
import {
  CADENA_RUN,
  CANVAS_SESSIONS,
  DELIVERY,
  FLAPS,
  ID_TITLED,
  ORPHAN_BROWSERS,
  PREVIEWS,
  REPEAT,
  TALLER_ZONES,
  TE_ESPERAN_PEAK,
  UNOWNED,
  WINDOW,
  ZOMBIE_MEMORY_MB,
} from './realData';

/*
 * Examples/Límites: hasta dónde se rompe la mesa con los datos reales del host y del harness. No es
 * rendimiento (eso es Patterns/Canvas › Stress): es lo que las piezas de hoy dicen con ese dato y lo que
 * dirían con la regla. Las piezas son las de verdad; el modelo (`limits.ts`) lee la forma real del dato.
 */

const hhmm = (iso: string) => iso.slice(11, 19);
const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)} %`;

/** El aviso que el host manda hoy por una entrada: el título tal cual llega. */
const alertOf = (event: HostEvent, title = event.title): PhantomAlert => ({
  id: `a-${event.kind}-${event.entityId}-${event.at}`,
  notice: interrupts(event) ? 'interrupt' : 'waits',
  sessionId: event.entityId,
  title,
  status: event.status === 'failed' || event.status === 'blocked' ? 'error' : 'attention',
  word: entryWord(event),
  ask: event.project,
  action: 'Ver',
  icon: event.kind === 'card' ? 'layers' : 'terminal',
  agent: event.kind === 'card' ? 'Tarea' : 'Terminal',
  at: hhmm(event.at),
});

const phantomArgs = { onAlert: fn(), onSnooze: fn(), onDismiss: fn(), onSelect: fn(), onVoice: fn(), turns: [] } as const;

/** El objeto en su caja del plano, a la escala del lienzo. */
function Plane({ size, zoom, children }: { size: { width: number; height: number }; zoom: number; children: ReactNode }) {
  const box: CSSProperties = { width: size.width * zoom, height: size.height * zoom, flex: 'none', overflow: 'hidden' };
  const plane: CSSProperties = { ...size, transform: `scale(${zoom})`, transformOrigin: '0 0' };
  return (
    <div style={box}>
      <div style={plane}>{children}</div>
    </div>
  );
}

const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 'var(--ph-gap-group)' };

/* ---------- 1. «Te esperan» no caduca ---------- */

function TeEsperan() {
  const raw = waitList(TE_ESPERAN_PEAK, { expire: false });
  const ruled = waitList(TE_ESPERAN_PEAK, { expire: true });
  const byWord = tally(raw.waits, entryWord);
  const findings: Finding[] = [
    { what: `${raw.waits.length} entradas a la vez: la lista no cabe en una vista y lo cerrado sigue pidiendo`, where: 'Phantom · alerts', severity: 'blocks', fix: 'la caducidad del host: lo cerrado o integrado sale y va al resumen' },
    { what: `${byWord.find(([word]) => word === 'Sin atender')?.[1] ?? 0} son la alerta «Sin atender» de cards que nadie mira: el host escala al feed global`, where: 'event-delivery (host)', severity: 'misleads', fix: 'Titi como única organizadora: lo sin atender llega a «Te esperan» una vez (ADR 0009)' },
    { what: 'Phantom enseña 6 de los 90 avisos y desplaza el resto dentro de la isla, sin decir cuántos son ni de qué proyecto', where: 'Phantom · «Te esperan»', severity: 'noise', fix: 'la cuenta en la cabecera de «Te esperan» y agrupar por proyecto con «Mostrar N más», como SessionRail' },
  ];
  return (
    <LimitCase
      index={1}
      title="«Te esperan» con 90 entradas, porque nada caduca"
      datum={
        <>
          Al final de la ventana esperaban <strong>{raw.waits.length}</strong> sesiones y cards a la vez; {ruled.digest.length} ya estaban cerradas. El inventario midió 81 y 84 el 2026-12-03: el número solo crece.
        </>
      }
      source={`diario del host, ${WINDOW.events} eventos del ${WINDOW.from.slice(0, 10)} al ${WINDOW.to.slice(0, 10)}, con 20 s de asiento (te-esperan.mjs)`}
      ruleName={`Con caducidad: ${ruled.waits.length} esperan, ${ruled.digest.length} al resumen`}
      today={
        <>
          <Figures label="Qué espera hoy" rows={byWord.map(([word, n]) => [word, n] as const)} />
          <Phantom {...phantomArgs} defaultOpen alerts={raw.waits.map((event) => alertOf(event))} />
        </>
      }
      rule={
        <>
          <Figures
            label="Qué espera con caducidad"
            rows={[
              ['Siguen esperando', ruled.waits.length],
              ['Pasan al resumen', ruled.digest.length],
              ...tally(ruled.waits, (event) => event.project).map(([project, n]) => [project, n] as const),
            ]}
          />
          <Figures label="Lo que pasa al resumen" rows={tally(ruled.digest, entryWord).map(([word, n]) => [`${word} · cerrada`, n] as const)} />
        </>
      }
      findings={findings}
    />
  );
}

/* ---------- 2. La misma sesión interrumpe 3 veces en 10 min ---------- */

function Interrumpe() {
  const blocks = REPEAT.filter(interrupts);
  const today = interruptions(REPEAT);
  const ruled = interruptions(REPEAT, { cooldownMs: COOLDOWN_MS });
  const session = REPEAT[0]!;
  const absorbed = new Set(ruled.flatMap((item) => item.absorbed));
  const findings: Finding[] = [
    { what: `El asiento de 20 s no basta: los ${blocks.length} bloqueos duraron más de 20 s y los ${today.length} interrumpen`, where: 'reglas de avisos (§3)', severity: 'noise', fix: 'una pausa por sesión en quien entrega los avisos: el nuevo sustituye al anterior' },
    { what: 'La línea de Phantom apila los avisos de la misma sesión como si fueran de varias', where: 'Phantom · alerts', severity: 'noise', fix: 'un aviso por `sessionId` en Phantom (hoy se fía de quien le pasa la lista)' },
    { what: 'Con dos o más interrupciones, el botón «+N» de la línea se llama «Ver el otro aviso»: su texto no está en su nombre (axe `label-content-name-mismatch`)', where: 'Phantom · línea', severity: 'noise', fix: 'nombre accesible que empiece por su texto («+1, ver el otro aviso»)' },
    { what: 'El bloqueo llega sin `blocker.autonomy`: no se sabe si lo resuelve ella o tú, y se trata como tuyo', where: 'evento terminal:blocked (host)', severity: 'misleads', fix: 'el hook de la terminal declara quién lo resuelve, como ya hace la card' },
  ];
  return (
    <LimitCase
      index={2}
      title="La misma sesión interrumpe 3 veces en 10 min"
      datum={
        <>
          Una terminal de este repo se bloqueó a las {blocks.slice(0, 3).map((event) => hhmm(event.at)).join(', ')}: tres interrupciones en {Math.round(spanMinutes(blocks.slice(0, 3)))} min, y una cuarta a las {hhmm(blocks[3]!.at)}. Su título es su id.
        </>
      }
      source={`diario del host, ${REPEAT.length} eventos de la terminal ${session.entityId.slice(0, 8)} entre las ${hhmm(REPEAT[0]!.at)} y las ${hhmm(REPEAT[REPEAT.length - 1]!.at)}`}
      ruleName={`Con pausa de ${COOLDOWN_MS / 60_000} min: ${ruled.length} interrupciones`}
      today={
        <>
          <Timeline label="Bloqueos, hoy" items={today.map((item) => ({ at: hhmm(item.at), word: 'Interrumpe', status: 'error' as const }))} />
          <Phantom {...phantomArgs} defaultOpen alerts={today.map((item) => alertOf({ ...session, ...REPEAT.find((event) => event.at === item.at)! }))} />
        </>
      }
      rule={
        <>
          <Timeline
            label="Bloqueos con pausa"
            items={blocks.map((event) => ({ at: hhmm(event.at), word: absorbed.has(event.at) ? 'Actualiza el aviso' : 'Interrumpe', status: absorbed.has(event.at) ? undefined : ('error' as const), muted: absorbed.has(event.at) }))}
          />
        </>
      }
      findings={findings}
    />
  );
}

/* ---------- 3. Títulos que son un id ---------- */

const ID_ENTRIES = TE_ESPERAN_PEAK.filter((event) => isIdTitle(event.title, event.entityId));

const PROJECTS: SidebarProject[] = [
  { id: 'phantom-workspace', name: 'phantom-workspace', branch: 'main', ambient: 'blue' },
  { id: 'phantom_workspace_refactor', name: 'phantom_workspace_refactor', branch: 'main', ambient: 'purple' },
  { id: 'harness_engineer', name: 'harness_engineer', branch: 'main', ambient: 'cyan' },
  { id: 'taller-videos', name: 'taller-videos', branch: 'main', ambient: 'orange' },
  { id: 'phantom-mobile', name: 'phantom-mobile', branch: 'main', ambient: 'green' },
];

const entryRow = (event: HostEvent, title: string): SidebarSession => ({
  id: `${event.kind}-${event.entityId}`,
  projectId: PROJECTS.some((project) => project.id === event.project) ? event.project : PROJECTS[0]!.id,
  title,
  agent: event.kind === 'card' ? 'claude' : 'terminal',
  status: event.status === 'failed' || event.status === 'blocked' ? 'error' : 'attention',
  word: entryWord(event),
  updated: hhmm(event.at),
});

/** Una sesión de la mesa con el título que trae el evento y su rama de terminal. */
const idSession = (event: HostEvent, title: string): Session => ({
  id: `node-${event.entityId}`,
  title,
  provider: 'terminal',
  view: 'chat',
  project: { name: event.project, branch: `phantom/terminal-${event.entityId}`, ownWorktree: true },
  messages: [],
  declared: { status: 'review' },
  updated: hhmm(event.at),
});

function Ids() {
  const sample = ID_ENTRIES.find((event) => event.kind === 'terminal') ?? ID_ENTRIES[0]!;
  const readable = (event: HostEvent) => readableTitle({ title: event.title, id: event.entityId, kind: event.kind, goal: event.goal, branch: `phantom/terminal-${event.entityId}` }).text;
  const sources = ID_ENTRIES.map((event) => readableTitle({ title: event.title, id: event.entityId, kind: event.kind, goal: event.goal, branch: `phantom/terminal-${event.entityId}` }));
  const fromGoal = sources.filter((source) => source.from === 'goal');
  const [dupeTitle, dupes] = tally(fromGoal, (source) => source.text)[0]!;
  const findings: Finding[] = [
    { what: `${ID_TITLED.events} de ${WINDOW.events} eventos (${pct(ID_TITLED.events, WINDOW.events)}) llegan con un id por título: ${ID_TITLED.terminal} de terminales y ${ID_TITLED.card} de cards`, where: 'evento.title (host)', severity: 'misleads', fix: 'el host rellena el título con el objetivo del registro; ya lo tiene' },
    { what: `${fromGoal.length} de las ${ID_ENTRIES.length} entradas con id tenían un objetivo legible en el registro; las otras ${ID_ENTRIES.length - fromGoal.length} (terminales, o «Terminal» a secas) no tienen nada que dé un nombre`, where: 'task-registry / terminals (host)', severity: 'misleads', fix: 'nombrar la terminal al crearla (encargo, rama o carpeta)' },
    { what: `Con el objetivo como título, ${dupes} cards distintas se llaman igual («${dupeTitle}»): son reintentos de la misma tarea`, where: 'task-registry (host)', severity: 'noise', fix: 'agrupar los reintentos bajo la tarea original, o numerar el intento en el título' },
    { what: 'Ninguna pieza se defiende: la fila, el aviso y el nodo pintan el uuid tal cual, y la rama `phantom/terminal-<uuid>` tampoco ayuda', where: 'SessionRail, Phantom, SessionNode', severity: 'noise', fix: '`readableTitle` en el modelo de sesión, una sola vez, antes de llegar a las piezas' },
  ];
  return (
    <LimitCase
      index={3}
      title="Títulos que son un id, en filas, avisos y nodos"
      datum={
        <>
          {ID_ENTRIES.length} de las {TE_ESPERAN_PEAK.length} entradas de «Te esperan» se llaman como su id. En el diario entero, {pct(ID_TITLED.events, WINDOW.events)} de los eventos (el §13 midió 39 %).
        </>
      }
      source="diario del host y registro de tareas (objetivo de cada card)"
      ruleName="Con título legible: objetivo, rama o carpeta, nunca un id"
      today={
        <>
          <SessionRail aria-label="Sesiones, hoy" projects={PROJECTS} sessions={ID_ENTRIES.map((event) => entryRow(event, event.title))} defaultExpanded={['attention']} rowsPerBlock={6} style={{ height: '24rem' }} />
          <Phantom {...phantomArgs} defaultOpen alerts={ID_ENTRIES.filter(interrupts).slice(0, 3).map((event) => alertOf(event))} />
        </>
      }
      rule={
        <>
          <Figures label="Del id al título legible" rows={ID_ENTRIES.slice(0, 8).map((event) => [<code key={event.entityId}>{event.entityId.slice(0, 13)}…</code>, readable(event)] as const)} />
          <Plane size={SESSION_NODE_SIZE} zoom={0.7}>
            <SessionNode session={idSession(sample, readable(sample))} detail="mid" />
          </Plane>
        </>
      }
      findings={findings}
    />
  );
}

/* ---------- 4. Idas y vueltas entre trabajando y revisión ---------- */

function IdasYVueltas() {
  const statuses = FLAPS.filter((event) => event.status === 'working' || event.status === 'review');
  const settled = settle(statuses);
  const kept = new Set(settled.map((event) => event.at));
  const word = (event: HostEvent) => (event.status === 'review' ? 'Para revisar' : 'Trabajando');
  const findings: Finding[] = [
    { what: `${transitions(statuses)} cambios en ${Math.round(spanMinutes(statuses))} min: cada fin de turno es un «Para revisar» y cada mensaje lo borra`, where: 'evento terminal:review (host)', severity: 'noise', fix: 'el tiempo de asiento en quien entrega los avisos (ADR 0008, punto 5)' },
    { what: '`sessionState` no sabe de tiempo: si le llega `review`, pinta amarillo al instante; el asiento no puede vivir en el modelo', where: 'session/model.ts', severity: 'noise', fix: 'el host entrega el estado ya asentado; la mesa no deduce' },
    { what: 'Fin de turno no es «Para revisar»: la sesión no declaró nada y no hay cambios que revisar', where: 'estado review del host', severity: 'misleads', fix: '`declared.status` (agent report) o `run.phase: completed` como únicas fuentes de «Para revisar»' },
  ];
  return (
    <LimitCase
      index={4}
      title="Una sesión que pasa 11 veces entre trabajando y revisión en 4 min"
      datum={
        <>
          Una terminal de este repo cambió <strong>{transitions(statuses)}</strong> veces entre las {hhmm(statuses[0]!.at)} y las {hhmm(statuses[statuses.length - 1]!.at)}. Con 20 s de asiento quedan {transitions(settled)}: los «Para revisar» duraron entre 0 y 16 s.
        </>
      }
      source={`diario del host, terminal ${statuses[0]!.entityId.slice(0, 8)} (su título también es su id)`}
      ruleName={`Con 20 s de asiento: ${settled.length} de ${statuses.length} eventos`}
      today={<Timeline label="Estados, hoy" items={statuses.map((event) => ({ at: hhmm(event.at), word: word(event), status: event.status === 'review' ? ('attention' as const) : ('working' as const) }))} />}
      rule={<Timeline label="Estados con asiento" items={statuses.map((event) => ({ at: hhmm(event.at), word: word(event), status: kept.has(event.at) ? ('working' as const) : undefined, muted: !kept.has(event.at) }))} />}
      findings={findings}
    />
  );
}

/* ---------- 5. Card bloqueada por un check que ya fallaba ---------- */

const verdicts = checkVerdicts(CADENA_RUN.baseline, CADENA_RUN.integration);
const honest = blockSummary(verdicts)!;

const cadena = (summary: string, remedy: string): Session => ({
  id: 'cadena',
  view: 'chat',
  model: { requested: 'claude-code/sonnet' },
  title: 'Encargo: Cadena de sesiones y avisos',
  provider: 'claude',
  project: { name: 'phantom-workspace', branch: 'phantom/terminal-af27c792', ownWorktree: true },
  updated: '16 h',
  duration: '15 min 30 s',
  messages: [
    { id: 'm1', role: 'user', status: 'done', parts: [{ type: 'text', text: 'Cadena de sesiones y avisos: seis frentes con archivos disjuntos.' }] },
    {
      id: 'm2',
      role: 'assistant',
      status: 'done',
      parts: [{ type: 'delegation', id: 'd1', taskId: CADENA_RUN.taskId, goal: CADENA_RUN.goal, lane: 'coordinated', model: 'claude-code/sonnet', outcome: 'blocked' }],
    },
  ],
  run: {
    taskId: CADENA_RUN.taskId,
    goal: CADENA_RUN.goal,
    lane: 'coordinated',
    phase: 'blocked',
    round: 1,
    checks: CADENA_RUN.integration.map((check) => ({ name: CADENA_RUN.checks.find((item) => item.name === check.name)!.argv, state: check.passed ? 'passed' : 'failed' })),
    children: CADENA_RUN.children.map((key) => ({ key, status: 'completed' })),
    blocker: { category: 'verification', autonomy: 'human', summary, remedy },
  },
});

function CheckBase() {
  const { phases } = CADENA_RUN;
  const findings: Finding[] = [
    { what: `El harness midió la base, vio \`npm test\` sin terminar en 300 s y aun así corrió los ${CADENA_RUN.children.length} hijos: ${Math.round((phases.children + phases.integrationVerification) / 60)} min para bloquear al final`, where: 'harness · preflight', severity: 'blocks', fix: 'no admitir un check que falla en la base (ADR 0009, punto 1)' },
    { what: 'El bloqueo dice «la verificación conjunta falló», no «fallaba antes»: parece culpa de los hijos y nadie la retoma', where: 'SessionNode · blocker.summary', severity: 'misleads', fix: '`checkVerdicts` en el harness: el informe distingue «fallaba antes» de «lo rompió»' },
    { what: 'El check guarda «timeout», no qué archivos quedaron colgados: el nodo no puede decir qué arreglar', where: 'RunCheck', severity: 'noise', fix: 'el check informa sus pendientes (los seis archivos de la suite)' },
  ];
  return (
    <LimitCase
      index={5}
      title="Card bloqueada cuyo check ya fallaba en la base"
      datum={
        <>
          «Cadena de sesiones y avisos»: la base de `npm test` acabó por tiempo a los {Math.round(CADENA_RUN.baseline[0].durationMs / 1000)} s; la verificación conjunta, igual, a los {Math.round(CADENA_RUN.integration[0].durationMs / 1000)} s. Los {CADENA_RUN.children.length} hijos pasaron. La corrida duró {Math.round(phases.total / 60)} min.
        </>
      }
      source="artefactos de la corrida run_66af0c0e del harness: contract.json, baseline-checks.json, integration-checks.json y timings.json"
      ruleName="Con «fallaba antes»"
      today={
        <>
          <Figures label="Checks, hoy" rows={verdicts.map((item) => [item.name, item.final.passed ? 'Pasa' : `Falla · ${item.final.error}`] as const)} />
          <Plane size={SESSION_NODE_SIZE} zoom={0.7}>
            <SessionNode session={cadena('La verificación conjunta falló; las entregas permanecen aisladas', 'Volver a verificar desde su terminal.')} detail="mid" />
          </Plane>
        </>
      }
      rule={
        <>
          <Figures label="Checks frente a la base" rows={verdicts.map((item) => [item.name, item.verdict === 'preexisting' ? 'Fallaba antes' : item.verdict === 'passes' ? 'Pasa' : item.verdict] as const)} />
          <Figures label="El bloqueo, dicho con la base" rows={[['Resumen', honest.summary], ['¿Se admite el check?', honest.admit ? 'Sí' : 'No: fallaba en la base'], ['Tiempo que se habría ahorrado', `${Math.round((CADENA_RUN.phases.children + CADENA_RUN.phases.integration + CADENA_RUN.phases.integrationVerification) / 60)} min`]]} />
        </>
      }
      findings={findings}
    />
  );
}

/* ---------- 6. Aviso entregado que quedó sin enviar ---------- */

function SinEnviar() {
  const verdict = deliveryVerdict({ written: true, submitted: false });
  const findings: Finding[] = [
    { what: 'El host escribe el aviso y el Enter en un solo `write`; Claude Code lo toma como texto pegado y no lo envía', where: 'phantom-workspace · host/server.mjs:438', severity: 'blocks', fix: 'texto y Enter por separado, y confirmar con el hook `UserPromptSubmit`' },
    { what: `El host cuenta ${DELIVERY.host.delivered} avisos como entregados: «entregado» solo quiere decir «escrito»`, where: 'event-delivery (host)', severity: 'misleads', fix: 'un estado más: escrito → enviado, con el envío confirmado' },
    { what: 'SessionNode no puede enseñar texto pendiente en su campo: el borrador es estado interno, sin prop', where: 'SessionNode · composer', severity: 'noise', fix: 'un `draft` controlado en SessionNode, con la marca «sin enviar»' },
  ];
  return (
    <LimitCase
      index={6}
      title="Aviso que el host cuenta como entregado pero quedó sin enviar"
      datum={
        <>
          Las dos cards bloqueadas del 2026-12-04 avisaron a sus terminales. El host los contó entre sus {DELIVERY.host.delivered} entregados; los dos siguen escritos en el campo, sin enviar.
        </>
      }
      source="event-delivery.json del host y ADR 0009, incidente, punto 2"
      ruleName="Con el envío confirmado"
      today={
        <Figures
          label="Lo que dice el host"
          rows={[
            ['Entregados', DELIVERY.host.delivered],
            ['Juntados', DELIVERY.host.coalesced],
            ['Escalados', DELIVERY.host.escalated],
            ['Sin destino', DELIVERY.host.unrouted],
            ...DELIVERY.stuck.map((item) => [item.title, <Status status="done">Entregado</Status>] as const),
          ]}
        />
      }
      rule={
        <Figures
          label="Lo que pasó en cada sesión"
          rows={DELIVERY.stuck.map((item) => [item.title, <Status status="attention">{DELIVERY_WORD[verdict]}</Status>] as const)}
        />
      }
      findings={findings}
    />
  );
}

/* ---------- 7. Objetos huérfanos ---------- */

const orphanBrowser = (item: (typeof ORPHAN_BROWSERS)[number], index: number): BrowserObject => ({
  id: `orphan-${index}`,
  kind: 'browser',
  title: item.title,
  url: item.url,
  source: 'web',
  seenAt: 0,
  threads: [],
});

function Huerfanos() {
  const live = new Set<string>();
  const states = ORPHAN_BROWSERS.map((item) => ownership(item.owner, live));
  const hidden = ORPHAN_BROWSERS.filter((item) => item.hidden).length;
  const findings: Finding[] = [
    { what: `${ORPHAN_BROWSERS.length} navegadores cuelgan de una terminal que ya no existe; ${hidden} están ocultos y nadie los cierra`, where: 'BrowserNode · owner', severity: 'misleads', fix: 'al cerrar o archivar la sesión, sus objetos se cierran o pasan a «sin dueño» con aviso en el resumen' },
    { what: '`OwnerView` necesita una sesión viva (`ownerOf(session)`): no hay forma de decir «de una sesión cerrada»', where: 'canvas/objects.ts · OwnerView', severity: 'noise', fix: 'un `OwnerView` con estado `closed` y el título que tenía' },
    { what: `${UNOWNED.references} referencias (enlaces y notas) no guardan dueño: ${UNOWNED.hiddenReferences} están ocultas y no hay forma de saber de qué sesión eran`, where: 'nodos reference (host)', severity: 'misleads', fix: 'el host guarda el dueño al crear la referencia, como el navegador de un agente' },
  ];
  return (
    <LimitCase
      index={7}
      title="Objetos huérfanos: colgados de una sesión cerrada"
      datum={
        <>
          En los 15 lienzos hay {ORPHAN_BROWSERS.length + UNOWNED.browsers} navegadores: {ORPHAN_BROWSERS.length} apuntan a una terminal que ya no está y {UNOWNED.browsers} nunca tuvieron dueño. Además, {UNOWNED.references} referencias sin dueño.
        </>
      }
      source="state.json del host: data.agentTerminal de cada navegador frente a los nodos vivos"
      ruleName="Con dueño cerrado"
      today={
        <div style={row}>
          {ORPHAN_BROWSERS.slice(0, 2).map((item, index) => (
            <Plane key={item.title} size={OBJECT_NODE_SIZE.browser} zoom={0.6}>
              <BrowserNode browser={orphanBrowser(item, index)} detail="mid" />
            </Plane>
          ))}
        </div>
      }
      rule={
        <Figures
          label="Navegadores y su dueño"
          rows={ORPHAN_BROWSERS.map((item, index) => [item.title, <Status status={states[index] === 'orphan' ? 'attention' : 'paused'}>{states[index] === 'orphan' ? 'Huérfano' : 'Sin dueño'}</Status>] as const)}
        />
      }
      findings={findings}
    />
  );
}

/* ---------- 8. Nombres largos, 50 sesiones y grupos que se pisan ---------- */

const FIFTY = CANVAS_SESSIONS.slice(0, 50);

const canvasSession = (item: (typeof CANVAS_SESSIONS)[number], index: number): Session => ({
  id: `s-${index}`,
  title: item.title,
  provider: 'terminal',
  /* La vista de terminal pinta `<pre aria-label>` (hallazgo de a11y): se enseña la de chat. */
  view: 'chat',
  project: { name: item.project, branch: item.branch || 'sin rama' },
  messages: [],
  terminal: { process: item.process === 'lost' ? 'lost' : item.process === 'exited' ? 'exited' : 'running', tail: [] },
});

const longest = [...CANVAS_SESSIONS].sort((a, b) => b.title.length - a.title.length)[0]!;
const longestBranch = [...CANVAS_SESSIONS].sort((a, b) => b.branch.length - a.branch.length)[0]!;

const ZONE_GROUPS: CanvasGroup[] = TALLER_ZONES.map((zone) => ({
  id: zone.id,
  title: zone.title,
  tone: LEGACY_ZONE_TONE[zone.tone as keyof typeof LEGACY_ZONE_TONE] ?? 'blue',
  x: zone.x,
  y: zone.y,
  width: zone.width,
  height: zone.height,
  members: [],
}));

function Zones() {
  const nodes: CanvasFreeNode[] = ZONE_GROUPS.map((group) => ({
    id: group.id,
    x: group.x,
    y: group.y,
    width: group.width,
    height: group.height,
    render: (detail: CanvasDetail) => <GroupNode group={group} detail={detail} />,
  }));
  return (
    <div style={{ position: 'relative', height: '32rem', minWidth: 0, overflow: 'hidden', borderRadius: 'var(--ph-radius-panel)' }}>
      <Canvas workspace={{ ...emptyWorkspace, name: 'taller-videos' }} nodes={nodes} background="dots" />
    </div>
  );
}

function Escala() {
  const sessions = FIFTY.map((item, index) => railSession(canvasSession(item, index), PROJECTS.find((project) => project.id === item.project)?.id ?? 'otros'));
  const projects: SidebarProject[] = [...PROJECTS, { id: 'otros', name: 'Otros proyectos', branch: 'main', ambient: 'pink' }];
  const lost = FIFTY.filter((item) => item.process === 'lost').length;
  const clashes = frameClashes(ZONE_GROUPS);
  const nested = clashes.filter((clash) => clash.relation === 'nested');
  /* Un objeto en el centro del cruce de dos marcos es de los dos. */
  const first = clashes.find((clash) => clash.relation === 'overlap');
  const probe = first && { x: Math.max(first.a.x, first.b.x), y: Math.max(first.a.y, first.b.y), width: 1, height: 1 };
  const findings: Finding[] = [
    { what: `Las ${lost} terminales perdidas (proceso \`lost\`) caen en «Te necesitan»: con 50 sesiones, la sección de lo urgente está llena de restos`, where: 'sessionState · lost', severity: 'misleads', fix: 'una terminal perdida de una sesión cerrada va a «Pendiente de cerrar», no a «Te necesitan»' },
    { what: `${clashes.length} pares de grupos se pisan en taller-videos (${nested.length} uno dentro de otro)${probe ? `; un objeto en el cruce es de ${groupsOf(ZONE_GROUPS, probe).length} grupos a la vez` : ''}`, where: 'canvas/group.ts · contains', severity: 'misleads', fix: 'pertenecer a un solo grupo: el más pequeño que lo contiene; anidar como subgrupo explícito' },
    { what: 'Ajustar no cabe: las zonas de taller-videos ocupan 12 200 × 12 750 en el plano y el zoom mínimo es 10 %; se ven 4 de 20 y sus títulos no se leen', where: 'canvas/engine/camera.ts · MIN_Z', severity: 'misleads', fix: 'un zoom mínimo que dependa del contenido, o plegar los grupos a chips al alejarse' },
    { what: `El título más largo (${longest.title.length} caracteres) ya llega cortado con «…» desde el host, y las ramas \`phantom/terminal-<uuid>\` (${longestBranch.branch.length} caracteres) no dicen nada`, where: 'SessionNode · cabecera', severity: 'noise', fix: 'el host guarda el título entero; la pieza corta y enseña la rama corta' },
    { what: 'SessionNode en vista de terminal pinta la pantalla como `<pre aria-label>`, que axe rechaza (`aria-prohibited-attr`); aquí se enseña la vista de chat', where: 'SessionNode · pantalla', severity: 'noise', fix: '`role="img"` o una región con nombre alrededor del `<pre>`' },
    { what: '10 procesos se llaman igual, «Proceso: cd ~/… && npm run video»: el comando crudo, ruta incluida, como título', where: 'terminales de proceso (host)', severity: 'noise', fix: 'el título de un proceso es su `x-phantom.purpose` o su script, no la línea de shell' },
  ];
  return (
    <LimitCase
      index={8}
      title="Nombres y ramas largos, 50 sesiones y grupos que se pisan"
      datum={
        <>
          {CANVAS_SESSIONS.length} terminales en 15 lienzos; aquí las primeras 50, con su título real. Taller-videos tiene {ZONE_GROUPS.length} zonas y {clashes.length} pares se pisan.
        </>
      }
      source="state.json y terminals.json del host: títulos, ramas, estado del proceso y cajas de las zonas"
      today={
        <>
          <div style={row}>
            <SessionRail aria-label="50 sesiones" projects={projects} sessions={sessions} defaultExpanded={['attention', 'rest']} rowsPerBlock={12} style={{ height: '36rem' }} />
            <Plane size={SESSION_NODE_SIZE} zoom={0.7}>
              <SessionNode session={{ ...canvasSession(longest, 99), project: { name: longest.project, branch: longestBranch.branch } }} detail="mid" />
            </Plane>
          </div>
          <Zones />
        </>
      }
      findings={findings}
    />
  );
}

/* ---------- 9. Vista previa zombi ---------- */

function Zombi() {
  const zombies = PREVIEWS.filter((item) => previewHealth(item) === 'zombie');
  const base = PREVIEWS[0];
  const browser: BrowserObject = {
    id: 'zombie-6006',
    kind: 'browser',
    title: 'Storybook',
    url: `http://127.0.0.1:${base.port}/?path=/story/patterns-session-sessionnode--default`,
    source: 'session',
    preview: { state: 'ready', service: 'storybook', detail: `puerto ${base.port}` },
    seenAt: 0,
    threads: [],
  };
  const findings: Finding[] = [
    { what: `El \`healthcheck\` pide la portada (\`wget --spider /\`): los ${PREVIEWS.length} respondían y ninguno servía una historia`, where: 'compose.yaml · healthcheck', severity: 'misleads', fix: 'el healthcheck pide una historia (o `/.storybook/preview.ts`), no la portada' },
    { what: '`PreviewState` no tiene «zombi»: lo que el host da por sano, el navegador lo pinta «Lista»', where: 'canvas/objects.ts · PreviewState', severity: 'misleads', fix: 'un estado `zombie` («No sirve») con el motivo y «Reiniciar»' },
    { what: `${zombies.length - 1} contenedores sobrevivieron a su rama integrada, en puertos inventados: unos ${ZOMBIE_MEMORY_MB} MB de RAM`, where: 'docker run a mano (agentes)', severity: 'noise', fix: 'vistas por sesión (`vista`) que se apagan al cerrar o integrar la sesión (§4)' },
  ];
  return (
    <LimitCase
      index={9}
      title="Vista previa zombi: «sana» pero sin servir historias"
      datum={
        <>
          El 2026-12-03 había {PREVIEWS.length} Storybooks de este proyecto, todos «healthy». El de {base.port} había perdido `.storybook/` y los otros {zombies.length - 1} servían 0 historias.
        </>
      }
      source="docker ps y una historia pedida a cada puerto (docs/INVENTARIO.md §10)"
      ruleName="Pidiendo una historia"
      today={
        <>
          <Plane size={OBJECT_NODE_SIZE.browser} zoom={0.6}>
            <BrowserNode browser={browser} detail="mid" />
          </Plane>
          {PREVIEWS.slice(0, 2).map((item) => (
            <PreviewRow key={item.port} preview={{ state: 'ready', service: 'storybook', detail: `puerto ${item.port}` }} host={`127.0.0.1:${item.port}`} />
          ))}
        </>
      }
      rule={<Figures label="Cada vista, pidiendo una historia" rows={PREVIEWS.map((item) => [`${item.port} · ${item.title}`, <Status status={previewHealth(item) === 'ready' ? 'done' : 'error'}>{previewHealth(item) === 'zombie' ? `Zombi · ${item.why}` : 'Sirve'}</Status>] as const)} />}
      findings={findings}
    />
  );
}

/* ---------- La página ---------- */

const CASES = {
  'te-esperan': TeEsperan,
  interrumpe: Interrumpe,
  ids: Ids,
  'idas-y-vueltas': IdasYVueltas,
  'check-base': CheckBase,
  'sin-enviar': SinEnviar,
  huerfanos: Huerfanos,
  escala: Escala,
  zombi: Zombi,
} as const;

type CaseKey = keyof typeof CASES;

/** Un límite de la mesa con su dato real. */
function Limites({ caso }: { caso: CaseKey }) {
  const Case = CASES[caso];
  return <Case />;
}

const meta = {
  title: 'Examples/Límites',
  component: Limites,
  tags: ['!autodocs'],
  decorators: [onMesa],
  parameters: { layout: 'fullscreen' },
  args: { caso: 'te-esperan' },
  argTypes: { caso: { control: 'select', options: Object.keys(CASES) } },
} satisfies Meta<typeof Limites>;

export default meta;
type Story = StoryObj<typeof meta>;

/** «Te esperan» con el pico real: el primero que se rompe. */
export const Default: Story = {};
export const Playground: Story = {};

/** 1. «Te esperan» con 90 entradas, porque nada caduca. */
export const TeEsperanSinCaducar: Story = { args: { caso: 'te-esperan' } };
/** 2. La misma sesión interrumpe 3 veces en 10 min. */
export const InterrumpeTresVeces: Story = { args: { caso: 'interrumpe' } };
/** 3. Títulos que son un id en filas, avisos y nodos. */
export const TitulosId: Story = { args: { caso: 'ids' } };
/** 4. Una sesión que pasa 11 veces entre trabajando y revisión en 4 min. */
export const IdasYVueltasEnCuatroMinutos: Story = { args: { caso: 'idas-y-vueltas' } };
/** 5. Card bloqueada cuyo check ya fallaba en la base. */
export const CheckQueYaFallaba: Story = { args: { caso: 'check-base' } };
/** 6. Aviso que el host cuenta como entregado y quedó sin enviar. */
export const AvisoSinEnviar: Story = { args: { caso: 'sin-enviar' } };
/** 7. Navegadores colgados de una sesión que ya no existe. */
export const ObjetosHuerfanos: Story = { args: { caso: 'huerfanos' } };
/** 8. Nombres y ramas largos, 50 sesiones y grupos anidados o cruzados. */
export const CincuentaSesiones: Story = { args: { caso: 'escala' } };
/** 9. Vista previa «sana» que no sirve historias. */
export const VistaZombi: Story = { args: { caso: 'zombi' } };

/** Los nueve límites en una tabla: el dato real y lo que queda con la regla. */
export const Matrix: Story = {
  render: () => {
    const repeat = interruptions(REPEAT);
    const repeatRuled = interruptions(REPEAT, { cooldownMs: COOLDOWN_MS });
    const flaps = FLAPS.filter((event) => event.status === 'working' || event.status === 'review');
    const ruled = waitList(TE_ESPERAN_PEAK, { expire: true });
    return (
      <LimitCase
        index={0}
        title="Los nueve límites"
        datum="Cada fila es una historia de esta página: el dato real que la provoca y lo que queda al aplicar la regla del modelo."
        source="limits.ts sobre realData.ts"
        today={
          <Figures
            label="Hoy y con la regla"
            rows={[
              ['1 · «Te esperan»', `${TE_ESPERAN_PEAK.length} → ${ruled.waits.length}`],
              ['2 · Interrupciones de una sesión', `${repeat.length} → ${repeatRuled.length}`],
              ['3 · Entradas con id por título', `${ID_ENTRIES.length} → 0`],
              ['4 · Cambios de estado en 4 min', `${transitions(flaps)} → ${transitions(settle(flaps))}`],
              ['5 · Check que ya fallaba', blockSummary(verdicts)?.admit ? 'Se admite' : 'No se admite'],
              ['6 · Avisos escritos sin enviar', `${DELIVERY.stuck.length} contados como entregados`],
              ['7 · Navegadores huérfanos', ORPHAN_BROWSERS.length],
              ['8 · Grupos que se pisan', frameClashes(ZONE_GROUPS).length],
              ['9 · Vistas zombis', PREVIEWS.filter((item) => previewHealth(item) === 'zombie').length],
            ]}
          />
        }
        findings={[]}
      />
    );
  },
};
