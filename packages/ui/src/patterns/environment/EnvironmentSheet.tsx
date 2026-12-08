import { useEffect, useRef, useState } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { ConfirmDialog } from '../../components/Dialog/Dialog';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { IconButton } from '../../components/IconButton/IconButton';
import { Notice } from '../../components/Notice/Notice';
import { RowItem, RowList, RowSection } from '../../components/Row/Row';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { Spinner } from '../../components/Spinner/Spinner';
import { StatusDot } from '../../components/Status/Status';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../internal/cx';
import * as shell from '../../internal/sheet.css';
import { plural } from '../mesa/format';
import {
  ALL_PROJECTS,
  ENV_ACTION_LABEL,
  PORT_HEALTH,
  PORT_SOURCE_LABEL,
  hasLogs,
  needsConfirm,
  orderedProjects,
  projectCounts,
  serviceActions,
  serviceKey,
  serviceStatus,
  shownProjects,
  totals,
  withoutCompose,
  type EnvAction,
  type EnvLoad,
  type EnvLogs,
  type EnvPort,
  type EnvProject,
  type EnvService,
} from './model';
import * as styles from './Environment.css';

export interface EnvironmentSheetProps {
  /** La lectura del entorno: cargando, lista o el motivo por el que no se pudo leer. */
  load: EnvLoad;
  isOpen: boolean;
  onClose: () => void;
  /** Vuelve a leer. Sin él no hay «Actualizar» ni «Reintentar». */
  onRefresh?: () => void;
  /**
   * Inicia, detiene o reinicia un servicio. La promesa termina cuando el host contesta (y la lectura nueva
   * ya viene en `load`); si rechaza, la hoja enseña el motivo. Sin él, la hoja solo lee: no ofrece acciones.
   */
  onAction?: (project: EnvProject, service: EnvService, action: EnvAction) => Promise<void>;
  /** Últimas líneas del registro de un servicio. Sin él no se ofrece «Registro». */
  onLogs?: (project: EnvProject, service: EnvService) => Promise<string>;
  /** Abre una dirección como navegador en el lienzo. */
  onOpenInCanvas?: (url: string, title: string) => void;
  /** Abre una dirección en el navegador del sistema. */
  onOpenExternal?: (url: string) => void;
  /** Proyecto con el que abre. Por defecto, el abierto en la mesa; `all` para «Todos». */
  defaultProject?: string;
}

const ACTION_ICON = { start: 'play', stop: 'stop', restart: 'refresh' } as const;

/**
 * Hoja «Entorno»: los servicios Docker Compose de cada proyecto, con su estado, sus direcciones, su registro
 * y lo que se puede pedir (iniciar, detener, reiniciar). Se abre desde la barra superior, sobre la mesa
 * atenuada. Actuar sobre un servicio de otro proyecto pide confirmación.
 *
 * @status alpha
 */
