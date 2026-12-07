import type { CSSProperties, ReactNode } from 'react';
import {
  Button as AriaButton,
  Disclosure,
  DisclosurePanel,
  DropIndicator,
  GridList,
  GridListItem,
  Tree,
  TreeHeader,
  TreeItem,
  TreeItemContent,
  TreeSection,
  useDragAndDrop,
  type Key,
} from 'react-aria-components';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../../components/Menu/Menu';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import { cx } from '../../internal/cx';
import { BLOCKER_CATEGORY_LABEL, runCheckState, type RunCheckState } from './model';
import { PreviewRow } from '../canvas/BrowserNode';
import { PlanTicks } from './SessionParts';
import {
  CHILD_TONE,
  CHILD_WORD,
  groupLaunches,
  LAUNCH_ICON,
  LAUNCH_WORD,
  launchMeta,
  launchState,
  phaseLine,
  phaseMoves,
  previewOf,
  PHASE_MOVE_WORD,
  reorderPhases,
  sessionPreview,
  summaryLine,
  tokensLine,
  treeSummary,
  type Launch,
  type LaunchState,
  type PhaseMove,
  type ServiceLaunch,
  type SessionTreeData,
  type TaskLaunch,
  type TreeChild,
  type TreePhase,
} from './tree';
import * as styles from './SessionTree.css';

/* ---------- Verbos de cada rama ---------- */

/** Lo que se puede hacer con una rama. Cada verbo es un comando real del host o del harness. */
export type LaunchVerb = 'open' | 'go' | 'events' | 'amend' | 'cancel' | 'output' | 'browse' | 'stop' | 'restart' | 'down';

function verbsOf(launch: Launch, state: LaunchState): MenuEntry[] {
  switch (launch.kind) {
    case 'subagent':
      return [{ id: 'open', label: 'Ver en el hilo', icon: 'bot' }];
    case 'task':
    case 'card': {
      const live = state.tone === 'working' || state.tone === 'attention';
      return [
        { id: 'open', label: 'Ver la tarea', icon: 'eye' },
        { id: 'events', label: 'Seguir sus eventos', icon: 'activity' },
        ...(launch.blocker?.category === 'budget' ? [{ id: 'amend', label: 'Ampliar el presupuesto…', icon: 'gauge' as const }] : []),
        ...(launch.phase === 'blocked' || live ? [{ id: 'sep', separator: true as const }, { id: 'cancel', label: 'Cancelar', icon: 'x' as const, tone: 'danger' as const }] : []),
      ];
    }
    case 'process': {
      const running = launch.state === 'running';
      return [
        { id: 'output', label: 'Ver la salida', icon: 'terminal' },
        ...(running && (launch.url || launch.port) ? [{ id: 'browse', label: 'Abrir en el navegador', icon: 'browser' as const }] : []),
        ...(running
          ? [
              { id: 'sep', separator: true as const },
              /* Lo ajeno no se para desde aquí: es de su sesión. */
              { id: 'stop', label: launch.owner.self ? 'Parar' : `Parar (es de ${launch.owner.title ?? 'otra sesión'})`, icon: 'stop' as const, tone: 'danger' as const, isDisabled: !launch.owner.self },
            ]
          : []),
      ];
    }
    case 'service': {
      const up = launch.status === 'healthy' || launch.status === 'running' || launch.status === 'starting';
      if (launch.scope === 'session') {
        const preview = previewOf(launch);
        return [
          ...(preview.state === 'ready' || preview.state === 'asleep' ? [{ id: 'browse', label: preview.state === 'asleep' ? 'Despertar la vista' : 'Abrir la vista', icon: 'browser' as const }] : []),
          { id: 'restart', label: preview.state === 'failed' ? 'Reintentar' : 'Reiniciar', icon: 'refresh' },
          ...(up ? [{ id: 'down', label: 'Apagar la vista', icon: 'stop' as const, isDisabled: !launch.owner.self }] : []),
        ];
      }
      return [
        ...(up && launch.url ? [{ id: 'browse', label: 'Abrir en el navegador', icon: 'browser' as const }] : []),
        { id: 'restart', label: up ? 'Reiniciar' : 'Levantar', icon: 'refresh' },
        ...(up ? [{ id: 'down', label: launch.owner.self ? 'Bajar' : `Bajar (es de ${launch.owner.title ?? 'otra sesión'})`, icon: 'stop' as const, isDisabled: !launch.owner.self }] : []),
      ];
    }
    case 'handoff':
      return [{ id: 'go', label: 'Ir a la sesión', icon: 'external' }];
  }
}

