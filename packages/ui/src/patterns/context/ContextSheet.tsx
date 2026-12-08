import { useMemo, useState, type ReactNode } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { Disclosure, DisclosureGroup } from '../../components/Disclosure/Disclosure';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { IconButton } from '../../components/IconButton/IconButton';
import { Notice } from '../../components/Notice/Notice';
import { ProjectMark } from '../../components/ProjectMark/ProjectMark';
import { RowItem, RowList, RowSection } from '../../components/Row/Row';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import { Tab, TabList, TabPanel, Tabs } from '../../components/Tabs/Tabs';
import { TextArea } from '../../components/TextArea/TextArea';
import { TextField } from '../../components/TextField/TextField';
import { ToggleButton } from '../../components/ToggleButton/ToggleButton';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import {
  ALL,
  DOCUMENT_TARGET_LABEL,
  DRIFT_LABEL,
  FRESHNESS_LABEL,
  MEMORY_KIND_HINT,
  MEMORY_KIND_LABEL,
  MEMORY_KINDS,
  SKILL_CONFLICT_LABEL,
  SKILL_ORIGIN_HINT,
  SKILL_ORIGIN_LABEL,
  conflictsOf,
  documentsIn,
  driftIn,
  driftReason,
  freshness,
  isUnread,
  kindCounts,
  memoriesIn,
  memoryGroups,
  needsUpdate,
  projectSummary,
  proposalsIn,
  publishedVersion,
  shortDate,
  skillConflicts,
  skillsByOrigin,
  skillsFor,
  sourceLabel,
  sourceOf,
  type ContextData,
  type ContextProject,
  type DocumentDrift,
  type Freshness,
  type MemoryKind,
  type MemoryProposal,
  type MemoryRecord,
  type ProjectDocument,
  type ScopedMemory,
  type SkillConflict,
  type SkillEntry,
} from './model';
import * as styles from './Context.css';
import { plural } from '../mesa/format';

export type ContextTab = 'memory' | 'skills' | 'documents';

export interface ContextSheetProps {
  data: ContextData;
  isOpen: boolean;
  onClose: () => void;
  /** Proyecto con el que abre (el de la sesión desde la que se pidió). `all` para «Todos». */
  defaultProject?: string;
  defaultTab?: ContextTab;
  /** Guardar o descartar una propuesta: Phantom la escribe con `memory-add`, `memory-edit` o `memory-retire`. */
  onResolveProposal?: (proposal: MemoryProposal, verdict: 'save' | 'discard') => void;
  /** Pedir a una sesión que convierta un documento en memoria o skill: deja una propuesta, no escribe. */
  onProposeDocument?: (doc: ProjectDocument, project: ContextProject) => void;
  /** Llevar a Ajustes › Agentes, donde se activa o retira una skill. */
  onOpenAgentSettings?: () => void;
  /** Se abrió una memoria: la fuente puede traer entonces su historial (`record.history`). */
  onOpenMemory?: (record: MemoryRecord, project: ContextProject) => void;
  /**
   * Corregir una memoria vigente (`memory_edit` con la revisión que se ve). Sin esta función la hoja no ofrece
   * corregir. Si rechaza, el motivo se enseña en el formulario y lo escrito no se pierde.
   */
  onEditMemory?: (record: MemoryRecord, project: ContextProject, change: MemoryCorrection) => Promise<void>;
  /** Retirar una memoria vigente (`memory_retire`): deja de recuperarse y conserva su historial. */
  onRetireMemory?: (record: MemoryRecord, project: ContextProject, reason: string) => Promise<void>;
  /** Una parte que no se pudo leer: se dice en su pestaña, y las demás siguen a la vista. */
  problems?: Partial<Record<ContextTab, { title: string; text: string }>>;
  /** Hoy, para fechas relativas. */
  now?: Date;
}

/** Lo que se corrige de una memoria y por qué. La clave, el tipo y el alcance no cambian. */
export interface MemoryCorrection { title: string; body: string; reason: string }

interface MemoryWrites {
  onEdit?: ContextSheetProps['onEditMemory'];
  onRetire?: ContextSheetProps['onRetireMemory'];
}