export function EnvironmentSheet({ load, isOpen, onClose, onRefresh, onAction, onLogs, onOpenInCanvas, onOpenExternal, defaultProject }: EnvironmentSheetProps) {
  const [chosen, setChosen] = useState<string | undefined>(defaultProject);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ project: EnvProject; service: EnvService; action: EnvAction } | null>(null);
  const [logs, setLogs] = useState<{ key: string; logs: EnvLogs } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const projects = load.state === 'ready' ? orderedProjects(load.snapshot.projects) : [];
  const current = projects.find((project) => project.current);
  const selected = chosen != null && (chosen === ALL_PROJECTS || projects.some((project) => project.id === chosen)) ? chosen : (current?.id ?? ALL_PROJECTS);
  const single = projects.find((project) => project.id === selected);
  const shown = shownProjects(projects, selected);
  const count = single ? projectCounts(single) : totals(projects);
  const title = single ? single.name : 'Todos los proyectos';
  const refreshing = load.state === 'loading' || (load.state === 'ready' && load.refreshing === true);

  const run = (project: EnvProject, service: EnvService, action: EnvAction) => {
    if (!onAction) return;
    const key = serviceKey(project.id, service.name);
    setBusy(key);
    setFailure(null);
    onAction(project, service, action)
      .catch((error: unknown) => alive.current && setFailure(`${ENV_ACTION_LABEL[action]} ${service.name} en ${project.name}: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => alive.current && setBusy(null));
  };

  const request = (project: EnvProject, service: EnvService, action: EnvAction) => {
    if (needsConfirm(project)) setAsking({ project, service, action });
    else run(project, service, action);
  };

  const readLogs = (project: EnvProject, service: EnvService) => {
    if (!onLogs) return;
    const key = serviceKey(project.id, service.name);
    setLogs({ key, logs: { state: 'loading' } });
    const settle = (next: EnvLogs) => alive.current && setLogs((now) => (now?.key === key ? { key, logs: next } : now));
    onLogs(project, service).then(
      (text) => settle({ state: 'ready', text }),
      (error: unknown) => settle({ state: 'error', message: error instanceof Error ? error.message : String(error) }),
    );
  };

  const section = (project: EnvProject) => (
    <ProjectBlock
      key={project.id}
      project={project}
      titled={!single}
      busy={busy}
      locked={busy != null || refreshing}
      logs={logs}
      ports={project.current && load.state === 'ready' ? { items: load.snapshot.ports, note: load.snapshot.portsNote } : undefined}
      onAction={onAction ? request : undefined}
      onLogs={onLogs ? readLogs : undefined}
      onCloseLogs={() => setLogs(null)}
      onOpenInCanvas={onOpenInCanvas}
      onOpenExternal={onOpenExternal}
    />
  );

  const loose = selected === ALL_PROJECTS ? withoutCompose(projects) : [];

  return (
    <>
    <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !open && onClose()} isDismissable className={shell.overlay} data-keys="sheet">
      <Modal className={cx(shell.sheet, styles.sheet)}>
        <AriaDialog className={styles.dialog} aria-label="Entorno">
          <nav className={shell.nav} aria-label="Proyectos">
            <Heading slot="title" level={2} className={shell.navtitle}>
              Entorno
            </Heading>
            <RowList
              aria-label="Proyectos"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[selected]}
              onSelectionChange={(keys) => {
                const next = [...keys][0];
                if (next != null) setChosen(String(next));
              }}
            >
              <RowSection aria-label="Conjunto">
                <RowItem id={ALL_PROJECTS} icon="layers" textValue="Todos los proyectos" meta={projects.length ? <span className={shell.micro}>{totals(projects).running}</span> : undefined}>
                  Todos
                </RowItem>
              </RowSection>
              <RowSection aria-label="Por proyecto">
                {projects.map((project) => {
                  const counts = projectCounts(project);
                  return (
                    <RowItem
                      key={project.id}
                      id={project.id}
                      icon="folder"
                      textValue={project.name}
                      meta={
                        project.error ? (
                          <Badge variant="dot" tone="attention" label="No se pudo consultar" />
                        ) : project.compose ? (
                          <span className={shell.micro} aria-label={`${plural(counts.running, 'servicio en marcha', 'servicios en marcha')} de ${counts.services}`}>
                            {counts.running}/{counts.services}
                          </span>
                        ) : undefined
                      }
                    >
                      <span className={styles.project}>
                        <span className={shell.ellipsis}>{project.name}</span>
                        {project.current && <span className={shell.micro}>abierto</span>}
                      </span>
                    </RowItem>
                  );
                })}
              </RowSection>
            </RowList>
          </nav>

          <section className={shell.main} aria-label={title}>
            <header className={shell.head}>
              <div className={shell.titleline}>
                <h2 className={shell.title}>{title}</h2>
                {refreshing && load.state === 'ready' ? <Spinner size="sm" label="Actualizando" /> : null}
                {onRefresh && (
                  <Tooltip content="Actualizar">
                    <IconButton icon="refresh" size="sm" aria-label="Actualizar" isDisabled={refreshing || busy != null} onPress={onRefresh} />
                  </Tooltip>
                )}
                <IconButton icon="x" size="sm" aria-label="Cerrar Entorno (Esc)" onPress={onClose} />
              </div>
              <p className={shell.summary}>
                {load.state === 'ready' && single && !single.compose && !single.error
                  ? 'Sin archivo Compose'
                  : load.state === 'ready'
                  ? `${plural(count.running, 'servicio en marcha', 'servicios en marcha')} de ${count.services}${single ? '' : ` · ${plural(projects.length, 'proyecto', 'proyectos')}`}`
                  : load.state === 'loading'
                    ? 'Consultando Docker…'
                    : 'Sin lectura'}
              </p>
            </header>

            <div className={styles.body}>
              {failure && (
                <Notice tone="danger" title="La acción no se completó" onDismiss={() => setFailure(null)}>
                  {failure}
                </Notice>
              )}
              {load.state === 'loading' && (
                <div className={styles.loading} role="status" aria-label="Consultando Docker">
                  <Skeleton lines={3} />
                </div>
              )}
              {load.state === 'error' && (
                <Notice
                  tone="danger"
                  title="No se pudo leer el entorno"
                  actions={
                    onRefresh ? (
                      <Button size="sm" variant="secondary" onPress={onRefresh}>
                        Reintentar
                      </Button>
                    ) : undefined
                  }
                >
                  {load.message}
                </Notice>
              )}
              {load.state === 'ready' && projects.length === 0 && (
                <EmptyState icon="folder" title="El host no tiene proyectos">
                  Abre una carpeta en la mesa y sus servicios aparecerán aquí.
                </EmptyState>
              )}
              {load.state === 'ready' && shown.map(section)}
              {load.state === 'ready' && selected === ALL_PROJECTS && projects.length > 0 && shown.length === 0 && loose.length === 0 && (
                <EmptyState icon="plug" title="Ningún proyecto tiene servicios">
                  Los servicios salen del archivo compose.yaml de cada proyecto.
                </EmptyState>
              )}
              {loose.length > 0 && (
                <section className={styles.block} aria-labelledby="env-sin-compose">
                  <h3 id="env-sin-compose" className={styles.blocktitle}>
                    Sin Compose <span className={shell.micro}>{loose.length}</span>
                  </h3>
                  <p className={styles.hint}>Sin compose.yaml en la raíz no hay servicios que listar.</p>
                  <ul className={styles.plain}>
                    {loose.map((project) => (
                      <li key={project.id} title={project.root}>
                        {project.name}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </section>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
      {asking && (
        <ConfirmDialog
          data-keys="sheet"
          isOpen
          onOpenChange={(open) => !open && setAsking(null)}
          tone={asking.action === 'start' ? 'neutral' : 'danger'}
          title={`${ENV_ACTION_LABEL[asking.action]} «${asking.service.name}» de ${asking.project.name}`}
          description={
            asking.action === 'start'
              ? `Es un servicio de otro proyecto, no del que tienes abierto. Se levanta con su archivo Compose en ${asking.project.root}.`
              : 'Es un servicio de otro proyecto, no del que tienes abierto. Sus sesiones pueden estar usándolo.'
          }
          confirmLabel={`${ENV_ACTION_LABEL[asking.action]} ${asking.service.name}`}
          onConfirm={() => run(asking.project, asking.service, asking.action)}
        />
      )}
    </>
  );
}

interface ProjectBlockProps {
  project: EnvProject;
  /** Lleva su nombre encima (en «Todos»); con un solo proyecto, el nombre ya está en la cabecera. */
  titled: boolean;
  busy: string | null;
  locked: boolean;
  logs: { key: string; logs: EnvLogs } | null;
  ports?: { items: EnvPort[]; note?: string };
  onAction?: (project: EnvProject, service: EnvService, action: EnvAction) => void;
  onLogs?: (project: EnvProject, service: EnvService) => void;
  onCloseLogs: () => void;
  onOpenInCanvas?: (url: string, title: string) => void;
  onOpenExternal?: (url: string) => void;
}

function ProjectBlock({ project, titled, busy, locked, logs, ports, onAction, onLogs, onCloseLogs, onOpenInCanvas, onOpenExternal }: ProjectBlockProps) {
  const counts = projectCounts(project);
  const headingId = `env-project-${project.id}`;
  return (
    <section className={styles.block} aria-labelledby={titled ? headingId : undefined} aria-label={titled ? undefined : `Servicios de ${project.name}`} data-env-project={project.id}>
      {titled ? (
        <div className={styles.blockhead}>
          <h3 id={headingId} className={styles.blocktitle}>
            {project.name}
          </h3>
          {project.current && <span className={shell.micro}>abierto</span>}
          <span className={styles.root} title={project.root}>
            {project.root}
          </span>
          {project.compose && !project.error && (
            <span className={shell.micro}>
              {counts.running}/{counts.services}
            </span>
          )}
        </div>
      ) : (
        <p className={styles.root} title={project.root}>
          {project.root}
        </p>
      )}
      {project.error ? (
        <Notice tone="warning" title="No se pudieron consultar sus servicios">
          {project.error}
        </Notice>
      ) : !project.compose ? (
        <EmptyState size="sm" icon="plug" title="Sin archivo Compose">
          Este proyecto no tiene compose.yaml en la raíz: no hay servicios que listar. Los procesos que lance una sesión se ven en esa sesión.
        </EmptyState>
      ) : project.services.length === 0 ? (
        <p className={styles.hint}>El archivo Compose no declara servicios.</p>
      ) : (
        <ul className={styles.table} aria-label={`Servicios de ${project.name}`}>
          {project.services.map((service) => {
            const key = serviceKey(project.id, service.name);
            return (
              <ServiceRow
                key={service.name}
                project={project}
                service={service}
                busy={busy === key}
                locked={locked}
                logs={logs?.key === key ? logs.logs : undefined}
                onAction={onAction}
                onLogs={onLogs}
                onCloseLogs={onCloseLogs}
                onOpenInCanvas={onOpenInCanvas}
                onOpenExternal={onOpenExternal}
              />
            );
          })}
        </ul>
      )}
      {ports && (ports.items.length > 0 || ports.note) && (
        <section className={styles.block} aria-labelledby={`env-ports-${project.id}`}>
          <h4 id={`env-ports-${project.id}`} className={styles.blocktitle}>
            Puertos y sitios <span className={shell.micro}>{ports.items.length}</span>
          </h4>
          {ports.note && <p className={styles.hint}>{ports.note}</p>}
          {ports.items.length > 0 && (
            <ul className={styles.table} aria-label={`Puertos y sitios de ${project.name}`}>
              {ports.items.map((port) => {
                const health = PORT_HEALTH[port.health];
                return (
                  <li key={port.id} className={styles.item}>
                    <div className={styles.service}>
                      <div className={styles.identity}>
                        <span className={styles.name}>{port.title}</span>
                        <span className={cx(shell.state, styles.status)}>
                          <StatusDot status={health.tone} />
                          {health.word}
                        </span>
                        <span className={shell.micro}>{PORT_SOURCE_LABEL[port.source]}</span>
                      </div>
                      <ul className={styles.urls}>
                        <Address url={port.url} title={port.title} onOpenInCanvas={onOpenInCanvas} onOpenExternal={onOpenExternal} />
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}

interface ServiceRowProps {
  project: EnvProject;
  service: EnvService;
  busy: boolean;
  locked: boolean;
  logs?: EnvLogs;
  onAction?: (project: EnvProject, service: EnvService, action: EnvAction) => void;
  onLogs?: (project: EnvProject, service: EnvService) => void;
  onCloseLogs: () => void;
  onOpenInCanvas?: (url: string, title: string) => void;
  onOpenExternal?: (url: string) => void;
}

function ServiceRow({ project, service, busy, locked, logs, onAction, onLogs, onCloseLogs, onOpenInCanvas, onOpenExternal }: ServiceRowProps) {
  const status = serviceStatus(service);
  const where = `${service.name} en ${project.name}`;
  const text = useRef<HTMLPreElement>(null);
  /* El registro se lee por el final: lo último es lo que importa. */
  useEffect(() => {
    if (logs?.state === 'ready' && text.current) text.current.scrollTop = text.current.scrollHeight;
  }, [logs]);
  return (
    <li className={styles.item} data-env-service={service.name} aria-busy={busy || undefined}>
      <div className={styles.service}>
        <div className={styles.identity}>
          <span className={styles.name}>{service.name}</span>
          <span className={cx(shell.state, styles.status)}>
            <StatusDot status={status.tone} />
            {status.word}
          </span>
          {service.containers > 1 && <span className={shell.micro}>{service.containers} contenedores</span>}
          {service.profiles.length > 0 && <span className={shell.micro}>perfil {service.profiles.join(', ')}</span>}
        </div>
        <div className={styles.actions}>
          {busy && (
            <span className={cx(shell.state, styles.status)} role="status">
              <Spinner size="sm" />
              En curso…
            </span>
          )}
          {onAction &&
            serviceActions(service).map((action) => (
              <Button key={action} size="sm" variant="ghost" icon={ACTION_ICON[action]} isDisabled={locked} aria-label={`${ENV_ACTION_LABEL[action]} ${where}`} onPress={() => onAction(project, service, action)}>
                {ENV_ACTION_LABEL[action]}
              </Button>
            ))}
          {onLogs && hasLogs(service) && (
            <Button size="sm" variant="ghost" icon="terminal" aria-expanded={logs != null} aria-label={`Registro de ${where}`} onPress={() => (logs ? onCloseLogs() : onLogs(project, service))}>
              Registro
            </Button>
          )}
        </div>
        {service.urls.length > 0 ? (
          <ul className={styles.urls} aria-label={`Direcciones de ${service.name}`}>
            {service.urls.map((url) => (
              <Address key={url} url={url} title={service.name} onOpenInCanvas={onOpenInCanvas} onOpenExternal={onOpenExternal} />
            ))}
          </ul>
        ) : service.state === 'running' ? (
          <span className={styles.none}>Sin dirección web publicada</span>
        ) : null}
      </div>
      {logs && (
        <section className={styles.logs} aria-label={`Registro de ${where}`}>
          <div className={styles.logshead}>
            <h4 className={styles.logstitle}>Registro · últimas 200 líneas</h4>
            {logs.state === 'loading' && <Spinner size="sm" label="Leyendo el registro" />}
            {onLogs && (
              <Button size="xs" variant="ghost" isDisabled={logs.state === 'loading'} onPress={() => onLogs(project, service)}>
                Actualizar
              </Button>
            )}
            <IconButton icon="x" size="xs" aria-label={`Cerrar el registro de ${service.name}`} onPress={onCloseLogs} />
          </div>
          {logs.state === 'error' ? (
            <Notice tone="danger" title="No se pudo leer el registro">
              {logs.message}
            </Notice>
          ) : logs.state === 'ready' ? (
            <pre ref={text} className={styles.logtext} tabIndex={0}>
              {logs.text.trim() ? logs.text : 'El servicio no ha escrito nada.'}
            </pre>
          ) : null}
        </section>
      )}
    </li>
  );
}

function Address({ url, title, onOpenInCanvas, onOpenExternal }: { url: string; title: string; onOpenInCanvas?: (url: string, title: string) => void; onOpenExternal?: (url: string) => void }) {
  return (
    <li className={styles.url}>
      <span className={styles.address} title={url}>
        {url}
      </span>
      {onOpenInCanvas && (
        <Tooltip content="Abrir en el lienzo">
          <IconButton icon="browser" size="xs" aria-label={`Abrir ${url} en el lienzo`} onPress={() => onOpenInCanvas(url, title)} />
        </Tooltip>
      )}
      {onOpenExternal && (
        <Tooltip content="Abrir en tu navegador">
          <IconButton icon="external" size="xs" aria-label={`Abrir ${url} en tu navegador`} onPress={() => onOpenExternal(url)} />
        </Tooltip>
      )}
    </li>
  );
}