/* ---------- Piezas ---------- */

/** Punto o icono más palabra: el estado nunca va solo en color. Listo es un check neutro y error, un icono. */
function Mark({ tone, live }: { tone: StatusKey; live?: boolean }) {
  if (tone === 'done') return <Icon name="check" size="sm" className={styles.check} />;
  if (tone === 'error') return <Icon name="error" size="sm" className={styles.bad} />;
  return <StatusDot status={tone} live={live} className={styles.dot} />;
}

function StateWord({ state }: { state: Pick<LaunchState, 'tone' | 'word' | 'needsYou'> }) {
  return (
    <span className={styles.state} data-tone={state.needsYou || state.tone === 'error' ? state.tone : undefined}>
      <Mark tone={state.tone} live />
      {state.word}
    </span>
  );
}

function CheckMark({ state }: { state: RunCheckState }) {
  if (state === 'passed') return <Icon name="check" size="sm" className={styles.check} />;
  if (state === 'failed') return <Icon name="x" size="sm" className={styles.bad} />;
  if (state === 'running') return <StatusDot status="working" live className={styles.dot} />;
  return <Icon name="clock" size="sm" className={styles.icon} />;
}

const CHECK_WORD: Record<RunCheckState, string> = { pending: 'Pendiente', running: 'En curso', passed: 'Pasó', failed: 'Falló' };

/** Una línea de detalle dentro de una rama: no se elige ni se abre, se lee. */
function Leaf({ id, textValue, children }: { id: string; textValue: string; children: ReactNode }) {
  return (
    <TreeItem id={id} textValue={textValue} className={styles.item} data-leaf="">
      <TreeItemContent>
        {({ level }) => (
          <div className={styles.row} style={{ '--level': level } as CSSProperties}>
            <span className={styles.rail} aria-hidden="true" />
            {children}
          </div>
        )}
      </TreeItemContent>
    </TreeItem>
  );
}

function ChildRow({ child, parent }: { child: TreeChild; parent: TaskLaunch }) {
  const waitsFor = child.status === 'ready' && child.dependsOn?.length ? child.dependsOn : undefined;
  const word = waitsFor ? `Espera a ${waitsFor.join(' y ')}` : CHILD_WORD[child.status];
  const tone = CHILD_TONE[child.status];
  /* En la fila, lo gastado; el tope, en el nombre accesible y al pasar. */
  const meta = [child.duration, child.tokens ? tokensLine(child.tokens.tokensSpent) : null].filter(Boolean).join(' · ');
  const spent = child.tokens ? `${tokensLine(child.tokens.tokensSpent, child.tokens.maxTokens)} tokens` : undefined;
  const detail = child.activity ?? (child.status === 'completed' ? undefined : child.reason);
  return (
    <TreeItem id={`${parent.id}/${child.key}`} textValue={[child.key, word, detail, child.duration, spent].filter(Boolean).join(', ')} className={styles.item}>
      <TreeItemContent>
        {({ level }) => (
          <div className={styles.row} style={{ '--level': level } as CSSProperties} data-tone={tone}>
            <span className={styles.rail} aria-hidden="true" data-live={child.status === 'running' || undefined} />
            <span className={styles.key}>{child.key}</span>
            {detail ? (
              <span className={styles.detail} title={detail}>
                {detail}
              </span>
            ) : (
              <span className={styles.fill} />
            )}
            {meta ? (
              <span className={styles.meta} title={spent}>
                {meta}
              </span>
            ) : null}
            <StateWord state={{ tone: waitsFor ? 'paused' : tone, word, needsYou: false }} />
          </div>
        )}
      </TreeItemContent>
    </TreeItem>
  );
}

