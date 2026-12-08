/**
 * Ajustes: la ventana entera, con una sola entrada (`settings.open`). Diez secciones a la izquierda, la
 * elegida a la derecha y un solo borrador abajo. Estado: alpha.
 */
import { createContext, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import {
  Dialog as AriaDialog,
  Heading,
  I18nProvider,
  Modal,
  ModalOverlay,
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
} from 'react-aria-components';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { Checkbox } from '../../components/Checkbox/Checkbox';
import { Chip } from '../../components/Chip/Chip';
import { cx } from '../../internal/cx';
import { ConfirmDialog } from '../../components/Dialog/Dialog';
import { Disclosure } from '../../components/Disclosure/Disclosure';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { Notice } from '../../components/Notice/Notice';
import { ProjectMark, type ProjectMarkTone } from '../../components/ProjectMark/ProjectMark';
import { RowItem, RowList, RowSection } from '../../components/Row/Row';
import { SearchField } from '../../components/SearchField/SearchField';
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl';
import { Select, type SelectOption } from '../../components/Select/Select';
import { Slider } from '../../components/Slider/Slider';
import { Status } from '../../components/Status/Status';
import { Switch } from '../../components/Switch/Switch';
import { TextArea } from '../../components/TextArea/TextArea';
import { TextField } from '../../components/TextField/TextField';
import type { CommandAutonomy, CommandId } from '../mesa/commands';
import { activeNotice, windowLabel } from '../mesa/model';
import {
  AUTONOMY_HINT,
  AUTONOMY_LABEL,
  AUTONOMY_ORDER,
  ENGINE_AREAS,
  INTERFACE_SCALES,
  PHONE_CAPABILITIES,
  PROJECT_TONES,
  SETTINGS_SECOND_BLOCK,
  SETTINGS_SECTIONS,
  autonomyEntries,
  dirtySections,
  searchSections,
  SESSION_DEFAULT_PERMISSIONS,
  sectionOf,
  shortcutConflict,
  shortcutFromEvent,
  shortcutGroups,
  type EngineOption,
  type PairedDevice,
  type ProviderInfo,
  type SessionDefaultPermission,
  type SettingsSectionId,
  type SettingsValues,
} from './model';
import * as styles from './Settings.css';

/* ---------- API ---------- */

/** Lo que la ventana pide al host y no decide ella. */
export type SettingsAction =
  /** `provider: 'all'`: volver a detectar todos. */
  | { type: 'provider.rescan'; provider: string }
  | { type: 'folder.open'; path: string }
  | { type: 'copy'; text: string }
  | { type: 'voice.setup' }
  | { type: 'phone.newCode' }
  | { type: 'phone.forget'; device: string }
  | { type: 'digest.now' }
  | { type: 'history.open' }
  | { type: 'history.clear' }
  | { type: 'data.export'; includeHistory: boolean }
  | { type: 'data.import' }
  | { type: 'app.quit' }
  | { type: 'raw.open' };

/** Lo que el host sabe y los ajustes solo enseñan. */
export interface SettingsFacts {
  providers: readonly ProviderInfo[];
  engines: readonly EngineOption[];
  skills: readonly { id: string; label: string; detail: string }[];
  /** El job de checks del proyecto (`verify` en compose.yaml), o null si falta. */
  verifyJob: string | null;
  phoneCode: { code: string; url: string; expiresIn: string };
  voiceInstalled: boolean;
  /** Qué motor y modelo hay, o qué falta y cómo ponerlo. */
  voiceDetail?: string;
  version: { app: string; electron: string; harness: string };
  /**
   * Los ajustes que están conectados de verdad, por nombre («agents.shell», «voice.language»…). Una fila o un
   * grupo con nombre que no esté aquí dice «No conectado» en lugar de su control: no se finge que guarda.
   * Sin la lista (la demo, las stories), todo se ofrece.
   */
  live?: readonly string[];
  /**
   * Lo que hay que saber de una sección entera: `off` sustituye su contenido por el motivo (no está
   * conectada); `note` lo pone encima (está conectada, con una salvedad o un fallo de lectura).
   */
  sections?: Partial<Record<SettingsSectionId, { state: 'off' | 'note'; message: string }>>;
  /** Conexión con el harness. Sin dato, la fila dice «Conectada» (demo). */
  harness?: { connected: boolean; label: string };
  /** Por qué no hay lista de proveedores (detectando, o el fallo del host). */
  providersNote?: string;
  /** Nota bajo «Motor por área» (un catálogo que no se pudo leer). */
  enginesNote?: string;
  /** Diagnóstico de este equipo, ya en texto (JSON). */
  diagnostics?: string;
}

export interface SettingsProps {
  /** Lo guardado. El borrador parte de aquí y vuelve aquí con «Descartar». */
  values: SettingsValues;
  /** Borrador inicial distinto de lo guardado (para enseñar cambios pendientes). */
  defaultDraft?: SettingsValues;
  facts: SettingsFacts;
  onSave?: (values: SettingsValues) => void;
  onAction?: (action: SettingsAction) => void;
  /** Sección abierta (controlado). */
  section?: SettingsSectionId;
  defaultSection?: SettingsSectionId;
  onSectionChange?: (section: SettingsSectionId) => void;
  /** Con él, la cabecera lleva cerrar. */
  onClose?: () => void;
  /** Lo último que pasó al guardar o al pedir algo (una exportación, un fallo): se lee en el pie. */
  message?: { tone: 'info' | 'danger'; text: string };
  /** Un guardado en curso: no se puede guardar otra vez hasta que termine. */
  isBusy?: boolean;
  className?: string;
}

/* ---------- Piezas ---------- */

/** «Ctrl K» → Ctrl K; «G, N» → G luego N. */
function ShortcutKeys({ shortcut, size = 'md' }: { shortcut: string; size?: 'sm' | 'md' }) {
  const steps = shortcut.split(',').map((step) => step.trim().split(/\s+/));
  return (
    <span className={styles.keys}>
      {steps.map((keys, index) => (
        <span key={index} className={styles.keys}>
          {index > 0 && <span className={styles.then}>luego</span>}
          <Kbd keys={keys} size={size} />
        </span>
      ))}
    </span>
  );
}

/** ¿Está conectado el ajuste con este nombre? Fuera de una ventana con lista (`facts.live`), todo lo está. */
const Live = createContext<(name: string) => boolean>(() => true);
const useLive = (name?: string) => {
  const live = useContext(Live);
  return name == null || live(name);
};

interface GroupProps {
  /** Nombre del ajuste (`facts.live`): si no está conectado, el grupo lo dice y no enseña sus filas. */
  name?: string;
  title: string;
  description?: ReactNode;
  /** Algo a la derecha del título (una acción de grupo). */
  action?: ReactNode;
  children: ReactNode;
  /** Lo que va bajo la caja: una nota al pie. */
  footnote?: ReactNode;
}

/** Un grupo: título, la caja con sus filas y, si hace falta, una nota. */
function Group({ name, title, description, action, children, footnote }: GroupProps) {
  const id = useId();
  const live = useLive(name);
  return (
    <section className={styles.group} aria-labelledby={id}>
      <header className={styles.groupHeader}>
        <div className={styles.groupText}>
          <h3 id={id} className={styles.groupTitle}>{title}</h3>
          {description != null && <p className={styles.groupDescription}>{description}</p>}
        </div>
        {live && action}
      </header>
      <div className={styles.box}>
        {live ? children : <Setting label="No conectado" description="Esta parte todavía no llega a la app: no hay nada que guardar aquí." isDisabled />}
      </div>
      {live && footnote != null && <p className={styles.footnote}>{footnote}</p>}
    </section>
  );
}

interface SettingProps {
  /** Nombre del ajuste (`facts.live`): si no está conectado, la fila lo dice en lugar de su control. */
  name?: string;
  label: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  /** Algo antes del texto en lugar del icono (una marca). */
  lead?: ReactNode;
  /** El control: recibe los ids para nombrarse con la etiqueta y la descripción. */
  children?: ReactNode | ((ids: { labelId: string; labelText?: string; descriptionId?: string }) => ReactNode);
  /** El control va debajo, a todo el ancho (listas, deslizadores, campos largos). */
  stacked?: boolean;
  isDisabled?: boolean;
}

/** Una fila: qué es a la izquierda, el control a la derecha. */
function Setting({ name, label, description, icon, lead, children: control, stacked: wide, isDisabled: disabled }: SettingProps) {
  const labelId = useId();
  const descriptionId = useId();
  const live = useLive(name);
  const children = live ? control : <span className={styles.meta}>No conectado</span>;
  const stacked = live && wide;
  const isDisabled = disabled || !live;
  const ids = { labelId, labelText: typeof label === 'string' ? label : undefined, descriptionId: description != null ? descriptionId : undefined };
  return (
    <div className={styles.setting} data-stacked={stacked ? '' : undefined} data-disabled={isDisabled ? '' : undefined}>
      {lead ?? (icon && <Icon name={icon} className={styles.settingIcon} />)}
      <div className={styles.settingText}>
        <span id={labelId} className={styles.settingLabel}>{label}</span>
        {description != null && <span id={descriptionId} className={styles.settingDescription}>{description}</span>}
      </div>
      {children != null && <div className={styles.settingControl}>{typeof children === 'function' ? children(ids) : children}</div>}
    </div>
  );
}

/** Una ruta: en mono, copiable y con su botón de abrir. */
function PathValue({ path, onAction }: { path: string; onAction?: (action: SettingsAction) => void }) {
  return (
    <span className={styles.path}>
      <code className={styles.code}>{path}</code>
      <IconButton icon="folder" size="sm" aria-label={`Abrir ${path}`} onPress={() => onAction?.({ type: 'folder.open', path })} />
    </span>
  );
}

const options = (pairs: readonly (readonly [string, string])[]): SelectOption[] => pairs.map(([id, label]) => ({ id, label }));

/* ---------- Secciones ---------- */

interface SectionProps {
  draft: SettingsValues;
  saved: SettingsValues;
  set: <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => void;
  facts: SettingsFacts;
  onAction?: (action: SettingsAction) => void;
  go: (section: SettingsSectionId) => void;
}

function AgentsSection({ draft, set, facts, onAction }: SectionProps) {
  const agents = draft.agents;
  const update = (patch: Partial<SettingsValues['agents']>) => set('agents', { ...agents, ...patch });
  const labelOf = (id: string) => facts.providers.find((provider) => provider.id === id)?.label ?? id;
  return (
    <>
      <Group
        title="Proveedores"
        description="Lo que el host encontró en este equipo y cuánto te queda."
        action={
          <Button size="sm" variant="ghost" icon="refresh" onPress={() => onAction?.({ type: 'provider.rescan', provider: 'all' })}>
            Detectar otra vez
          </Button>
        }
      >
        {facts.providers.length === 0 && <Setting icon="bot" label="Sin lectura de proveedores" description={facts.providersNote ?? 'El host aún no ha dicho qué proveedores encontró.'} isDisabled />}
        {facts.providers.map((provider) => {
          const found = provider.detected.ok;
          return (
            <Setting
              key={provider.id}
              icon={provider.id}
              label={provider.plan ? `${provider.label} · ${provider.plan}` : provider.label}
              description={
                provider.detected.ok ? (
                  <span className={styles.mono}>{provider.detected.path} · {provider.detected.version}</span>
                ) : (
                  provider.detected.reason
                )
              }
            >
              {({ labelId, labelText }) => (
                <>
                  {provider.usage?.usedPercent != null && agents.enabled[provider.id] && (
                    <Meter
                      className={styles.usage}
                      size="sm"
                      value={provider.usage.usedPercent}
                      aria-label={`Uso de ${provider.label}${provider.usage.windowMinutes != null ? ` en la ventana de ${windowLabel(provider.usage.windowMinutes)}` : ''}`}
                      showValue={false}
                    />
                  )}
                  {provider.usage && agents.enabled[provider.id] && (
                    <span className={styles.meta}>
                      {provider.usage.usedPercent != null
                        ? `${provider.usage.usedPercent} %${provider.usage.windowMinutes != null ? ` · ${windowLabel(provider.usage.windowMinutes)}` : ''}`
                        : (activeNotice(provider.usage) ?? 'Sin porcentaje publicado')}
                    </span>
                  )}
                  {found ? (
                    <Switch
                      aria-labelledby={labelId} aria-label={labelText}
                      isSelected={agents.enabled[provider.id]}
                      onChange={(on) => update({ enabled: { ...agents.enabled, [provider.id]: on } })}
                    />
                  ) : (
                    <Button size="sm" variant="secondary" icon="refresh" onPress={() => onAction?.({ type: 'provider.rescan', provider: provider.id })}>
                      Buscar otra vez
                    </Button>
                  )}
                </>
              )}
            </Setting>
          );
        })}
      </Group>

      <Group
        name="agents.engines"
        title="Motor por área"
        description="Qué modelo trabaja en cada cosa. Solo salen los de proveedores habilitados; Codex lleva chats y encargos."
        footnote={facts.enginesNote}
      >
        {ENGINE_AREAS.map((area) => {
          const available = facts.engines.filter(
            (engine) => agents.enabled[engine.provider] && (engine.onlyIn == null || engine.onlyIn.includes(area.id)),
          );
          return (
            <Setting key={area.id} label={area.label} description={area.description}>
              {({ labelId, labelText }) => (
                <Select
                  className={styles.select}
                  aria-labelledby={labelId} aria-label={labelText}
                  size="sm"
                  placement="bottom end"
                  options={available.map((engine) => ({ id: engine.id, label: engine.label, icon: engine.provider }))}
                  selectedKey={agents.engines[area.id]}
                  onSelectionChange={(key) => key != null && update({ engines: { ...agents.engines, [area.id]: String(key) } })}
                />
              )}
            </Setting>
          );
        })}
      </Group>

      <Group
        title={agents.sessionDefaults ? `Sesiones de ${agents.sessionDefaults.project}` : 'Sesiones del proyecto'}
        description="Se guarda por proyecto, en el host. Cada sesión puede cambiar los suyos después."
      >
        {agents.sessionDefaults ? (
          <Setting
            name="agents.sessionDefaults"
            label="Permisos al crear una sesión"
            description="Con qué permisos nace una sesión nueva de este proyecto. Sin predeterminado, los decide el host. No cambia las sesiones que ya existen."
          >
            {({ labelId, labelText }) => (
              <Select
                className={styles.select}
                aria-labelledby={labelId} aria-label={labelText}
                size="sm"
                placement="bottom end"
                options={SESSION_DEFAULT_PERMISSIONS.map(({ id, label }) => ({ id, label }))}
                selectedKey={agents.sessionDefaults!.permissionMode}
                onSelectionChange={(key) => key != null && update({ sessionDefaults: { ...agents.sessionDefaults!, permissionMode: key as SessionDefaultPermission } })}
              />
            )}
          </Setting>
        ) : (
          <Setting icon="folder" label="Sin proyecto" description="Abre un proyecto con el host conectado: estos permisos son de cada proyecto." isDisabled />
        )}
      </Group>

      <Group title="Cuando se acaba la cuota">
        <Setting
          name="agents.relay"
          label="Seguir con el siguiente"
          description={`Si un proveedor agota su ventana, la sesión sigue con el siguiente: ${agents.relayOrder.map(labelOf).join(' → ')}.`}
        >
          {({ labelId, labelText, descriptionId }) => (
            <Switch aria-labelledby={labelId} aria-label={labelText} aria-describedby={descriptionId} isSelected={agents.relay} onChange={(relay) => update({ relay })} />
          )}
        </Setting>
      </Group>

      <Group title="Terminal y harness">
        <Setting name="agents.shell" label="Shell" description="La que abren las terminales nuevas. Vacía: la del sistema.">
          {({ labelId, labelText }) => (
            <TextField className={styles.field} aria-labelledby={labelId} aria-label={labelText} size="sm" mono placeholder="Automática" value={agents.shell} onChange={(shell) => update({ shell })} />
          )}
        </Setting>
        <Setting name="agents.harnessTimeout" label="Tiempo límite de una tarea" description="Pasado este tiempo, el harness corta la ronda y la deja bloqueada.">
          {({ labelId, labelText }) => (
            <Select
              className={styles.selectShort}
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              placement="bottom end"
              options={options([['15', '15 min'], ['30', '30 min'], ['45', '45 min'], ['60', '1 h'], ['90', '1 h 30 min']])}
              selectedKey={String(agents.harnessTimeout)}
              onSelectionChange={(key) => key != null && update({ harnessTimeout: Number(key) })}
            />
          )}
        </Setting>
        <Setting label="Conexión con Phantom" description="Tareas, skills y memoria del proyecto.">
          {facts.harness && !facts.harness.connected ? <Status status="attention">{facts.harness.label}</Status> : <Status status="done">{facts.harness?.label ?? 'Conectada'}</Status>}
        </Setting>
      </Group>

      <Group
        name="agents.skills"
        title="Skills"
        description="Lo aprendido que reciben los agentes. Vienen de Phantom y se cargan cuando el encargo las pide."
      >
        {facts.skills.map((skill) => (
          <Setting key={skill.id} icon="sparkles" label={<span className={styles.mono}>{skill.label}</span>} description={skill.detail} />
        ))}
      </Group>
    </>
  );
}

function GitSection({ draft, set, facts, onAction, go }: SectionProps) {
  const git = draft.git;
  const update = (patch: Partial<SettingsValues['git']>) => set('git', { ...git, ...patch });
  const shortcuts = draft.shortcuts;
  const cleanLevel = shortcuts.autonomy['branch.clean'] ?? 'auto';
  return (
    <>
      <Group
        name="git.policy"
        title="Cómo llega a main"
        description="Una sola manera en todos los proyectos. La cola la lleva Titi; tú solo dices sí."
        footnote="Estas tres no se cambian: son lo que protege main."
      >
        <Setting icon="check" label="Una incorporación a la vez" description="Por proyecto, en el orden en que quedan listas." />
        <Setting icon="check" label="Checks tras cada merge" description="Si fallan, el merge se deshace y la sesión dueña de la rama se entera.">
          {facts.verifyJob ? (
            <code className={styles.code}>{facts.verifyJob}</code>
          ) : (
            <Status status="attention">Falta el job verify</Status>
          )}
        </Setting>
        <Setting icon="check" label="Integrar pide tu sí" description="Siempre por el controlador, nunca un merge a mano.">
          <Button size="sm" variant="ghost" iconEnd="chevron-right" onPress={() => go('shortcuts')}>
            Con tu sí
          </Button>
        </Setting>
      </Group>

      <Group title={git.integration ? `Integración de ${git.integration.project}` : 'Integración del proyecto'} description="Se guarda por proyecto, en el host.">
        {git.integration ? (
          <>
            <Setting name="git.integration" label="Integrar sola al terminar" description="El orquestador prueba cada rama lista y la sube a la base.">
              {({ labelId, labelText, descriptionId }) => (
                <Switch
                  aria-labelledby={labelId} aria-label={labelText}
                  aria-describedby={descriptionId}
                  isSelected={git.integration!.enabled}
                  onChange={(enabled) => update({ integration: { ...git.integration!, enabled } })}
                />
              )}
            </Setting>
            <Setting name="git.integration" label="Pruebas antes de integrar" description="El comando que tiene que pasar. Vacío: el que detecte el host en el proyecto.">
              {({ labelId, labelText }) => (
                <TextField
                  className={styles.field}
                  aria-labelledby={labelId} aria-label={labelText}
                  size="sm"
                  mono
                  placeholder={git.integration!.detected || 'Detectado del proyecto'}
                  value={git.integration!.checks}
                  onChange={(checks) => update({ integration: { ...git.integration!, checks } })}
                />
              )}
            </Setting>
          </>
        ) : (
          <Setting icon="folder" label="Sin proyecto" description="Abre un proyecto con el host conectado: estos ajustes son de cada proyecto." isDisabled />
        )}
      </Group>

      <Group title="Ramas y worktrees">
        <Setting name="git.base" label="Rama base" description="Contra la que se revisa y a la que se integra.">
          {({ labelId, labelText }) => (
            <TextField className={styles.fieldShort} aria-labelledby={labelId} aria-label={labelText} size="sm" mono value={git.base} onChange={(base) => update({ base })} />
          )}
        </Setting>
        <Setting name="git.worktreeRoot" label="Carpeta de worktrees" description="Cada sesión trabaja en el suyo.">
          <PathValue path={git.worktreeRoot} onAction={onAction} />
        </Setting>
        <Setting
          name="git.clean"
          label="Quitar las ramas integradas"
          description={cleanLevel === 'auto' ? 'Titi las quita sola y te lo cuenta en el resumen.' : 'Titi te propone quitarlas y espera tu sí.'}
        >
          {({ labelId, labelText, descriptionId }) => (
            <Switch
              aria-labelledby={labelId} aria-label={labelText}
              aria-describedby={descriptionId}
              isSelected={cleanLevel === 'auto'}
              onChange={(on) => set('shortcuts', { ...shortcuts, autonomy: { ...shortcuts.autonomy, 'branch.clean': on ? 'auto' : 'suggest' } })}
            />
          )}
        </Setting>
      </Group>
    </>
  );
}

const THEMES = [
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
  { id: 'system', label: 'Como el sistema' },
] as const;

/** Una mesa en miniatura, pintada con los tokens del tema que enseña. */
function ThemeThumb({ theme }: { theme: 'dark' | 'light' }) {
  return (
    <span className={styles.thumb} data-theme={theme} aria-hidden="true">
      <span className={styles.thumbBar} />
      <span className={styles.thumbNode}>
        <span className={styles.thumbLine} />
        <span className={styles.thumbLine} data-short="" />
      </span>
      <span className={styles.thumbDock} />
    </span>
  );
}

function AppearanceSection({ draft, set }: SectionProps) {
  const look = draft.appearance;
  const update = (patch: Partial<SettingsValues['appearance']>) => set('appearance', { ...look, ...patch });
  return (
    <>
      <Group title="Tema" description="Oscuro y claro son un par completo: cada color tiene su versión en los dos.">
        <AriaRadioGroup
          aria-label="Tema"
          orientation="horizontal"
          className={styles.themes}
          value={look.theme}
          onChange={(theme) => update({ theme: theme as SettingsValues['appearance']['theme'] })}
        >
          {THEMES.map((theme) => (
            <AriaRadio key={theme.id} value={theme.id} className={styles.themeOption}>
              <span className={styles.thumbs}>
                {theme.id === 'system' ? (
                  <>
                    <ThemeThumb theme="dark" />
                    <ThemeThumb theme="light" />
                  </>
                ) : (
                  <ThemeThumb theme={theme.id} />
                )}
              </span>
              <span className={styles.themeLabel}>{theme.label}</span>
            </AriaRadio>
          ))}
        </AriaRadioGroup>
      </Group>

      <Group title="Medidas">
        <Setting label="Densidad" description="Holgada para horas seguidas; compacta para ver más. Los instrumentos de la mesa van siempre compactos.">
          {({ labelId, labelText }) => (
            <SegmentedControl
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              options={[{ id: 'comfortable', label: 'Holgada' }, { id: 'compact', label: 'Compacta' }]}
              value={look.density}
              onChange={(density) => update({ density })}
            />
          )}
        </Setting>
        <Setting name="appearance.interfaceScale" label="Tamaño de la interfaz" description="Amplía o reduce la ventana entera: texto, controles y lienzo.">
          {({ labelId, labelText }) => (
            <Select
              className={styles.selectShort}
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              placement="bottom end"
              options={INTERFACE_SCALES.map((scale) => ({ id: String(scale), label: `${scale} %` }))}
              selectedKey={String(look.interfaceScale)}
              onSelectionChange={(key) => key != null && update({ interfaceScale: Number(key) })}
            />
          )}
        </Setting>
        <Setting name="appearance.textSize" label="Tamaño del texto">
          {({ labelId, labelText }) => (
            <SegmentedControl
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              options={[{ id: 'small', label: 'Pequeño' }, { id: 'default', label: 'Normal' }, { id: 'large', label: 'Grande' }]}
              value={look.textSize}
              onChange={(textSize) => update({ textSize })}
            />
          )}
        </Setting>
      </Group>

      <Group
        name="appearance.projects"
        title="Color de cada proyecto"
        description="Es el ambiente: tiñe el lienzo y marca foco, selección y enlaces. Hace de acento; no hay otro."
      >
        {look.projects.map((project) => (
          <Setting
            key={project.id}
            lead={<ProjectMark tone={project.tone} />}
            label={project.name}
            description={<span className={styles.mono}>{project.branch}</span>}
          >
            {({ labelId, labelText }) => (
              <AriaRadioGroup
                aria-labelledby={labelId} aria-label={labelText}
                orientation="horizontal"
                className={styles.tones}
                value={project.tone}
                onChange={(tone) =>
                  update({ projects: look.projects.map((p) => (p.id === project.id ? { ...p, tone: tone as ProjectMarkTone } : p)) })
                }
              >
                {PROJECT_TONES.map((tone) => (
                  <AriaRadio key={tone.id} value={tone.id} aria-label={tone.label} className={styles.tone}>
                    <ProjectMark tone={tone.id} size="sm" />
                  </AriaRadio>
                ))}
              </AriaRadioGroup>
            )}
          </Setting>
        ))}
      </Group>
    </>
  );
}

const NOTICE_HEIGHTS: readonly { word: string; icon: IconName; what: string }[] = [
  { word: 'Interrumpe', icon: 'warning', what: 'Un permiso, una credencial o una pregunta: lo que bloquea a una sesión y solo tú destrabas. Sale en la línea de Phantom.' },
  { word: 'Espera', icon: 'inbox', what: 'Para revisar, sin avances, en bucle o un fallo con reintento. Va a «Te esperan» sin sonar.' },
  { word: 'Resumen', icon: 'note', what: 'Lo que terminó, lo que se integró y lo que quedó pendiente de cerrar. Titi te lo cuenta al volver.' },
];

function NoticesSection({ draft, set, onAction }: SectionProps) {
  const notices = draft.notices;
  const update = (patch: Partial<SettingsValues['notices']>) => set('notices', { ...notices, ...patch });
  const dnd = notices.doNotDisturb;
  const DND_UNTIL = { hour: 'Una hora', tomorrow: 'Hasta mañana', manual: 'Hasta que lo quite' } as const;
  const DND_LABEL = { hour: 'durante una hora', tomorrow: 'hasta mañana a las 9:00', manual: 'hasta que lo quites' } as const;
  return (
    <>
      <Group
        title="Qué te llega"
        description="Se avisa de un estado, no de un evento. Lo que la sesión resuelve sola no sube, y nunca te avisa de lo que estás mirando."
      >
        {NOTICE_HEIGHTS.map((height) => (
          <Setting key={height.word} icon={height.icon} label={height.word} description={height.what} />
        ))}
      </Group>

      <Group title="Cuando interrumpe" description="Solo si la ventana no tiene foco; con ella delante basta la línea de Phantom.">
        <Setting name="notices.sound" label="Sonido">
          {({ labelId, labelText }) => <Switch aria-labelledby={labelId} aria-label={labelText} isSelected={notices.sound} onChange={(sound) => update({ sound })} />}
        </Setting>
        <Setting name="notices.systemNotice" label="Aviso del sistema" description="La insignia cuenta solo lo que interrumpe.">
          {({ labelId, labelText, descriptionId }) => (
            <Switch aria-labelledby={labelId} aria-label={labelText} aria-describedby={descriptionId} isSelected={notices.systemNotice} onChange={(systemNotice) => update({ systemNotice })} />
          )}
        </Setting>
      </Group>

      <Group title="Ritmo">
        <Setting
          name="notices.settle"
          stacked
          label="Tiempo de asiento"
          description="Un estado tiene que durar esto antes de avisar. Un ir y volver más corto no existe para ti."
        >
          {({ labelText }) => (
            <Slider
              aria-label={labelText}
              className={styles.slider}
              minValue={0}
              maxValue={60}
              step={5}
              value={notices.settleSeconds}
              onChange={(settleSeconds) => update({ settleSeconds: settleSeconds as number })}
              formatOptions={{ style: 'unit', unit: 'second', unitDisplay: 'short' }}
            />
          )}
        </Setting>
        <Setting name="notices.onePerSession" label="Uno por sesión" description="El aviso nuevo sustituye al anterior de la misma sesión; no se apilan.">
          {({ labelId, labelText, descriptionId }) => (
            <Switch aria-labelledby={labelId} aria-label={labelText} aria-describedby={descriptionId} isSelected={notices.onePerSession} onChange={(onePerSession) => update({ onePerSession })} />
          )}
        </Setting>
        <Setting name="notices.escalate" label="Subir lo que no avanza" description="Lo que la sesión debía resolver sola y sigue igual pasa a «Te esperan» como «Sin avances».">
          {({ labelId, labelText }) => (
            <Select
              className={styles.selectShort}
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              placement="bottom end"
              options={options([['10', 'A los 10 min'], ['15', 'A los 15 min'], ['30', 'A los 30 min'], ['60', 'A la hora']])}
              selectedKey={String(notices.escalateAfter)}
              onSelectionChange={(key) => key != null && update({ escalateAfter: Number(key) })}
            />
          )}
        </Setting>
      </Group>

      <Group title="No molestar">
        <Setting
          name="notices.doNotDisturb"
          label="No molestar"
          description={dnd.on ? `Activo ${dnd.label}. Nada suena; lo que te necesita espera en «Te esperan».` : 'Nada suena ni interrumpe. Lo que te necesita espera en «Te esperan».'}
        >
          {({ labelId, labelText, descriptionId }) => (
            <>
              {dnd.on && (
                <Select
                  className={styles.selectShort}
                  aria-label="Durante"
                  size="sm"
                  placement="bottom end"
                  options={options(Object.entries(DND_UNTIL))}
                  selectedKey={dnd.until}
                  onSelectionChange={(key) => {
                    const until = key as keyof typeof DND_UNTIL;
                    update({ doNotDisturb: { on: true, until, label: DND_LABEL[until] } });
                  }}
                />
              )}
              <Switch
                aria-labelledby={labelId} aria-label={labelText}
                aria-describedby={descriptionId}
                isSelected={dnd.on}
                onChange={(on) => update({ doNotDisturb: on ? { on: true, until: 'hour', label: DND_LABEL.hour } : { on: false } })}
              />
            </>
          )}
        </Setting>
      </Group>

      <Group name="notices.muted" title="Sesiones en pausa" description="Una sesión que no se vigila no avisa de nada; su estado sigue a la vista. Se deja de vigilar desde su menú.">
        {notices.muted.length === 0 ? (
          <Setting icon="bell" label="Ninguna" description="Todas tus sesiones pueden avisarte." />
        ) : (
          notices.muted.map((session) => (
            <Setting key={session.id} icon="pause" label={session.title} description={`En pausa ${session.until}`}>
              <Button size="sm" variant="secondary" onPress={() => update({ muted: notices.muted.filter((m) => m.id !== session.id) })}>
                Reanudar avisos
              </Button>
            </Setting>
          ))
        )}
      </Group>

      <Group title="Resumen e historial">
        <Setting name="notices.digest" label="Resumen al volver" description="Si estuviste fuera al menos este tiempo, Titi te cuenta lo que pasó.">
          {({ labelId, labelText }) => (
            <>
              <Select
                className={styles.selectShort}
                aria-labelledby={labelId} aria-label={labelText}
                size="sm"
                placement="bottom end"
                options={options([['5', '5 min'], ['10', '10 min'], ['20', '20 min'], ['30', '30 min']])}
                selectedKey={String(notices.digestAfter)}
                onSelectionChange={(key) => key != null && update({ digestAfter: Number(key) })}
              />
              <Button size="sm" variant="ghost" onPress={() => onAction?.({ type: 'digest.now' })}>
                Pedirlo ahora
              </Button>
            </>
          )}
        </Setting>
        <Setting name="notices.history" label="Historial de avisos" description="Para «¿qué pasó mientras no estaba?».">
          {({ labelId, labelText }) => (
            <>
              <Select
                className={styles.selectShort}
                aria-labelledby={labelId} aria-label={labelText}
                size="sm"
                placement="bottom end"
                options={options([['1d', 'Un día'], ['7d', 'Una semana'], ['30d', 'Un mes']])}
                selectedKey={notices.historyKeep}
                onSelectionChange={(key) => key != null && update({ historyKeep: key as SettingsValues['notices']['historyKeep'] })}
              />
              <Button size="sm" variant="ghost" onPress={() => onAction?.({ type: 'history.open' })}>
                Ver
              </Button>
            </>
          )}
        </Setting>
      </Group>
    </>
  );
}

/** Graba una combinación: escucha el teclado solo mientras tiene el foco. */
function ShortcutRecorder({
  id,
  label,
  overrides,
  onDone,
}: {
  id: CommandId;
  label: string;
  overrides: SettingsValues['shortcuts']['overrides'];
  onDone: (shortcut: string | null) => void;
}) {
  const [value, setValue] = useState('');
  const clash = value ? shortcutConflict(id, value, overrides) : null;
  return (
    <div className={styles.recorder}>
      <TextField
        className={styles.field}
        size="sm"
        aria-label={`Nuevo atajo para ${label}`}
        placeholder="Pulsa las teclas"
        autoFocus
        value={value}
        isInvalid={clash != null}
        errorMessage={clash ? `Ya es de «${clash.label}»` : undefined}
        onKeyDown={(event) => {
          if (event.key === 'Escape') return onDone(null);
          if (event.key === 'Enter' && value && !clash) return onDone(value);
          if (event.key === 'Tab') return event.continuePropagation();
          event.preventDefault();
          const next = shortcutFromEvent(event.nativeEvent);
          if (next) setValue(next);
        }}
        onChange={() => {}}
      />
      <Button size="sm" variant="ghost" onPress={() => onDone(null)}>
        Cancelar
      </Button>
      <Button size="sm" variant="secondary" isDisabled={!value || clash != null} onPress={() => onDone(value)}>
        Usar
      </Button>
    </div>
  );
}

function ShortcutsSection({ draft, set }: SectionProps) {
  const shortcuts = draft.shortcuts;
  const [recording, setRecording] = useState<CommandId | null>(null);
  const groups = shortcutGroups(shortcuts.overrides);
  const verbs = autonomyEntries(shortcuts.autonomy);
  const setOverride = (id: CommandId, value: string | undefined) => {
    const overrides = { ...shortcuts.overrides };
    if (value == null) delete overrides[id];
    else overrides[id] = value;
    set('shortcuts', { ...shortcuts, overrides });
  };
  const setLevel = (id: CommandId, level: CommandAutonomy, registry: CommandAutonomy) => {
    const autonomy = { ...shortcuts.autonomy };
    if (level === registry) delete autonomy[id];
    else autonomy[id] = level;
    set('shortcuts', { ...shortcuts, autonomy });
  };

  return (
    <>
      {groups.map((group) => (
        <Group key={group.id} title={group.label}>
          {group.entries.map((entry) => {
            const changed = entry.current !== entry.registry;
            return (
              <Setting
                key={entry.id}
                name="shortcuts.overrides"
                icon={entry.icon ?? 'keyboard'}
                label={entry.label}
                description={changed && entry.registry ? <>Cambiado. En el registro: <ShortcutKeys shortcut={entry.registry} size="sm" /></> : undefined}
              >
                {recording === entry.id ? (
                  <ShortcutRecorder
                    id={entry.id}
                    label={entry.label}
                    overrides={shortcuts.overrides}
                    onDone={(value) => {
                      setRecording(null);
                      if (value) setOverride(entry.id, value === entry.registry ? undefined : value);
                    }}
                  />
                ) : (
                  <>
                    {entry.current && <ShortcutKeys shortcut={entry.current} />}
                    {changed && (
                      <IconButton icon="refresh" size="sm" aria-label={`Volver al atajo del registro de ${entry.label}`} onPress={() => setOverride(entry.id, undefined)} />
                    )}
                    <Button size="sm" variant="ghost" aria-label={`Cambiar el atajo de ${entry.label}`} onPress={() => setRecording(entry.id)}>
                      Cambiar
                    </Button>
                  </>
                )}
              </Setting>
            );
          })}
        </Group>
      ))}

      <Group
        name="shortcuts.autonomy"
        title="Lo que Titi hace sin preguntarte"
        description="Lo que pulsas tú siempre se ejecuta. El nivel rige solo lo que Titi hace por su cuenta."
        footnote={AUTONOMY_ORDER.map((level) => `${AUTONOMY_LABEL[level]}: ${AUTONOMY_HINT[level].toLowerCase()}`).join(' · ')}
      >
        {verbs.map((verb) => (
          <Setting
            key={verb.id}
            icon={verb.icon}
            label={verb.label}
            description={verb.lockedReason ?? (verb.tool ? <span className={styles.mono}>{verb.tool}</span> : undefined)}
          >
            {({ labelId, labelText }) => (
              <Select
                className={styles.selectShort}
                aria-labelledby={labelId} aria-label={labelText}
                size="sm"
                placement="bottom end"
                options={AUTONOMY_ORDER.map((level) => ({
                  id: level,
                  label: AUTONOMY_LABEL[level],
                  meta: level === verb.registry ? 'Registro' : undefined,
                  isDisabled: verb.locked?.includes(level),
                }))}
                selectedKey={verb.current}
                onSelectionChange={(key) => key != null && setLevel(verb.id, key as CommandAutonomy, verb.registry)}
              />
            )}
          </Setting>
        ))}
      </Group>
    </>
  );
}

function VoiceSection({ draft, set, facts, onAction }: SectionProps) {
  const canSetup = useLive('voice.setup');
  const voice = draft.voice;
  const update = (patch: Partial<SettingsValues['voice']>) => set('voice', { ...voice, ...patch });
  const [word, setWord] = useState('');
  const [heard, setHeard] = useState('');
  const [meant, setMeant] = useState('');
  const addWord = () => {
    const next = word.trim();
    if (next && !voice.vocabulary.includes(next)) update({ vocabulary: [...voice.vocabulary, next] });
    setWord('');
  };
  return (
    <>
      <Group title="Reconocimiento">
        <Setting
          icon="mic"
          label="Modelo de voz"
          description={facts.voiceDetail ?? (facts.voiceInstalled ? 'Instalado en este equipo.' : 'Hace falta instalarlo una vez.')}
        >
          {facts.voiceInstalled ? (
            <Status status="done">Instalado</Status>
          ) : !canSetup ? (
            <Status status="attention">Falta</Status>
          ) : (
            <Button size="sm" variant="secondary" icon="download" onPress={() => onAction?.({ type: 'voice.setup' })}>
              Instalar
            </Button>
          )}
        </Setting>
        <Setting name="voice.language" label="Idioma">
          {({ labelId, labelText }) => (
            <Select
              className={styles.select}
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              placement="bottom end"
              options={options([['es-MX', 'Español (México)'], ['es-ES', 'Español (España)'], ['en-US', 'Inglés (EE. UU.)']])}
              selectedKey={voice.language}
              onSelectionChange={(key) => key != null && update({ language: String(key) })}
            />
          )}
        </Setting>
        <Setting name="voice.engine" label="Motor" description="En este equipo no sale nada de tu micrófono.">
          {({ labelId, labelText, descriptionId }) => (
            <Select
              className={styles.select}
              aria-labelledby={labelId} aria-label={labelText}
              aria-describedby={descriptionId}
              size="sm"
              placement="bottom end"
              options={options([['whisper-local', 'Whisper · este equipo'], ['whisper-gpu', 'Whisper · GPU'], ['cloud', 'Proveedor en la nube']])}
              selectedKey={voice.engine}
              onSelectionChange={(key) => key != null && update({ engine: String(key) })}
            />
          )}
        </Setting>
      </Group>

      <Group title="Escucha">
        <Setting name="voice.pause" stacked label="Pausa que cierra una frase" description="Más larga si piensas en voz alta.">
          {({ labelText }) => (
            <Slider
              aria-label={labelText}
              className={styles.slider}
              minValue={300}
              maxValue={2000}
              step={100}
              value={voice.pauseMs}
              onChange={(pauseMs) => update({ pauseMs: pauseMs as number })}
              formatOptions={{ style: 'unit', unit: 'millisecond', unitDisplay: 'short' }}
            />
          )}
        </Setting>
        <Setting name="voice.sensitivity" stacked label="Sensibilidad" description="Más alta oye voces bajas; más baja ignora el ruido de fondo.">
          {({ labelText }) => (
            <Slider
              aria-label={labelText}
              className={styles.slider}
              minValue={0}
              maxValue={100}
              step={5}
              value={voice.sensitivity}
              onChange={(sensitivity) => update({ sensitivity: sensitivity as number })}
              formatOptions={{ style: 'unit', unit: 'percent' }}
            />
          )}
        </Setting>
      </Group>

      <Group title="Vocabulario" description="Palabras que Titi tiene que reconocer aunque no sean del idioma.">
        <Setting name="voice.vocabulary" stacked label="Palabras">
          {({ labelId, labelText }) => (
            <div className={styles.stack}>
              <div className={styles.chips} role="list" aria-labelledby={labelId} aria-label={labelText}>
                {voice.vocabulary.map((item) => (
                  <Chip key={item} role="listitem" dismissLabel={`Quitar ${item}`} onDismiss={() => update({ vocabulary: voice.vocabulary.filter((v) => v !== item) })}>
                    {item}
                  </Chip>
                ))}
              </div>
              <form
                className={styles.inline}
                onSubmit={(event) => {
                  event.preventDefault();
                  addWord();
                }}
              >
                <TextField className={styles.fieldShort} size="sm" aria-label="Palabra nueva" placeholder="Palabra nueva" value={word} onChange={setWord} />
                <Button size="sm" variant="secondary" type="submit" isDisabled={!word.trim()}>
                  Añadir
                </Button>
              </form>
            </div>
          )}
        </Setting>
      </Group>

      <Group name="voice.corrections" title="Correcciones" description="Lo que oye mal y lo que querías decir. Se aplica antes de que el texto llegue al campo.">
        {voice.corrections.map((fix) => (
          <Setting key={fix.heard} label={<>«{fix.heard}» <span className={styles.arrow}>→</span> {fix.meant}</>}>
            <IconButton
              icon="trash"
              size="sm"
              aria-label={`Quitar la corrección de ${fix.heard}`}
              onPress={() => update({ corrections: voice.corrections.filter((c) => c.heard !== fix.heard) })}
            />
          </Setting>
        ))}
        <Setting stacked label="Nueva corrección">
          <form
            className={styles.inline}
            onSubmit={(event) => {
              event.preventDefault();
              if (!heard.trim() || !meant.trim()) return;
              update({ corrections: [...voice.corrections, { heard: heard.trim(), meant: meant.trim() }] });
              setHeard('');
              setMeant('');
            }}
          >
            <TextField className={styles.fieldShort} size="sm" aria-label="Lo que oye" placeholder="Lo que oye" value={heard} onChange={setHeard} />
            <span className={styles.arrow} aria-hidden="true">→</span>
            <TextField className={styles.fieldShort} size="sm" aria-label="Lo que querías decir" placeholder="Lo que querías decir" value={meant} onChange={setMeant} />
            <Button size="sm" variant="secondary" type="submit" isDisabled={!heard.trim() || !meant.trim()}>
              Añadir
            </Button>
          </form>
        </Setting>
      </Group>

      <Group title="Audio">
        <Setting name="voice.nativeAudio" label="Audio nativo" description="Captura directa del sistema, con menos retraso que la del navegador.">
          {({ labelId, labelText, descriptionId }) => (
            <Switch aria-labelledby={labelId} aria-label={labelText} aria-describedby={descriptionId} isSelected={voice.nativeAudio} onChange={(nativeAudio) => update({ nativeAudio })} />
          )}
        </Setting>
        <Setting name="voice.modelsPath" label="Carpeta de modelos">
          <PathValue path={voice.modelsPath} onAction={onAction} />
        </Setting>
      </Group>
    </>
  );
}

function DeviceRow({ device, onChange, onForget }: { device: PairedDevice; onChange: (device: PairedDevice) => void; onForget: () => void }) {
  return (
    <Disclosure
      className={styles.device}
      icon={device.kind === 'android' ? 'phone' : 'browser'}
      title={device.name}
      meta={device.online ? 'En línea' : `Visto ${device.seen}`}
      headingLevel={4}
    >
      <div className={styles.deviceBody}>
        <div className={styles.capabilities} role="group" aria-label={`Qué puede hacer ${device.name}`}>
          {PHONE_CAPABILITIES.map((capability) => (
            <Checkbox
              key={capability.id}
              description={capability.description}
              isSelected={device.capabilities.includes(capability.id)}
              onChange={(on) =>
                onChange({
                  ...device,
                  capabilities: on ? [...device.capabilities, capability.id] : device.capabilities.filter((c) => c !== capability.id),
                })
              }
            >
              {capability.label}
            </Checkbox>
          ))}
        </div>
        <ConfirmDialog
          trigger={<Button size="sm" variant="ghost" icon="trash">Olvidar este dispositivo</Button>}
          tone="danger"
          title={`¿Olvidar ${device.name}?`}
          confirmLabel="Olvidar"
          onConfirm={onForget}
        >
          Deja de recibir avisos y tendrás que emparejarlo otra vez con un código nuevo.
        </ConfirmDialog>
      </div>
    </Disclosure>
  );
}

function PhoneSection({ draft, set, facts, onAction }: SectionProps) {
  const devices = draft.phone.devices;
  const setDevices = (next: readonly PairedDevice[]) => set('phone', { ...draft.phone, devices: next });
  return (
    <>
      <Group title="Emparejar" description="Un solo código para la app de Android y para cualquier navegador de tu red.">
        <div className={styles.pair}>
          <div className={styles.qr} role="img" aria-label="Código QR para emparejar">
            <Icon name="qr" size="lg" />
          </div>
          <div className={styles.pairText}>
            <span className={styles.settingDescription}>Escanéalo con la app, o abre la dirección y escribe el código.</span>
            <code className={styles.pairCode}>{facts.phoneCode.code}</code>
            <span className={styles.path}>
              <code className={styles.code}>{facts.phoneCode.url}</code>
              <IconButton icon="copy" size="sm" aria-label="Copiar la dirección" onPress={() => onAction?.({ type: 'copy', text: facts.phoneCode.url })} />
            </span>
            <span className={styles.meta}>Caduca en {facts.phoneCode.expiresIn}</span>
          </div>
          <Button size="sm" variant="secondary" icon="refresh" onPress={() => onAction?.({ type: 'phone.newCode' })}>
            Código nuevo
          </Button>
        </div>
      </Group>

      <Group title="Dispositivos" description="Cada uno con lo que puede hacer. Lo que no marcas, no lo ve.">
        {devices.length === 0 ? (
          <Setting icon="phone" label="Ninguno todavía" description="Empareja el teléfono con el código de arriba." />
        ) : (
          devices.map((device) => (
            <DeviceRow
              key={device.id}
              device={device}
              onChange={(next) => setDevices(devices.map((d) => (d.id === device.id ? next : d)))}
              onForget={() => {
                setDevices(devices.filter((d) => d.id !== device.id));
                onAction?.({ type: 'phone.forget', device: device.id });
              }}
            />
          ))
        )}
      </Group>
    </>
  );
}

function ConnectionsSection({ draft, set }: SectionProps) {
  const list = draft.connections;
  return (
    <Group title="Servicios" footnote="Los plugins quedan fuera por ahora: cuando vuelvan, tendrán su propia sección.">
      {list.map((connection) => (
        <Setting
          key={connection.id}
          icon={connection.icon}
          label={connection.label}
          description={connection.detail ? `${connection.description} ${connection.detail}.` : connection.description}
          isDisabled={connection.state === 'not-ready'}
        >
          {({ labelId, labelText, descriptionId }) =>
            connection.state === 'not-ready' ? (
              <span className={styles.meta}>Aún no</span>
            ) : (
              <Switch
                aria-labelledby={labelId} aria-label={labelText}
                aria-describedby={descriptionId}
                isSelected={connection.state === 'connected'}
                onChange={(on) =>
                  set('connections', list.map((c) => (c.id === connection.id ? { ...c, state: on ? 'connected' : 'available' } : c)))
                }
              />
            )
          }
        </Setting>
      ))}
    </Group>
  );
}

function DataSection({ draft, set, onAction }: SectionProps) {
  const data = draft.data;
  return (
    <>
      <Group title="Respaldo">
        <Setting
          name="data.export"
          icon="download"
          label="Exportar"
          description={data.lastExport ? `Ajustes, proyectos y lienzos en un archivo. El último, el ${data.lastExport}.` : 'Ajustes, proyectos y lienzos en un archivo.'}
        >
          <Checkbox isSelected={data.includeHistory} onChange={(includeHistory) => set('data', { ...data, includeHistory })}>
            Con el historial
          </Checkbox>
          <Button size="sm" variant="secondary" onPress={() => onAction?.({ type: 'data.export', includeHistory: data.includeHistory })}>
            Exportar…
          </Button>
        </Setting>
        <Setting name="data.import" icon="database" label="Importar" description="Sustituye todo lo de este equipo por lo del archivo.">
          <ConfirmDialog
            trigger={<Button size="sm" variant="secondary">Importar…</Button>}
            tone="danger"
            title="¿Reemplazar todo?"
            confirmLabel="Elegir archivo y reemplazar"
            onConfirm={() => onAction?.({ type: 'data.import' })}
          >
            Los ajustes, proyectos y lienzos de este equipo se pierden. Exporta antes si quieres guardarlos.
          </ConfirmDialog>
        </Setting>
      </Group>
      <Group title="Dónde vive">
        <Setting name="data.folder" label="Carpeta de datos">
          <PathValue path={data.folder} onAction={onAction} />
        </Setting>
      </Group>
    </>
  );
}

function AdvancedSection({ draft, set, facts, onAction }: SectionProps) {
  const showRaw = useLive('advanced.raw');
  const advanced = draft.advanced;
  const update = (patch: Partial<SettingsValues['advanced']>) => set('advanced', { ...advanced, ...patch });
  const raw = useMemo(() => JSON.stringify(draft, null, 2), [draft]);
  return (
    <>
      <Group title="Ventana">
        <Setting name="advanced.onClose" label="Al cerrar la ventana" description="En segundo plano, las sesiones siguen y los avisos llegan.">
          {({ labelId, labelText, descriptionId }) => (
            <Select
              className={styles.select}
              aria-labelledby={labelId} aria-label={labelText}
              aria-describedby={descriptionId}
              size="sm"
              placement="bottom end"
              options={options([['background', 'Seguir en segundo plano'], ['quit', 'Salir']])}
              selectedKey={advanced.onClose}
              onSelectionChange={(key) => key != null && update({ onClose: key as SettingsValues['advanced']['onClose'] })}
            />
          )}
        </Setting>
      </Group>

      <Group title="Recursos">
        <Setting name="advanced.gpu" label="Aceleración por GPU" description="Apágala si el lienzo parpadea con tu controlador. Pide reiniciar.">
          {({ labelId, labelText, descriptionId }) => (
            <Switch aria-labelledby={labelId} aria-label={labelText} aria-describedby={descriptionId} isSelected={advanced.gpu} onChange={(gpu) => update({ gpu })} />
          )}
        </Setting>
        <Setting name="advanced.docker" label="Contexto de Docker" description="Donde se levantan los servicios del proyecto.">
          {({ labelId, labelText }) => (
            <TextField
              className={styles.fieldShort}
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              mono
              value={advanced.dockerContext}
              onChange={(dockerContext) => update({ dockerContext })}
            />
          )}
        </Setting>
        <Setting name="advanced.routing" label="Vistas previas" description="Cómo se abre la vista de cada sesión en el navegador.">
          {({ labelId, labelText }) => (
            <SegmentedControl
              aria-labelledby={labelId} aria-label={labelText}
              size="sm"
              options={[{ id: 'proxy', label: 'Subdominio' }, { id: 'local', label: 'Puerto' }]}
              value={advanced.routing}
              onChange={(routing) => update({ routing })}
            />
          )}
        </Setting>
      </Group>

      <Group title="Acerca de">
        <Setting label="Phantom Workspace" description={`Electron ${facts.version.electron} · harness ${facts.version.harness}`}>
          <code className={styles.code}>{facts.version.app}</code>
        </Setting>
        {facts.diagnostics != null && (
          <Disclosure className={styles.device} title="Diagnóstico" meta="JSON" headingLevel={4}>
            <div className={styles.deviceBody}>
              <TextArea aria-label="Diagnóstico de este equipo" mono isReadOnly rows={10} value={facts.diagnostics} />
              <Button size="sm" variant="ghost" icon="copy" onPress={() => onAction?.({ type: 'copy', text: facts.diagnostics! })}>
                Copiar
              </Button>
            </div>
          </Disclosure>
        )}
        {showRaw && (
          <Disclosure className={styles.device} title="Archivo de ajustes" meta="JSON" headingLevel={4}>
            <div className={styles.deviceBody}>
              <TextArea aria-label="Ajustes en JSON" mono isReadOnly rows={10} value={raw} />
              <Button size="sm" variant="ghost" icon="external" onPress={() => onAction?.({ type: 'raw.open' })}>
                Abrir el archivo
              </Button>
            </div>
          </Disclosure>
        )}
      </Group>

      <Group title="Salir">
        <Setting name="advanced.quit" label="Detener todo y salir" description="Corta las sesiones, las tareas y los servicios del proyecto, y cierra Phantom.">
          <ConfirmDialog
            trigger={<Button size="sm" variant="danger">Detener todo…</Button>}
            tone="danger"
            title="¿Detener todo y salir?"
            confirmLabel="Detener y salir"
            onConfirm={() => onAction?.({ type: 'app.quit' })}
          >
            Lo que esté a medias queda como está: cada sesión se puede reanudar al volver.
          </ConfirmDialog>
        </Setting>
      </Group>
    </>
  );
}

const SECTION_BODY: Record<SettingsSectionId, (props: SectionProps) => ReactNode> = {
  agents: AgentsSection,
  git: GitSection,
  appearance: AppearanceSection,
  notices: NoticesSection,
  shortcuts: ShortcutsSection,
  voice: VoiceSection,
  phone: PhoneSection,
  connections: ConnectionsSection,
  data: DataSection,
  advanced: AdvancedSection,
};

/* ---------- La ventana ---------- */

const list = (labels: string[]) =>
  labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`;

/**
 * El contenido de la ventana de ajustes: barra de secciones, la sección elegida y el borrador. Se monta
 * dentro de `SettingsWindow`; suelto, sirve para stories y para la página de docs.
 *
 * @status alpha
 */
export function Settings({
  values,
  defaultDraft,
  facts,
  onSave,
  onAction,
  section: controlled,
  defaultSection = 'agents',
  onSectionChange,
  onClose,
  message,
  isBusy = false,
  className,
}: SettingsProps) {
  const [saved, setSaved] = useState(values);
  const [draft, setDraft] = useState(defaultDraft ?? values);
  const [inner, setInner] = useState<SettingsSectionId>(defaultSection);
  const [query, setQuery] = useState('');
  const section = controlled ?? inner;
  const titleId = useId();

  useEffect(() => {
    setSaved(values);
    setDraft(defaultDraft ?? values);
  }, [values, defaultDraft]);

  const go = (next: SettingsSectionId) => {
    setInner(next);
    onSectionChange?.(next);
  };
  const set: SectionProps['set'] = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  const dirty = dirtySections(saved, draft);
  const found = searchSections(query);
  const first = found.filter((s) => SETTINGS_SECTIONS.indexOf(s) < SETTINGS_SECTIONS.findIndex((x) => x.id === SETTINGS_SECOND_BLOCK));
  const second = found.filter((s) => !first.includes(s));
  const current = sectionOf(section);
  const Body = SECTION_BODY[section];
  const isLive = useMemo(() => {
    const names = facts.live ? new Set(facts.live) : null;
    return (name: string) => names == null || names.has(name);
  }, [facts.live]);
  const about = facts.sections?.[section];

  /* La apariencia se ve al momento: la ventana se pinta con el borrador. */
  const theme = draft.appearance.theme === 'system' ? undefined : draft.appearance.theme;

  const navItem = (s: (typeof SETTINGS_SECTIONS)[number]) => (
    <RowItem
      key={s.id}
      id={s.id}
      icon={s.icon}
      textValue={s.label}
      meta={dirty.includes(s.id) ? <Badge variant="dot" label="Con cambios" /> : undefined}
    >
      {s.label}
    </RowItem>
  );

  return (
    <I18nProvider locale="es-MX">
    <div
      className={cx(styles.root, className)}
      data-theme={theme}
      data-density={draft.appearance.density === 'compact' ? 'compact' : undefined}
      data-text={draft.appearance.textSize}
      data-keys="settings"
    >
      <nav className={styles.nav} aria-label="Secciones de ajustes">
        <SearchField variant="fill" size="sm" aria-label="Buscar en ajustes" placeholder="Buscar" value={query} onChange={setQuery} />
        {found.length === 0 ? (
          <p className={styles.empty}>Nada con «{query}».</p>
        ) : (
          <RowList
            aria-label="Secciones"
            className={styles.sections}
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[section]}
            onSelectionChange={(keys) => {
              const next = [...keys][0];
              if (next) go(next as SettingsSectionId);
            }}
          >
            {first.length > 0 && <RowSection aria-label="Trabajo">{first.map(navItem)}</RowSection>}
            {second.length > 0 && <RowSection aria-label="Equipo">{second.map(navItem)}</RowSection>}
          </RowList>
        )}
      </nav>

      <section className={styles.main} aria-labelledby={titleId}>
        <div className={styles.header}>
          <div className={styles.headerText}>
            <Heading slot="title" level={2} id={titleId} className={styles.title}>
              {current.label}
            </Heading>
            <p className={styles.summary}>{current.summary}</p>
          </div>
          {onClose && <IconButton icon="x" aria-label="Cerrar ajustes" onPress={onClose} />}
        </div>

        <div className={styles.body}>
          <Live.Provider value={isLive}>
            {about && (
              <Notice tone={about.state === 'off' ? 'warning' : 'info'} title={about.state === 'off' ? 'Esta sección no está conectada' : 'A tener en cuenta'}>
                {about.message}
              </Notice>
            )}
            {about?.state !== 'off' && <Body draft={draft} saved={saved} set={set} facts={facts} onAction={onAction} go={go} />}
          </Live.Provider>
        </div>

        <div className={styles.footer} data-dirty={dirty.length > 0 ? '' : undefined}>
          <p className={styles.draftState} role="status" data-tone={dirty.length === 0 ? message?.tone : undefined}>
            {isBusy ? 'Guardando…' : dirty.length === 0 ? (message?.text ?? 'Todo guardado.') : `Cambios sin guardar en ${list(dirty.map((id) => sectionOf(id).label))}.`}
          </p>
          <Button variant="ghost" size="sm" isDisabled={dirty.length === 0} onPress={() => setDraft(saved)}>
            Descartar
          </Button>
          <Button
            variant="primary"
            size="sm"
            isDisabled={dirty.length === 0 || isBusy}
            onPress={() => {
              setSaved(draft);
              onSave?.(draft);
            }}
          >
            Guardar
          </Button>
        </div>
      </section>
    </div>
    </I18nProvider>
  );
}

export interface SettingsWindowProps extends Omit<SettingsProps, 'onClose' | 'className'> {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * La ventana de ajustes sobre la mesa: un modal grande con velo. La abre `settings.open` y nada más.
 *
 * @status alpha
 */
export function SettingsWindow({ isOpen, onOpenChange, ...rest }: SettingsWindowProps) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable className={styles.overlay}>
      <Modal className={styles.window}>
        <AriaDialog className={styles.dialog} aria-label="Ajustes">
          {({ close }) => <Settings {...rest} onClose={close} />}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
