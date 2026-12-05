import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon/Icon';
import { Status } from '../../components/Status/Status';
import {
  LANE_HINT,
  LANE_WORD,
  STATUS_TONE,
  STATUS_WORD,
  childSummary,
  clock,
  formatDuration,
  modelWord,
  shortId,
  taskSheet,
  type CheckRow,
  type Meter,
  type TaskRecord,
  type TaskSheetModel,
} from './model';
import * as styles from './TaskSheet.css';

type Level = 1 | 2;

export interface TaskDocumentProps {
  task: TaskRecord;
  /** 1 en el `.html` exportado (es la página), 2 dentro de la hoja (el diálogo ya lleva su título). */
  level?: Level;
  /** Se pinta en «Cambios»: en la mesa, el botón que abre la hoja de revisión. */
  reviewAction?: ReactNode;
  /** Junto a cada comando de «Cómo destrabarla»: en la mesa, el botón de copiar. */
  commandAction?: (command: string) => ReactNode;
  /** El id del título, para `aria-labelledby`. */
  titleId?: string;
}

/** Clase de cada nivel de título; h4 no tiene estilo propio. */
const HEADING = { 1: styles.h1, 2: styles.h2, 3: styles.h3, 4: undefined } as const;

function H({ level, children, id }: { level: 1 | 2 | 3 | 4; children: ReactNode; id?: string }) {
  const Tag = `h${level}` as const;
  return (
    <Tag id={id} className={HEADING[level]}>
      {children}
    </Tag>
  );
}

function Section({ title, level, children, id }: { title: string; level: Level; children: ReactNode; id: string }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <H level={(level + 1) as 2 | 3} id={id}>
        {title}
      </H>
      {children}
    </section>
  );
}

function Bar({ meter }: { meter: Meter }) {
  return (
    <span className={styles.gauge} aria-hidden="true">
      <span className={styles.gaugefill} data-over={meter.over || undefined} style={{ inlineSize: `${Math.max(meter.ratio * 100, 1.5)}%` }} />
    </span>
  );
}