/** Lo que cuelga de una rama: hijos, checks, presupuesto, bloqueo, salida o destino. */
function branchesOf(launch: Launch, state: LaunchState): ReactNode[] {
  const leaves: ReactNode[] = [];
  const line = (key: string, text: string, node: ReactNode) =>
    leaves.push(
      <Leaf key={key} id={`${launch.id}/${key}`} textValue={text}>
        {node}
      </Leaf>,
    );

  if (launch.kind === 'task' || launch.kind === 'card') {
    const { blocker, budget } = launch;
    if (blocker) {
      line(
        'blocker',
        `${BLOCKER_CATEGORY_LABEL[blocker.category]}: ${blocker.summary}`,
        <span className={styles.blocker} data-tone={state.tone}>
          <span className={styles.blockerhead}>
            {state.tone === 'error' ? <Icon name="error" size="sm" className={styles.bad} /> : <Icon name="warning" size="sm" className={styles.warn} />}
            <span className={styles.strong}>{BLOCKER_CATEGORY_LABEL[blocker.category]}</span>
            <span className={styles.detail}>{blocker.summary}</span>
          </span>
          {blocker.remedy ? <span className={styles.remedy}>{blocker.remedy}</span> : null}
        </span>,
      );
    }
    for (const child of launch.children ?? []) leaves.push(<ChildRow key={child.key} child={child} parent={launch} />);
    for (const check of launch.checks) {
      const checkState = runCheckState(check, launch.phase);
      const tests = check.tests ? `${check.tests.passed}/${check.tests.total}` : undefined;
      line(
        `check:${check.name}`,
        `Check ${check.name}: ${CHECK_WORD[checkState]}${tests ? `, ${tests} pruebas` : ''}`,
        <>
          <CheckMark state={checkState} />
          <span className={styles.mono}>{check.name}</span>
          <span className={styles.fill} />
          {tests ? <span className={styles.meta}>{tests}</span> : null}
          <span className={styles.quiet} data-tone={checkState === 'failed' ? 'error' : undefined}>
            {CHECK_WORD[checkState]}
          </span>
        </>,
      );
    }
    if (budget) {
      const share = Math.min(100, Math.round((budget.tokensSpent / budget.maxTokens) * 100));
      line(
        'budget',
        `Presupuesto: ${tokensLine(budget.tokensSpent, budget.maxTokens)} tokens, ${share} %`,
        <>
          <Icon name="gauge" size="sm" className={styles.icon} />
          <span className={styles.quiet}>Presupuesto</span>
          <Meter aria-label="Presupuesto de tokens" value={budget.tokensSpent} maxValue={budget.maxTokens} showValue={false} size="sm" className={styles.meter} />
          <span className={styles.meta}>{tokensLine(budget.tokensSpent, budget.maxTokens)}</span>
        </>,
      );
    }
    const facts = [launch.lane === 'coordinated' ? 'Card coordinada' : launch.lane === 'live' ? 'En vivo' : launch.lane === 'inspect' ? 'Inspección' : 'Tarea directa', launch.taskId, launch.model, launch.round > 1 ? `ronda ${launch.round}` : null, launch.concurrency ? `${launch.concurrency} a la vez` : null, launch.duration].filter(Boolean).join(' · ');
    line('facts', facts, <span className={styles.facts}>{facts}</span>);
  }

  if (launch.kind === 'subagent' && (launch.activity || launch.model || launch.background)) {
    const facts = [launch.background ? 'En segundo plano' : null, launch.model].filter(Boolean).join(' · ');
    if (launch.activity) line('said', launch.activity, <span className={styles.said}>{launch.activity}</span>);
    if (facts) line('facts', facts, <span className={styles.facts}>{facts}</span>);
  }

  if (launch.kind === 'process') {
    line('command', launch.command, <span className={styles.command}>{launch.command}</span>);
    const owner = launch.owner.self ? 'De esta sesión' : `De ${launch.owner.title ?? 'otra sesión'}`;
    const facts = [owner, launch.port ? `puerto ${launch.port}` : null, launch.shellAlive ? 'la shell sigue abierta' : null].filter(Boolean).join(' · ');
    line('facts', facts, <span className={styles.facts}>{facts}</span>);
  }

  if (launch.kind === 'service' && launch.scope === 'session') {
    if (launch.url) line('url', launch.url, <span className={styles.command}>{launch.url}</span>);
    const facts = ['Vista previa de esta sesión', launch.asleep ? 'dormida al pasar el tope de 4 vistas vivas' : 'se apaga al cerrar o integrar la sesión'].join(' · ');
    line('facts', facts, <span className={styles.facts}>{facts}</span>);
  } else if (launch.kind === 'service') {
    const owner = launch.owner.self ? 'Lo levantó esta sesión' : `Lo levantó ${launch.owner.title ?? 'otra sesión'}`;
    if (launch.url) line('url', launch.url, <span className={styles.command}>{launch.url}</span>);
    const facts = [owner, launch.lifecycle === 'ephemeral' ? 'se baja al cerrar' : launch.lifecycle === 'persistent' ? 'se queda' : null].filter(Boolean).join(' · ');
    line('facts', facts, <span className={styles.facts}>{facts}</span>);
    if (launch.purpose) line('purpose', launch.purpose, <span className={styles.said}>{launch.purpose}</span>);
  }

  if (launch.kind === 'handoff') {
    if (launch.step) line('step', launch.step, <span className={styles.said}>{launch.step}</span>);
    const facts = launch.to.branch ?? launch.to.session;
    line('facts', facts, <span className={styles.facts}>{facts}</span>);
  }

  return leaves;
}