const FRESHNESS_TONE: Record<Freshness, StatusKey> = { current: 'done', changed: 'attention', missing: 'error', retired: 'paused' };
const OP_LABEL: Record<MemoryProposal['op'], string> = { add: 'Nueva', edit: 'Corrige', retire: 'Retira' };

/**
 * Hoja «Contexto»: lo que sabe cada proyecto (memoria), lo que sabe hacer (skills) y lo que tiene escrito y
 * ningún agente lee (documentos). Se abre desde Phantom, sobre la mesa atenuada, como `ReviewSheet`.
 *
 * @status alpha
 */
export function ContextSheet({
  data,
  isOpen,
  onClose,
  defaultProject = ALL,
  defaultTab = 'memory',
  onResolveProposal,
  onProposeDocument,
  onOpenAgentSettings,
  onOpenMemory,
  onEditMemory,
  onRetireMemory,
  problems,
  now = new Date(),
}: ContextSheetProps) {
  const [projectId, setProjectId] = useState(defaultProject);
  const [tab, setTab] = useState<ContextTab>(defaultTab);
  const [resolved, setResolved] = useState<Record<string, 'save' | 'discard'>>({});
  const [proposed, setProposed] = useState<ReadonlySet<string>>(new Set());

  const project = data.projects.find((item) => item.id === projectId);
  const name = project?.name ?? 'Todos los proyectos';
  const memories = useMemo(() => memoriesIn(data, projectId), [data, projectId]);
  const proposals = proposalsIn(data, projectId).filter(({ proposal }) => !resolved[proposal.id]);
  const docs = documentsIn(data, projectId);
  const skills = useMemo(() => skillsFor(data.skills, project?.id), [data.skills, project?.id]);
  const conflicts = useMemo(() => skillConflicts(skills), [skills]);
  const live = memories.filter(({ record }) => freshness(record) !== 'retired');
  const unread = docs.filter(({ doc }) => isUnread(doc));
  const drift = driftIn(data, projectId);
  const outdated = drift.filter(({ doc }) => needsUpdate(doc));
  const documentsLine = drift.length
    ? plural(outdated.length, 'documento por actualizar', 'documentos por actualizar')
    : docs.length ? plural(unread.length, 'documento que nadie lee', 'documentos que nadie lee') : 'documentos sin escanear';

  const resolve = (proposal: MemoryProposal, verdict: 'save' | 'discard') => {
    setResolved((current) => ({ ...current, [proposal.id]: verdict }));
    onResolveProposal?.(proposal, verdict);
  };

  const propose = (doc: ProjectDocument, owner: ContextProject) => {
    setProposed((current) => new Set([...current, `${owner.id}:${doc.path}`]));
    onProposeDocument?.(doc, owner);
  };

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !open && onClose()} isDismissable className={styles.overlay}>
      <Modal className={styles.sheet}>
        <AriaDialog className={styles.dialog} aria-label="Contexto">
          <nav className={styles.nav} aria-label="Proyectos">
            <Heading slot="title" level={2} className={styles.navtitle}>
              Contexto
            </Heading>
            <RowList
              aria-label="Proyectos"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[projectId]}
              onSelectionChange={(keys) => {
                const next = [...keys][0];
                if (next != null) setProjectId(String(next));
              }}
            >
              <RowSection aria-label="Conjunto">
                <RowItem id={ALL} icon="layers" textValue="Todos" meta={<span className={styles.count}>{data.projects.reduce((sum, item) => sum + projectSummary(item).memories, 0)}</span>}>
                  Todos
                </RowItem>
              </RowSection>
              <RowSection aria-label="Por proyecto">
                {data.projects.map((item) => {
                  const summary = projectSummary(item);
                  return (
                    <RowItem
                      key={item.id}
                      id={item.id}
                      textValue={item.name}
                      meta={
                        summary.attention || summary.proposals ? (
                          <Badge variant="dot" tone="attention" label={`${summary.memories} memorias; ${summary.attention + summary.proposals} por revisar`} />
                        ) : (
                          <span className={styles.count}>{summary.memories}</span>
                        )
                      }
                    >
                      <span className={styles.project}>
                        <ProjectMark tone={item.tone} size="sm" />
                        <span className={styles.ellipsis}>{item.name}</span>
                      </span>
                    </RowItem>
                  );
                })}
              </RowSection>
            </RowList>
          </nav>

          <section className={styles.main} aria-label={name}>
            <header className={styles.head}>
              <div className={styles.titleline}>
                {project && <ProjectMark tone={project.tone} />}
                <h2 className={styles.title}>{name}</h2>
                <IconButton icon="x" size="sm" className={styles.close} aria-label="Cerrar Contexto (Esc)" onPress={onClose} />
              </div>
              <p className={styles.summary}>
                {plural(live.length, 'memoria', 'memorias')} · {plural(skills.length, 'skill', 'skills')} · {documentsLine}
              </p>
            </header>

            <Tabs className={styles.tabs} selectedKey={tab} onSelectionChange={(key) => setTab(key as ContextTab)}>
              <TabList aria-label="Qué sabe el proyecto" className={styles.tablist}>
                <Tab id="memory" icon="database" count={proposals.length || undefined} countTone="attention">
                  Memoria
                </Tab>
                <Tab id="skills" icon="sparkles" count={conflicts.length || undefined} countTone="attention">
                  Skills
                </Tab>
                <Tab id="documents" icon="note" count={unread.length + outdated.length || undefined} countTone={outdated.length ? 'attention' : undefined}>
                  Documentos
                </Tab>
              </TabList>
              <TabPanel id="memory" className={styles.panel}>
                {problems?.memory && <Problem {...problems.memory} />}
                <MemoryPanel
                  onOpenMemory={onOpenMemory}
                  writes={{ onEdit: onEditMemory, onRetire: onRetireMemory }}
                  name={name}
                  all={!project}
                  memories={memories}
                  proposals={proposals.map((item) => item.proposal)}
                  projectOf={(proposal) => proposals.find((item) => item.proposal === proposal)?.project}
                  unreadDocs={unread.length}
                  onResolve={resolve}
                  onShowDocuments={() => setTab('documents')}
                  now={now}
                />
              </TabPanel>
              <TabPanel id="skills" className={styles.panel}>
                {problems?.skills && <Problem {...problems.skills} />}
                <SkillsPanel skills={skills} conflicts={conflicts} entries={data.skills} onOpenAgentSettings={onOpenAgentSettings} />
              </TabPanel>
              <TabPanel id="documents" className={styles.panel}>
                {problems?.documents && <Problem {...problems.documents} />}
                <DocumentsPanel docs={docs} drift={drift} all={!project} proposed={proposed} onPropose={propose} now={now} />
              </TabPanel>
            </Tabs>
          </section>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Una parte del contexto que no llegó: se dice arriba de su pestaña, sin tapar lo que sí se leyó. */