function Meters({ meters }: { meters: Meter[] }) {
  return (
    <dl className={styles.meters}>
      {meters.map((meter) => (
        <div key={meter.label} className={styles.meter}>
          <dt className={styles.label}>{meter.label}</dt>
          <dd className={styles.metervalue}>
            <Bar meter={meter} />
            <span className={styles.metertext}>
              {meter.text}
              <span className={styles.percent}> · {Math.round((meter.used / Math.max(1, meter.max)) * 100)} %</span>
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const CHECK_WORD = { passed: 'Pasó', failed: 'Falló', pending: 'Sin correr' } as const;

function CheckState({ row }: { row: CheckRow }) {
  return (
    <span className={styles.checkstate} data-state={row.state}>
      <Icon name={row.state === 'passed' ? 'check' : row.state === 'failed' ? 'error' : 'clock'} size="sm" />
      {CHECK_WORD[row.state]}
    </span>
  );
}

const BASE_WORD = { passed: 'Pasaba', failed: 'Ya fallaba', new: 'Nuevo', unknown: '—' } as const;

function ChecksTable({ rows, caption }: { rows: CheckRow[]; caption: string }) {
  if (!rows.length) return <p className={styles.muted}>Sin checks en el contrato.</p>;
  return (
    <div className={styles.tablewrap}>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Resultado</th>
            <th scope="col" className={styles.num}>
              Duración
            </th>
            <th scope="col">En la base</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <th scope="row">
                <span className={styles.checkname}>{row.name}</span>
                <code className={styles.command}>{row.command}</code>
              </th>
              <td>
                <CheckState row={row} />
                <span className={styles.detail}>
                  {row.detail}
                  {row.repairedIn ? ` · pasó en la ronda ${row.repairedIn}` : ''}
                </span>
              </td>
              <td className={styles.num}>{row.durationMs != null ? formatDuration(row.durationMs) : '—'}</td>
              <td>
                <span className={styles.base} data-base={row.base}>
                  {row.base === 'failed' ? <Icon name="warning" size="sm" /> : null}
                  {BASE_WORD[row.base]}
                </span>
                {row.baseDetail && row.base !== 'passed' ? <span className={styles.detail}>{row.baseDetail}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Files({ files, untouched }: { files: string[]; untouched?: Set<string> }) {
  return (
    <ul className={styles.files}>
      {files.map((file) => (
        <li key={file} className={styles.file} data-untouched={untouched?.has(file) || undefined}>
          <span className={styles.filedir}>{file.slice(0, file.lastIndexOf('/') + 1)}</span>
          <span className={styles.filename}>{file.slice(file.lastIndexOf('/') + 1)}</span>
          {untouched?.has(file) ? <span className={styles.filenote}>sin tocar</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** La mini ficha de un hijo: una línea que se despliega en lo esencial de su ficha. */
function ChildCard({ child }: { child: TaskRecord }) {
  const summary = childSummary(child);
  const sheet = taskSheet(child);
  return (
    <details className={styles.child}>
      <summary className={styles.childhead}>
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
        <Status status={STATUS_TONE[summary.status]}>{STATUS_WORD[summary.status]}</Status>
        <span className={styles.childkey}>{summary.key}</span>
        <span className={styles.childmeta}>
          {summary.startedAt ? `${clock(summary.startedAt)} · ` : ''}
          {summary.durationMs != null ? `${formatDuration(summary.durationMs)} · ` : ''}
          {summary.tokens ? `${summary.tokens.text} tokens · ` : ''}
          checks {summary.checks.passed}/{summary.checks.total}
          {summary.rounds > 1 ? ` · ${summary.rounds} rondas` : ''}
        </span>
      </summary>
      <div className={styles.childbody}>
        <p className={styles.goal}>{summary.goal}</p>
        <p className={styles.facts}>
          {modelWord(summary.model)}
          {summary.dependencies.length ? ` · después de ${summary.dependencies.join(', ')}` : ''} · {summary.scope.length}{' '}
          {summary.scope.length === 1 ? 'archivo' : 'archivos'} de alcance
        </p>
        {sheet.meters.length ? <Meters meters={sheet.meters} /> : null}
        <ChecksTable rows={sheet.checks} caption={`Checks de ${summary.key}`} />
        {summary.changed.length ? (
          <>
            <p className={styles.label}>Cambió</p>
            <Files files={summary.changed} />
          </>
        ) : null}
      </div>
    </details>
  );
}

/**
 * La ficha como documento: el contenido común de la hoja de la mesa y del `.html` exportado. Estática: lo
 * plegable va en `<details>`, así el `.html` funciona sin scripts.
 *
 * @status alpha
 */
export function TaskDocument({ task, level = 1, reviewAction, commandAction, titleId = 'task-title' }: TaskDocumentProps) {
  const m: TaskSheetModel = taskSheet(task);
  const untouched = new Set(m.scopeDiff.untouched);
  const sub = (level + 1) as 2 | 3;
  const changed = m.changes.reduce((sum, group) => sum + group.files.length, 0);

  return (
    <article className={styles.doc} aria-labelledby={titleId}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>
          {m.kind === 'card' ? 'Card' : 'Tarea'} · <span className={styles.mono}>{shortId(m.id)}</span>
        </p>
        <H level={level} id={titleId}>
          {m.title}
        </H>
        <p className={styles.stateline}>
          <Status status={m.tone} live={m.tone === 'working'}>
            {m.word}
          </Status>
          {m.blocker ? <span className={styles.reason}>{m.blocker.reason}</span> : task.reason ? <span className={styles.reason}>{task.reason}</span> : null}
        </p>
        <dl className={styles.facts2}>
          <div>
            <dt className={styles.label}>Carril</dt>
            <dd>
              {LANE_WORD[m.lane]} <span className={styles.muted}>· {LANE_HINT[m.lane]}</span>
            </dd>
          </div>
          <div>
            <dt className={styles.label}>Modelo</dt>
            <dd>{modelWord(m.model)}</dd>
          </div>
          <div>
            <dt className={styles.label}>Corrió</dt>
            <dd>
              {m.startedAt ? `${clock(m.startedAt)}${m.endedAt ? `–${clock(m.endedAt)}` : ''}` : 'Sin empezar'}
              {m.startedAt ? <span className={styles.muted}> · {new Date(m.startedAt).toLocaleDateString('es', { day: 'numeric', month: 'short' })}</span> : null}
            </dd>
          </div>
        </dl>
      </header>

      {m.blocker ? (
        <section className={styles.blocker} aria-labelledby={`${titleId}-blocker`}>
          <H level={sub} id={`${titleId}-blocker`}>
            Cómo destrabarla
          </H>
          {m.blocker.cause ? <p className={styles.cause}>{m.blocker.cause}.</p> : null}
          {m.blocker.failingBefore.length ? (
            <p className={styles.before}>
              <Icon name="warning" size="sm" className={styles.warnicon} />
              <span>
                {m.blocker.failingBefore.map((row) => `«${row.name}»`).join(', ')} ya {m.blocker.failingBefore.length === 1 ? 'fallaba' : 'fallaban'} en la base (
                {m.blocker.failingBefore.map((row) => row.baseDetail).join('; ')}): el fallo no es de esta tarea. Arregla el check o sácalo del contrato antes de reintentar.
              </span>
            </p>
          ) : null}
          {m.blocker.failing.length ? (
            <p className={styles.cause}>Fallan: {m.blocker.failing.map((row) => `«${row.name}» (${row.detail})`).join(', ')}.</p>
          ) : null}
          {m.blocker.steps.length ? (
            <ol className={styles.steps}>
              {m.blocker.steps.map((step) => (
                <li key={`${step.text}${step.command ?? ''}`} className={styles.step}>
                  <span>{step.text}</span>
                  {step.command ? (
                    <span className={styles.commandline}>
                      <code className={styles.code}>{step.command}</code>
                      {commandAction?.(step.command)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}

      <Section title="Objetivo" level={level} id={`${titleId}-goal`}>
        {m.why ? <p className={styles.why}>{m.why}</p> : null}
        <details className={styles.more}>
          <summary className={styles.moresummary}>
            <Icon name="chevron-right" size="sm" className={styles.chevron} />
            Objetivo completo del contrato
          </summary>
          <p className={styles.goal}>{m.goal}</p>
        </details>
      </Section>

      <Section title="Presupuesto" level={level} id={`${titleId}-budget`}>
        {m.meters.length ? <Meters meters={m.meters} /> : <p className={styles.muted}>Sin intento todavía.</p>}
      </Section>

      <Section title="Checks" level={level} id={`${titleId}-checks`}>
        <ChecksTable rows={m.checks} caption="Checks del contrato: resultado de la última verificación y estado en la base" />
      </Section>

      {m.phases.length ? (
        <Section title="Fases" level={level} id={`${titleId}-phases`}>
          <ol className={styles.timeline}>
            {m.phases.map((phase, index) => (
              <li key={`${phase.name}-${index}`} className={styles.phase} data-status={phase.status}>
                <span className={styles.phasetime}>{phase.at}</span>
                <span className={styles.phasetitle}>{phase.title}</span>
                <span className={styles.phasedur}>{phase.durationMs != null ? formatDuration(phase.durationMs) : 'en curso'}</span>
                {phase.children?.length ? (
                  <div className={styles.children}>
                    {phase.children.map((child) => (
                      <ChildCard key={child.id} child={child} />
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {m.judge ? (
        <Section title="Juez" level={level} id={`${titleId}-judge`}>
          <p className={styles.stateline}>
            <Status status={m.judge.passed ? 'done' : 'error'}>{m.judge.passed ? 'A favor' : 'En contra'}</Status>
            <span className={styles.muted}>{modelWord(m.judge.model)}</span>
          </p>
          {m.judge.summary ? <p className={styles.why}>{m.judge.summary}</p> : null}
          <ul className={styles.verdicts}>
            {m.judge.rows.map((row) => (
              <li key={row.id}>
                <details className={styles.more}>
                  <summary className={styles.moresummary}>
                    <Icon name="chevron-right" size="sm" className={styles.chevron} />
                    <span className={styles.checkstate} data-state={row.status === 'met' ? 'passed' : 'failed'}>
                      <Icon name={row.status === 'met' ? 'check' : 'error'} size="sm" />
                      {row.label}
                    </span>
                    {row.text ? <span className={styles.verdicttext}>{row.text}</span> : null}
                  </summary>
                  <p className={styles.goal}>{row.evidence}</p>
                </details>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Cambios" level={level} id={`${titleId}-changes`}>
        <div className={styles.changeshead}>
          <p className={styles.muted}>
            {changed
              ? `${changed} ${changed === 1 ? 'archivo' : 'archivos'}${m.changes.some((group) => group.isolated) ? ', aislados en cada hijo: no entraron en el conjunto' : ''}.`
              : 'Sin cambios entregados.'}
          </p>
          {changed ? reviewAction : null}
        </div>
        {m.changes.map((group) =>
          group.key && changed > 12 ? (
            <details key={group.key} className={styles.more}>
              <summary className={styles.moresummary}>
                <Icon name="chevron-right" size="sm" className={styles.chevron} />
                <span className={styles.childkey}>{group.key}</span> · {group.files.length} {group.files.length === 1 ? 'archivo' : 'archivos'}
              </summary>
              <Files files={group.files} />
            </details>
          ) : (
            <div key={group.key ?? 'all'} className={styles.changegroup}>
              {group.key ? <p className={styles.label}>{group.key}</p> : null}
              <Files files={group.files} />
            </div>
          ),
        )}
        {m.summary ? (
          <details className={styles.more}>
            <summary className={styles.moresummary}>
              <Icon name="chevron-right" size="sm" className={styles.chevron} />
              Lo que contó el ejecutor
            </summary>
            <p className={styles.goal}>{m.summary}</p>
          </details>
        ) : null}
      </Section>

      <Section title="Alcance" level={level} id={`${titleId}-scope`}>
        <p className={styles.muted}>
          {m.scope.length} {m.scope.length === 1 ? 'archivo' : 'archivos'} que podía tocar
          {untouched.size ? `; ${untouched.size} sin tocar` : ''}
          {m.scopeDiff.outside.length ? `; ${m.scopeDiff.outside.length} tocados fuera` : ''}.
        </p>
        <details className={styles.more} open={m.scope.length <= 8}>
          <summary className={styles.moresummary}>
            <Icon name="chevron-right" size="sm" className={styles.chevron} />
            Archivos del alcance
          </summary>
          <Files files={m.scope} untouched={untouched} />
        </details>
      </Section>

      <Section title="Para la memoria" level={level} id={`${titleId}-findings`}>
        {m.findings.length ? (
          <>
            <p className={styles.muted}>Lo que esta tarea enseña, sacado de sus datos. No se guarda solo: se propone.</p>
            <ul className={styles.findings}>
              {m.findings.map((finding) => (
                <li key={finding.id} className={styles.finding}>
                  <span className={styles.kind} data-kind={finding.kind}>
                    {finding.kind === 'rule' ? 'Regla' : 'Dato'}
                  </span>
                  <span>
                    {finding.text} <span className={styles.source}>{finding.source}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className={styles.muted}>Nada nuevo que recordar.</p>
        )}
      </Section>
    </article>
  );
}