/* ---------- Ramas ---------- */

interface BranchProps {
  launch: Launch;
  onOpen?: (launch: Launch) => void;
  onLaunchAction?: (launch: Launch, verb: LaunchVerb) => void;
}

function Branch({ launch, onOpen, onLaunchAction }: BranchProps) {
  const state = launchState(launch);
  const meta = launchMeta(launch);
  const leaves = branchesOf(launch, state);
  const verbs = verbsOf(launch, state);
  const kind = LAUNCH_WORD[launch.kind];
  const textValue = [launch.title, kind, state.word, state.reason].filter(Boolean).join(', ');

  return (
    <TreeItem id={launch.id} textValue={textValue} className={styles.item} onAction={onOpen ? () => onOpen(launch) : undefined}>
      <TreeItemContent>
        {({ level, hasChildItems, isExpanded }) => (
          <div className={styles.row} style={{ '--level': level } as CSSProperties} data-head="" data-needs={state.needsYou || undefined}>
            {level > 1 ? <span className={styles.rail} aria-hidden="true" /> : null}
            {hasChildItems ? (
              <AriaButton slot="chevron" className={styles.chevron} aria-label={isExpanded ? `Plegar ${launch.title}` : `Desplegar ${launch.title}`}>
                <Icon name="chevron-right" size="sm" />
              </AriaButton>
            ) : (
              <span className={styles.chevronspace} />
            )}
            <Icon name={LAUNCH_ICON[launch.kind]} size="sm" className={styles.icon} label={kind} />
            <span className={styles.title} title={launch.title}>
              {launch.kind === 'subagent' ? <span className={styles.strong}>{launch.agent} </span> : null}
              {launch.title}
            </span>
            {meta ? <span className={styles.meta}>{meta}</span> : null}
            <StateWord state={state} />
            {launch.at ? <span className={styles.at}>{launch.at}</span> : null}
            {onLaunchAction ? (
              <Menu
                placement="bottom end"
                items={verbs}
                onAction={(key) => onLaunchAction(launch, key as LaunchVerb)}
                trigger={<IconButton icon="more" size="sm" aria-label={`Acciones de ${launch.title}`} className={styles.more} />}
              />
            ) : null}
          </div>
        )}
      </TreeItemContent>
      {leaves}
    </TreeItem>
  );
}

/* ---------- Fases ---------- */

const PHASE_WORD: Record<TreePhase['status'], string> = { pending: 'Pendiente', running: 'En curso', done: 'Hecha', blocked: 'Bloqueada' };
const PHASE_TONE: Record<TreePhase['status'], StatusKey> = { pending: 'paused', running: 'working', done: 'done', blocked: 'error' };

interface PhasesProps {
  phases: TreePhase[];
  title?: string;
  chain?: boolean;
  onPhase?: (id: string, move: PhaseMove) => void;
  onReorder?: (ids: string[]) => void;
}

/**
 * Las fases de la sesión, en orden. Se arrastran para cambiar el orden (también con el teclado) y cada una
 * tiene sus verbos: empezar, marcar hecha, bloquear o volver a pendiente. Hoy solo se mueven desde la CLI.
 */