function Problem({ title, text }: { title: string; text: string }) {
  return (
    <div className={styles.problem}>
      <Notice tone="warning" title={title}>
        {text}
      </Notice>
    </div>
  );
}

/* ---------- Memoria ---------- */

interface MemoryPanelProps {
  name: string;
  all: boolean;
  memories: ScopedMemory[];
  proposals: MemoryProposal[];
  projectOf: (proposal: MemoryProposal) => ContextProject | undefined;
  unreadDocs: number;
  onResolve: (proposal: MemoryProposal, verdict: 'save' | 'discard') => void;
  onShowDocuments: () => void;
  onOpenMemory?: (record: MemoryRecord, project: ContextProject) => void;
  writes?: MemoryWrites;
  now: Date;
}

function MemoryPanel({ name, all, memories, proposals, projectOf, unreadDocs, onResolve, onShowDocuments, onOpenMemory, writes, now }: MemoryPanelProps) {
  const [kinds, setKinds] = useState<ReadonlySet<MemoryKind>>(new Set());
  const counts = kindCounts(memories);
  const groups = memoryGroups(memories, kinds);
  const shown = kinds.size ? proposals.filter((proposal) => kinds.has(proposal.kind)) : proposals;
  const toggle = (kind: MemoryKind, on: boolean) =>
    setKinds((current) => {
      const next = new Set(current);
      if (on) next.add(kind);
      else next.delete(kind);
      return next;
    });

  return (
    <div className={styles.stack}>
      {(memories.length > 0 || proposals.length > 0) && (
        <div className={styles.filters} role="group" aria-label="Filtrar por tipo">
          {MEMORY_KINDS.map((kind) => (
            <Tooltip key={kind} content={MEMORY_KIND_HINT[kind]}>
              <ToggleButton size="sm" variant="ghost" isSelected={kinds.has(kind)} onChange={(on) => toggle(kind, on)}>
                {MEMORY_KIND_LABEL[kind]}
                <span className={styles.count}>{counts[kind]}</span>
              </ToggleButton>
            </Tooltip>
          ))}
        </div>
      )}
      {shown.length > 0 && (
        <section className={styles.block} aria-labelledby="context-proposals">
          <h3 id="context-proposals" className={styles.blocktitle}>
            Por consolidar <span className={styles.count}>{shown.length}</span>
          </h3>
          <p className={styles.hint}>Lo que las sesiones proponen guardar al cerrar. Nada entra en la memoria sin tu sí.</p>
          <ul className={styles.cards}>
            {shown.map((proposal) => (
              <li key={proposal.id} className={styles.card}>
                <div className={styles.cardhead}>
                  <span className={styles.kind}>
                    {OP_LABEL[proposal.op]} · {MEMORY_KIND_LABEL[proposal.kind]}
                  </span>
                  {all && projectOf(proposal) && <ProjectTag project={projectOf(proposal)!} />}
                  <span className={styles.meta}>{shortDate(proposal.proposedAt, now)}</span>
                </div>
                <p className={styles.cardtitle}>{proposal.title}</p>
                <p className={styles.support}>{proposal.reason}</p>
                <dl className={styles.facts}>
                  <dt>De</dt>
                  <dd>{sourceLabel(proposal.from)}</dd>
                  <dt>Clave</dt>
                  <dd className={styles.mono}>{proposal.key}</dd>
                  {proposal.evidence.length > 0 && (
                    <>
                      <dt>Fuentes</dt>
                      <dd className={styles.mono}>{proposal.evidence.join(', ')}</dd>
                    </>
                  )}
                  {proposal.recall && (
                    <>
                      <dt>La recupera</dt>
                      <dd>{proposal.recall}</dd>
                    </>
                  )}
                </dl>
                <div className={styles.cardactions}>
                  <Button size="sm" variant="ghost" onPress={() => onResolve(proposal, 'discard')}>
                    Descartar
                  </Button>
                  <Button size="sm" variant="secondary" onPress={() => onResolve(proposal, 'save')}>
                    {proposal.op === 'retire' ? 'Retirar' : 'Guardar'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {memories.length === 0 ? (
        <EmptyState
          icon="database"
          title={all ? 'Ningún proyecto recuerda nada todavía' : `${name} no recuerda nada todavía`}
          actions={
            unreadDocs > 0 ? (
              <Button size="sm" variant="secondary" iconEnd="chevron-right" onPress={onShowDocuments}>
                Ver los documentos
              </Button>
            ) : undefined
          }
        >
          0 memorias. Lo que una sesión aprende se pierde al cerrarla
          {unreadDocs > 0 ? `, y lo que sabe este proyecto vive en ${plural(unreadDocs, 'documento', 'documentos')} que ningún agente lee.` : '.'}
        </EmptyState>
      ) : (
        <>
          {groups.length === 0 ? (
            <p className={styles.hint}>Ninguna entrada de ese tipo.</p>
          ) : (
            groups.map((group) =>
              group.folded ? (
                <Disclosure key={group.id} title={group.title} meta={group.items.length} headingLevel={3} inset="none">
                  <MemoryList items={group.items} all={all} now={now} onOpen={onOpenMemory} writes={writes} />
                </Disclosure>
              ) : (
                <section key={group.id} className={styles.block} aria-labelledby={`context-group-${group.id}`}>
                  <h3 id={`context-group-${group.id}`} className={styles.blocktitle}>
                    {group.title} <span className={styles.count}>{group.items.length}</span>
                  </h3>
                  <MemoryList items={group.items} all={all} now={now} onOpen={onOpenMemory} writes={writes} />
                </section>
              ),
            )
          )}
        </>
      )}
    </div>
  );
}

function MemoryList({ items, all, now, onOpen, writes }: { items: ScopedMemory[]; all: boolean; now: Date; onOpen?: (record: MemoryRecord, project: ContextProject) => void; writes?: MemoryWrites }) {
  return (
    <DisclosureGroup variant="divided" allowsMultipleExpanded>
      {items.map(({ project, record }) => {
        const state = freshness(record);
        const source = sourceOf(record);
        const changed = new Map((record.validity.changedEvidence ?? []).map((item) => [item.path, item.reason]));
        return (
          <Disclosure
            key={record.id}
            headingLevel={4}
            title={record.title}
            onExpandedChange={(open) => {
              if (open) onOpen?.(record, project);
            }}
            meta={
              <span className={styles.rowmeta}>
                {all && <ProjectMark tone={project.tone} size="sm" label={project.name} />}
                <span>{MEMORY_KIND_LABEL[record.kind]}</span>
                <span>{shortDate(record.updatedAt, now)}</span>
                {state !== 'current' && <StatusDot status={FRESHNESS_TONE[state]} aria-label={FRESHNESS_LABEL[state]} role="img" />}
              </span>
            }
          >
            {record.body && <p className={styles.body}>{record.body}</p>}
            <dl className={styles.facts}>
              <dt>Vigencia</dt>
              <dd>
                <span className={styles.state}>
                  <StatusDot status={FRESHNESS_TONE[state]} />
                  {FRESHNESS_LABEL[state]}
                </span>
                {record.expiresAt ? ` · caduca el ${shortDate(record.expiresAt, now)}` : ''}
              </dd>
              <dt>Clave</dt>
              <dd className={styles.mono}>{record.key}</dd>
              <dt>Aplica a</dt>
              <dd>
                <span className={styles.mono}>{record.scope === '.' ? 'todo el proyecto' : record.scope}</span>
                {record.space === 'workspace' ? ' · solo en el worktree que la escribió' : ''}
              </dd>
              <dt>Salió de</dt>
              <dd>{source ? sourceLabel(source) : <span className={styles.muted}>No consta: Phantom no guarda la tarea ni la sesión.</span>}</dd>
              {record.evidence.length > 0 && (
                <>
                  <dt>Fuentes</dt>
                  <dd>
                    <ul className={styles.plain}>
                      {record.evidence.map((item) => (
                        <li key={item.path} className={styles.mono}>
                          {item.path}
                          {changed.has(item.path) && <span className={styles.flag}>{changed.get(item.path) === 'hash_changed' ? ' · cambió' : ' · no está'}</span>}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </>
              )}
              <dt>Historial</dt>
              <dd>
                {record.history?.length ? (
                  <ol className={styles.history}>
                    {record.history.map((revision) => (
                      <li key={revision.revision}>
                        <span className={styles.meta}>
                          Rev. {revision.revision} · {shortDate(revision.at, now)}
                        </span>{' '}
                        {revision.reason === 'created' ? 'Creada.' : revision.reason}
                      </li>
                    ))}
                  </ol>
                ) : (
                  `Rev. ${record.revision}, creada el ${shortDate(record.createdAt, now)}.`
                )}
              </dd>
            </dl>
            {record.state === 'active' && (writes?.onEdit || writes?.onRetire) ? <MemoryEditor record={record} project={project} writes={writes} /> : null}
          </Disclosure>
        );
      })}
    </DisclosureGroup>
  );
}

/**
 * Corregir o retirar una memoria desde su entrada. Las dos escriben en Knowledge con la revisión que se está
 * viendo: piden un motivo (queda en el historial) y una confirmación antes de enviar. Si la escritura falla, el
 * motivo se dice aquí y lo escrito sigue en el formulario.
 */
function MemoryEditor({ record, project, writes }: { record: MemoryRecord; project: ContextProject; writes: MemoryWrites }) {
  const [mode, setMode] = useState<'edit' | 'retire'>();
  const [title, setTitle] = useState(record.title);
  const [body, setBody] = useState(record.body ?? '');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const start = (next: 'edit' | 'retire') => {
    setMode(next); setTitle(record.title); setBody(record.body ?? ''); setReason(''); setConfirming(false); setError(undefined);
  };
  if (!mode) {
    return (
      <div className={styles.cardactions}>
        {writes.onRetire && (
          <Button size="sm" variant="ghost" onPress={() => start('retire')}>
            Retirar…
          </Button>
        )}
        {/* Sin el texto de la memoria no hay qué corregir: se sobrescribiría con un cuerpo vacío. */}
        {writes.onEdit && record.body !== undefined && (
          <Button size="sm" variant="secondary" onPress={() => start('edit')}>
            Corregir…
          </Button>
        )}
      </div>
    );
  }

  const editing = mode === 'edit';
  const changed = title.trim() !== record.title || body.trim() !== (record.body ?? '').trim();
  const missing = !reason.trim() ? 'Escribe el motivo: queda en el historial.' : editing && (!title.trim() || !body.trim()) ? 'El título y el texto no pueden quedar vacíos.' : editing && !changed ? 'No has cambiado nada.' : undefined;
  const send = () => {
    setBusy(true); setError(undefined);
    const work = editing ? writes.onEdit!(record, project, { title: title.trim(), body: body.trim(), reason: reason.trim() }) : writes.onRetire!(record, project, reason.trim());
    work.then(
      () => { setBusy(false); setMode(undefined); },
      (cause: unknown) => { setBusy(false); setConfirming(false); setError(cause instanceof Error ? cause.message : String(cause)); },
    );
  };

  return (
    <form className={styles.editor} aria-label={editing ? `Corregir «${record.title}»` : `Retirar «${record.title}»`} onSubmit={(event) => { event.preventDefault(); if (!missing) setConfirming(true); }}>
      {editing && (
        <>
          <TextField label="Título" value={title} onChange={setTitle} isDisabled={busy || confirming} maxLength={200} />
          <TextArea label="Texto" value={body} onChange={setBody} isDisabled={busy || confirming} rows={5} autoResize maxLength={6000} />
        </>
      )}
      <TextField
        label={editing ? 'Motivo de la corrección' : 'Motivo para retirarla'}
        description="Obligatorio. Se guarda en el historial de la memoria."
        value={reason}
        onChange={setReason}
        isDisabled={busy || confirming}
        maxLength={2000}
      />
      {error && (
        <Notice tone="danger" title={editing ? 'No se guardó la corrección' : 'No se retiró la memoria'}>
          {error}
        </Notice>
      )}
      {confirming ? (
        <Notice
          tone="warning"
          title={editing ? `¿Guardar la corrección como revisión ${record.revision + 1}?` : `¿Retirar esta memoria (rev. ${record.revision})?`}
          actions={
            <>
              <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => setConfirming(false)}>
                Volver
              </Button>
              <Button size="sm" variant={editing ? 'primary' : 'danger'} isDisabled={busy} onPress={send}>
                {busy ? 'Enviando…' : editing ? 'Sí, guardar' : 'Sí, retirar'}
              </Button>
            </>
          }
        >
          {editing
            ? 'La revisión anterior queda en el historial. Sus fuentes se vuelven a observar con el contenido que tienen ahora.'
            : 'Los agentes dejan de recuperarla. Su historial se conserva y no se reactiva sola.'}
        </Notice>
      ) : (
        <div className={styles.cardactions}>
          <span className={styles.meta}>{missing ?? `Sobre la revisión ${record.revision}.`}</span>
          <Button size="sm" variant="ghost" onPress={() => setMode(undefined)}>
            Cancelar
          </Button>
          <Button size="sm" variant="secondary" type="submit" isDisabled={missing !== undefined}>
            {editing ? 'Guardar corrección' : 'Retirar'}
          </Button>
        </div>
      )}
    </form>
  );
}

function ProjectTag({ project }: { project: ContextProject }) {
  return (
    <span className={styles.tag}>
      <ProjectMark tone={project.tone} size="sm" />
      {project.name}
    </span>
  );
}

/* ---------- Skills ---------- */

interface SkillsPanelProps {
  skills: SkillEntry[];
  conflicts: SkillConflict[];
  entries: SkillEntry[];
  onOpenAgentSettings?: () => void;
}

function SkillsPanel({ skills, conflicts, entries, onOpenAgentSettings }: SkillsPanelProps) {
  return (
    <div className={styles.stack}>
      {conflicts.length > 0 && (
        <Notice tone="warning" title={plural(conflicts.length, 'conflicto entre orígenes', 'conflictos entre orígenes')}>
          <ul className={styles.plain}>
            {conflicts.map((conflict) => (
              <li key={`${conflict.kind}:${conflict.subject}`}>
                <strong>{SKILL_CONFLICT_LABEL[conflict.kind]}</strong> · <span className={styles.mono}>{conflict.subject}</span>: {conflict.text}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {skillsByOrigin(skills).map((group) => (
        <section key={group.origin} className={styles.block} aria-labelledby={`context-origin-${group.origin}`}>
          <h3 id={`context-origin-${group.origin}`} className={styles.blocktitle}>
            {SKILL_ORIGIN_LABEL[group.origin]} <span className={styles.count}>{group.entries.length}</span>
          </h3>
          <p className={styles.hint}>{SKILL_ORIGIN_HINT[group.origin]}</p>
          <ul className={styles.table}>
            {group.entries.map((entry) => (
              <SkillRow key={`${entry.origin}:${entry.project ?? ''}:${entry.id}`} entry={entry} conflicts={conflictsOf(entry, conflicts)} entries={entries} />
            ))}
          </ul>
        </section>
      ))}
      {onOpenAgentSettings && (
        <p className={styles.hint}>
          Se ven aquí; se activan y se retiran en{' '}
          <Button size="sm" variant="ghost" iconEnd="chevron-right" onPress={onOpenAgentSettings}>
            Ajustes › Agentes
          </Button>
        </p>
      )}
    </div>
  );
}

function SkillRow({ entry, conflicts, entries }: { entry: SkillEntry; conflicts: SkillConflict[]; entries: SkillEntry[] }) {
  const version = publishedVersion(entry, entries);
  let state: ReactNode;
  if (entry.state === 'published') state = 'Publicada';
  else if (entry.origin === 'claude') state = 'Instalada';
  else if (!entry.version) state = 'Por MCP';
  else if (!version) state = <span className={styles.flag}>Sin publicar</span>;
  else if (version !== entry.version) state = <span className={styles.flag}>Publicada {version}</span>;
  else state = 'Publicada';

  return (
    <li className={styles.skill}>
      <div className={styles.skillname}>
        <span className={styles.mono}>{entry.id}</span>
        {entry.project && <span className={styles.meta}>{entry.project}</span>}
        {entry.bundle && <span className={styles.meta}>{plural(entry.bundle.count, 'skill', 'skills')}</span>}
      </div>
      <p className={styles.support}>{entry.description}</p>
      <div className={styles.skillmeta}>
        <span className={styles.mono}>{entry.version ?? 'sin versión'}</span>
        <span>{state}</span>
      </div>
      {entry.actions.length > 0 && (
        <p className={styles.actions} aria-label="Acciones">
          {entry.actions.map((action) => (
            <code key={action} className={styles.action}>
              {action}
            </code>
          ))}
        </p>
      )}
      {conflicts.length > 0 && (
        <p className={styles.conflict}>
          <StatusDot status="attention" />
          {conflicts.map((conflict) => SKILL_CONFLICT_LABEL[conflict.kind]).join(' · ')}
        </p>
      )}
    </li>
  );
}

/* ---------- Documentos ---------- */

interface DocumentsPanelProps {
  docs: { project: ContextProject; doc: ProjectDocument }[];
  drift: { project: ContextProject; doc: DocumentDrift }[];
  all: boolean;
  proposed: ReadonlySet<string>;
  onPropose: (doc: ProjectDocument, project: ContextProject) => void;
  now: Date;
}

function DocumentsPanel({ docs, drift, all, proposed, onPropose, now }: DocumentsPanelProps) {
  if (docs.length === 0 && drift.length === 0) {
    return (
      <EmptyState icon="note" title="Sin documentos escaneados">
        Phantom aún no ha leído los .md de este proyecto. Se listan al abrirlo por primera vez.
      </EmptyState>
    );
  }
  if (docs.length === 0) return <DriftList drift={drift} all={all} />;
  return (
    <div className={styles.stack}>
      {drift.length > 0 && <DriftList drift={drift} all={all} />}
      <p className={styles.hint}>
        Ningún agente lee un .md por su cuenta: lo que vale tiene que pasar a memoria o a una skill. Cada uno trae su propuesta; «Proponer» se la encarga a una sesión.
      </p>
      <ul className={styles.cards}>
        {docs.map(({ project, doc }) => {
          const key = `${project.id}:${doc.path}`;
          const sent = proposed.has(key);
          const target = doc.proposal.to;
          return (
            <li key={key} className={styles.card}>
              <div className={styles.cardhead}>
                <span className={styles.mono}>{doc.path}</span>
                {all && <ProjectTag project={project} />}
                <span className={styles.meta}>
                  {doc.lines} líneas · {shortDate(`${doc.updated}T12:00:00Z`, now)}
                </span>
              </div>
              <p className={styles.cardtitle}>{doc.title}</p>
              <p className={styles.kind}>
                {DOCUMENT_TARGET_LABEL[target]}
                {target === 'memory' && doc.proposal.kind ? ` · ${MEMORY_KIND_LABEL[doc.proposal.kind]}` : ''}
                {target === 'skill' && doc.proposal.skill ? ` · ${doc.proposal.skill}` : ''}
              </p>
              <p className={styles.support}>{doc.proposal.what}</p>
              <div className={styles.cardactions}>
                <span className={styles.meta}>{isUnread(doc) ? 'Nadie lo lee' : `Lo lee ${doc.readBy.join(', ')}`}</span>
                {target !== 'stay' &&
                  (sent ? (
                    <span className={styles.state}>
                      <StatusDot status="working" live />
                      Propuesta pedida
                    </span>
                  ) : (
                    <Button size="sm" variant="secondary" onPress={() => onPropose(doc, project)}>
                      Proponer
                    </Button>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Documentos con `sources:`: arriba los que quedaron viejos y por qué; plegados, los que siguen al día. */
function DriftList({ drift, all }: { drift: { project: ContextProject; doc: DocumentDrift }[]; all: boolean }) {
  const outdated = drift.filter(({ doc }) => needsUpdate(doc));
  const current = drift.filter(({ doc }) => !needsUpdate(doc));
  const row = ({ project, doc }: { project: ContextProject; doc: DocumentDrift }) => (
    <li key={`${project.id}:${doc.path}`} className={styles.card}>
      <div className={styles.cardhead}>
        <span className={styles.mono}>{doc.path}</span>
        {all && <ProjectTag project={project} />}
        <span className={styles.state}>
          <StatusDot status={doc.status === 'current' ? 'done' : doc.status === 'stale' ? 'attention' : 'error'} />
          {DRIFT_LABEL[doc.status]}
        </span>
      </div>
      <p className={styles.support}>{driftReason(doc)}</p>
      {needsUpdate(doc) && (
        <ul className={styles.plain}>
          {doc.commits?.map((commit) => (
            <li key={commit.hash}>
              <span className={styles.mono}>{commit.hash}</span> {commit.subject}
            </li>
          ))}
          {doc.uncommitted?.map((path) => (
            <li key={`dirty:${path}`} className={styles.mono}>
              {path}
              <span className={styles.flag}> · sin commit</span>
            </li>
          ))}
          {doc.missing?.map((path) => (
            <li key={`missing:${path}`} className={styles.mono}>
              {path}
              <span className={styles.flag}> · no está</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
  return (
    <div className={styles.stack}>
      <section className={styles.block} aria-labelledby="context-drift">
        <h3 id="context-drift" className={styles.blocktitle}>
          Por actualizar <span className={styles.count}>{outdated.length}</span>
        </h3>
        <p className={styles.hint}>Documentos que declaran qué código describen (`sources:`). Quedan viejos cuando ese código cambia después de su última edición.</p>
        {outdated.length ? <ul className={styles.cards}>{outdated.map(row)}</ul> : <p className={styles.hint}>Toda la documentación con fuentes está al día.</p>}
      </section>
      {current.length > 0 && (
        <Disclosure title="Al día" meta={current.length} headingLevel={3} inset="none">
          <ul className={styles.cards}>{current.map(row)}</ul>
        </Disclosure>
      )}
    </div>
  );
}