function Phases({ phases, title, chain, onPhase, onReorder }: PhasesProps) {
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': phases.find((phase) => phase.id === key)?.title ?? String(key) })),
    onReorder: (event) => {
      const keys = new Set([...event.keys].map(String));
      const position = event.target.dropPosition === 'before' ? 'before' : 'after';
      onReorder?.(reorderPhases(phases, keys, String(event.target.key), position).map((phase) => phase.id));
    },
    renderDropIndicator: (target) => <DropIndicator target={target} className={styles.drop} />,
  });

  return (
    <section className={styles.group} aria-label="Fases">
      <header className={styles.grouphead}>
        <span className={styles.label}>Fases</span>
        {title ? <span className={styles.plan}>{title}</span> : null}
        {chain ? <span className={styles.meta}>En cadena</span> : null}
      </header>
      <GridList aria-label={title ? `Fases: ${title}` : 'Fases de la sesión'} items={phases} dragAndDropHooks={onReorder ? dragAndDropHooks : undefined} className={styles.phases}>
        {(phase) => {
          const index = phases.indexOf(phase);
          const moves = phaseMoves(phase, index, phases.length);
          const word = PHASE_WORD[phase.status];
          return (
            <GridListItem id={phase.id} textValue={`${index + 1}. ${phase.title}, ${word}`} className={styles.phase} data-status={phase.status}>
              {({ allowsDragging }) => (
                <>
                  {allowsDragging ? (
                    <AriaButton slot="drag" className={styles.grip} aria-label={`Mover ${phase.title}`}>
                      <span className={styles.gripdots} aria-hidden="true" />
                    </AriaButton>
                  ) : null}
                  <span className={styles.ordinal}>{index + 1}</span>
                  <span className={styles.title} title={phase.title}>
                    {phase.title}
                  </span>
                  {phase.taskId ? <span className={styles.meta}>{phase.taskId}</span> : null}
                  <StateWord state={{ tone: PHASE_TONE[phase.status], word, needsYou: false }} />
                  {onPhase ? (
                    <Menu
                      placement="bottom end"
                      items={[
                        { id: 'state', title: 'Estado', items: moves.filter((move) => move !== 'up' && move !== 'down').map((move) => ({ id: move, label: PHASE_MOVE_WORD[move] })) },
                        { id: 'order', title: 'Orden', items: moves.filter((move) => move === 'up' || move === 'down').map((move) => ({ id: move, label: PHASE_MOVE_WORD[move], icon: move === 'up' ? ('chevron-up' as const) : ('chevron-down' as const) })) },
                      ].filter((section) => section.items.length > 0)}
                      onAction={(key) => onPhase(phase.id, key as PhaseMove)}
                      trigger={<IconButton icon="more" size="sm" aria-label={`Mover la fase ${phase.title}`} className={styles.more} />}
                    />
                  ) : null}
                </>
              )}
            </GridListItem>
          );
        }}
      </GridList>
    </section>
  );
}

/* ---------- Origen ---------- */

function Origin({ origin, onOrigin }: Pick<SessionTreeProps, 'onOrigin'> & { origin: NonNullable<SessionTreeData['origin']> }) {
  const who =
    origin.from === 'handoff' ? (
      <>
        Encargo de <span className={styles.strong}>{origin.session}</span>
      </>
    ) : origin.from === 'titi' ? (
      <>
        Encargo de <span className={styles.strong}>Titi</span>
      </>
    ) : (
      <>La abriste tú</>
    );
  const facts = [origin.from === 'handoff' ? origin.project : null, origin.at].filter(Boolean).join(' · ');
  const body = (
    <>
      <Icon name={origin.from === 'you' ? 'user' : 'inbox'} size="sm" className={styles.icon} />
      <span className={styles.originwho}>{who}</span>
      {facts ? <span className={styles.meta}>{facts}</span> : null}
      {onOrigin && origin.from === 'handoff' ? <Icon name="chevron-right" size="sm" className={styles.icon} /> : null}
    </>
  );
  return onOrigin && origin.from === 'handoff' ? (
    <AriaButton className={styles.origin} data-press="" onPress={onOrigin}>
      {body}
    </AriaButton>
  ) : (
    <p className={styles.origin}>{body}</p>
  );
}

/* ---------- El árbol ---------- */

export interface SessionTreeProps extends DisclosureLikeProps {
  data: SessionTreeData;
  /** Abrir una rama: la tarea, el hilo del subagente, la sesión del encargo, la salida del proceso. */
  onOpen?: (launch: Launch) => void;
  /** Verbos del menú de cada rama. Sin él, no hay menú. */
  onLaunchAction?: (launch: Launch, verb: LaunchVerb) => void;
  /** Mover una fase (`agent phases start|done|block|reset`; subir y bajar son `phases set`). Sin él, las fases solo se leen. */
  onPhase?: (id: string, move: PhaseMove) => void;
  /** Nuevo orden de las fases tras arrastrar (`agent phases set`). */
  onPhasesReorder?: (ids: string[]) => void;
  /** Ir a la sesión de la que vino el encargo. */
  onOrigin?: () => void;
  /** La fila «Vista previa»: abrir (o despertar) su navegador. Reintentar va por `onLaunchAction` con `restart`. */
  onPreview?: (launch: ServiceLaunch) => void;
  className?: string;
}

interface DisclosureLikeProps {
  /** Abierto al nacer. Por defecto se abre solo si algo te espera. */
  defaultExpanded?: boolean;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

/**
 * El árbol de una sesión: de dónde le vino el encargo, sus fases y todo lo que puso en marcha (subagentes,
 * tareas y cards con sus hijos, procesos, servicios y encargos a otras terminales), cada rama con su estado.
 * Cerrado es una línea; abierto, el árbol entero. Vive en el hueco de la franja de plan de `SessionNode`.
 *
 * El estado de cada rama sale de `launchState`: no se deduce aquí.
 *
 * @status alpha
 */
export function SessionTree({ data, onOpen, onLaunchAction, onPhase, onPhasesReorder, onOrigin, onPreview, defaultExpanded, isExpanded, onExpandedChange, className }: SessionTreeProps) {
  const summary = treeSummary(data);
  const groups = groupLaunches(data.launches);
  const phases = data.phases ?? [];
  const phase = phaseLine(phases);
  /* Se abren solas las tareas que te esperan y las cards que coordinan: el resto ya dice lo suyo en su línea. */
  const expanded: Key[] = data.launches
    .filter((launch) => {
      if (launch.kind !== 'task' && launch.kind !== 'card') return false;
      const state = launchState(launch);
      return state.needsYou || (launch.kind === 'card' && state.tone === 'working');
    })
    .map((launch) => launch.id);
  const empty = data.launches.length === 0 && phases.length === 0;
  const preview = sessionPreview(data);

  return (
    <Disclosure
      className={cx(styles.tree, className)}
      defaultExpanded={defaultExpanded ?? summary.waiting > 0}
      isExpanded={isExpanded}
      onExpandedChange={onExpandedChange}
    >
      <AriaButton slot="trigger" className={styles.head} isDisabled={empty}>
        {phases.length ? <PlanTicks phases={phases} /> : <Icon name="layers" size="sm" className={styles.icon} />}
        <span className={styles.headline}>{phase ?? (data.launches.length ? 'Lo que puso en marcha' : 'No ha lanzado nada')}</span>
        {data.launches.length ? (
          <span className={styles.summary} data-waiting={summary.waiting > 0 || undefined}>
            {summaryLine(summary)}
          </span>
        ) : null}
        <Icon name="chevron-right" size="sm" className={styles.headchevron} />
      </AriaButton>
      {/* La vista previa se ve aunque el árbol esté plegado: es lo que más se busca de lo que lanzó. */}
      {preview ? (
        <div className={styles.preview}>
          <PreviewRow preview={previewOf(preview)} host={preview.host} onOpen={() => onPreview?.(preview)} onRetry={() => onLaunchAction?.(preview, 'restart')} />
        </div>
      ) : null}
      <DisclosurePanel className={styles.panel}>
        <div className={styles.scroll} data-canvas-scroll="">
          {data.origin ? <Origin origin={data.origin} onOrigin={onOrigin} /> : null}
          {phases.length ? <Phases phases={phases} title={data.planTitle} chain={data.chain} onPhase={onPhase} onReorder={onPhasesReorder} /> : null}
          {groups.length ? (
            <Tree aria-label="Lo que puso en marcha" className={styles.branches} defaultExpandedKeys={expanded}>
              {groups.map((group) => (
                <TreeSection key={group.id} id={group.id} className={styles.section}>
                  <TreeHeader className={styles.grouphead}>
                    <span className={styles.label}>{group.title}</span>
                    {group.project ? <span className={styles.plan}>{group.project}</span> : null}
                    <span className={styles.count}>{group.launches.length}</span>
                  </TreeHeader>
                  {group.launches.map((launch) => (
                    <Branch key={launch.id} launch={launch} onOpen={onOpen} onLaunchAction={onLaunchAction} />
                  ))}
                </TreeSection>
              ))}
            </Tree>
          ) : null}
        </div>
      </DisclosurePanel>
    </Disclosure>
  );
}
