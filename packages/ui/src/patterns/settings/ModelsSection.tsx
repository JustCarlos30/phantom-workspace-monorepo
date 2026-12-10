/**
 * Ajustes › Modelos: el configurador de `phantom.models.json` del proyecto abierto (escalera por carril, judge y
 * judge barato, planificador, modelos declarados) y los modelos de la propia app (isla de Phantom y títulos). El
 * tope de contexto se enseña, no se edita. Los errores llegan de `facts.models.validate` y se leen junto a lo
 * que señalan; con errores no se puede guardar. Estado: alpha.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Notice } from '../../components/Notice/Notice';
import { Popover } from '../../components/Popover/Popover';
import { SearchField } from '../../components/SearchField/SearchField';
import { Select, SelectOptions, type SelectOption } from '../../components/Select/Select';
import { Switch } from '../../components/Switch/Switch';
import type { SettingsValues } from './model';
import {
  MODEL_LANES,
  capLabel,
  declareModel,
  describeModel,
  describePrice,
  issuesAt,
  searchCatalog,
  setLane,
  starterModelsFile,
  usedAliases,
  variantsFor,
  withModel,
  type CatalogModel,
  type LaneSpec,
  type ModelIssue,
  type ModelLadder,
  type ModelRef,
  type ModelsFacts,
  type ModelsFile,
} from './models';
import { Group, Setting } from './parts';
import * as styles from './Settings.css';

/** Cuántos del catálogo se listan a la vez: el resto aparece al buscar. */
const CATALOG_PAGE = 40;
const NO_VARIANT = '·';
const TIERS = ['1', '2', '3', '4', '5'].map((id) => ({ id, label: `Tier ${id}` }));

/** Los errores y avisos de una ruta, junto a lo que señalan. */
function Issues({ issues }: { issues: readonly ModelIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul className={styles.issues}>
      {issues.map((issue, index) => (
        <li key={`${issue.path}-${index}`} className={styles.issue} data-level={issue.level}>
          <Icon name={issue.level === 'error' ? 'error' : 'warning'} className={styles.issueIcon} />
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  );
}

interface PickerProps {
  file: ModelsFile;
  catalog: readonly CatalogModel[];
  /** Alias elegido. */
  value?: string;
  label: string;
  /** Solo modelos de este cliente (los peldaños de una escalera no cambian de cliente). */
  only?: 'claude' | 'openrouter';
  /** Elige un alias; si viene del catálogo, el archivo ya lo declara. */
  onPick: (alias: string, file: ModelsFile) => void;
}

/** Elegir modelo: los declarados primero y después el catálogo, con búsqueda, ventana y precio. */
function ModelPicker({ file, catalog, value, label, only, onPick }: PickerProps) {
  const [query, setQuery] = useState('');
  const declared = Object.entries(file.models);
  const current = value ? file.models[value] : undefined;
  const fits = (id: string) => only == null || (only === 'claude') === id.startsWith('claude-code/');
  const options = useMemo<SelectOption[]>(() => {
    const byId = new Map(catalog.map((entry) => [entry.id, entry]));
    const mine = declared
      .filter(([alias, entry]) => fits(entry.id) && (!query.trim() || `${alias} ${entry.id}`.toLowerCase().includes(query.trim().toLowerCase())))
      .map(([alias, entry]) => ({ id: `alias:${alias}`, label: alias, meta: `${entry.id} · tier ${entry.tier}`, icon: entry.id.startsWith('claude-code/') ? ('claude' as const) : ('opencode' as const) }));
    const known = new Set(declared.map(([, entry]) => entry.id));
    const found = searchCatalog(catalog, query).filter((entry) => !known.has(entry.id) && fits(entry.id));
    const more = found.slice(0, CATALOG_PAGE).map((entry) => ({
      id: `catalog:${entry.id}`,
      label: entry.id.replace(/^openrouter\//, ''),
      meta: describeModel(byId.get(entry.id)),
      icon: entry.provider === 'claude' ? ('claude' as const) : ('opencode' as const),
    }));
    return [...mine, ...more];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `declared` y `fits` salen de file y only.
  }, [file, catalog, query, only]);
  const total = searchCatalog(catalog, query).length;
  return (
    <Popover
      placement="bottom end"
      aria-label={`Elegir modelo: ${label}`}
      /* Cada apertura empieza sin búsqueda. */
      onOpenChange={(open) => { if (!open) setQuery(''); }}
      trigger={
        <Button size="sm" variant="secondary" iconEnd="chevron-down" className={styles.select} aria-label={`${label}: ${value ?? 'sin elegir'}`}>
          {value ? `${value}${current ? '' : ' (no declarado)'}` : 'Elegir modelo'}
        </Button>
      }
    >
      {(close) => (
        <div className={styles.picker}>
          <SearchField size="sm" aria-label="Buscar modelo" placeholder="Buscar en Claude Code y OpenRouter" value={query} onChange={setQuery} autoFocus />
          {options.length === 0 ? (
            <p className={styles.empty}>Nada con «{query}».</p>
          ) : (
            <SelectOptions
              aria-label="Modelos"
              options={options}
              selectionMode="single"
              selectedKeys={value ? [`alias:${value}`] : []}
              onSelectionChange={(keys) => {
                const key = keys === 'all' ? undefined : [...keys][0];
                if (key == null) return close();
                const id = String(key);
                if (id.startsWith('alias:')) onPick(id.slice('alias:'.length), file);
                else {
                  const entry = catalog.find((item) => item.id === id.slice('catalog:'.length));
                  if (!entry) return;
                  const next = declareModel(file, entry);
                  onPick(next.alias, next.file);
                }
                close();
              }}
            />
          )}
          {total > CATALOG_PAGE && <p className={styles.footnote}>Se ven {CATALOG_PAGE} de {total}: escribe para acotar.</p>}
        </div>
      )}
    </Popover>
  );
}

interface RefRowProps {
  file: ModelsFile;
  catalog: readonly CatalogModel[];
  label: string;
  description?: string;
  value: ModelRef | undefined;
  only?: 'claude' | 'openrouter';
  issues: readonly ModelIssue[];
  onChange: (ref: ModelRef, file: ModelsFile) => void;
  /** Acciones al final de la fila (subir, bajar, quitar). */
  extra?: ReactNode;
}

/** Una fila con modelo y variante: un peldaño, el judge, el planificador. */
function RefRow({ file, catalog, label, description, value, only, issues, onChange, extra }: RefRowProps) {
  const id = value ? file.models[value.model]?.id : undefined;
  const variants = variantsFor(id, catalog);
  const entry = id ? catalog.find((item) => item.id === id) : undefined;
  return (
    <>
      <Setting label={label} description={description ?? (id ? `${id} · ${describeModel(entry)}` : undefined)}>
        <ModelPicker file={file} catalog={catalog} value={value?.model} label={label} only={only} onPick={(alias, next) => onChange(withModel(value, alias, next, catalog), next)} />
        <Select
          className={styles.selectShort}
          aria-label={`Variante de ${label}`}
          size="sm"
          placement="bottom end"
          isDisabled={!value || variants.length === 0}
          options={[{ id: NO_VARIANT, label: variants.length ? 'Sin variante' : 'No tiene' }, ...variants.map((variant) => ({ id: variant, label: variant }))]}
          selectedKey={value?.variant ?? NO_VARIANT}
          onSelectionChange={(key) => {
            if (!value || key == null) return;
            const { variant: _old, ...rest } = value;
            onChange(key === NO_VARIANT ? rest : { ...rest, variant: String(key) }, file);
          }}
        />
        {extra}
      </Setting>
      {issues.length > 0 && <Issues issues={issues} />}
    </>
  );
}

interface LaneProps {
  lane: LaneSpec;
  file: ModelsFile;
  catalog: readonly CatalogModel[];
  issues: readonly ModelIssue[];
  update: (file: ModelsFile) => void;
}

function LaneGroup({ lane, file, catalog, issues, update }: LaneProps) {
  const spec = file.lanes?.[lane.id] ?? {};
  const base = `lanes.${lane.id}`;
  const put = (patch: Partial<typeof spec>, next: ModelsFile = file) => update(setLane(next, lane.id, { ...(next.lanes?.[lane.id] ?? {}), ...patch }));
  const ladder: ModelLadder | undefined = lane.ladder ? spec[lane.ladder] : undefined;
  const rungs = ladder?.ladder ?? [];
  const clientOf = (ref?: ModelRef) => (ref ? (file.models[ref.model]?.id.startsWith('claude-code/') ? 'claude' : 'openrouter') : undefined);
  const firstClient = clientOf(rungs[0]);
  const setRungs = (next: ModelRef[], nextFile: ModelsFile = file) =>
    lane.ladder && put({ [lane.ladder]: next.length ? { ...ladder, ladder: next } : undefined }, nextFile);
  const judge = spec.judge;
  const roleLabel = lane.ladder === 'children' ? 'Hijos' : 'Ejecutor';
  return (
    <Group
      title={lane.label}
      description={lane.description}
      footnote={issuesAt(issues, base).length ? undefined : rungs.length > 1 ? 'Si los checks se agotan o el judge rechaza, la tarea sube al siguiente peldaño en la misma sesión.' : undefined}
    >
      {lane.ladder && (
        <>
          {rungs.length === 0 && <Setting label={`${roleLabel}: sin escalera`} description="Sin peldaños, el harness usa el modelo que traiga el contrato o el de la CLI." isDisabled />}
          {rungs.map((rung, index) => (
            <RefRow
              key={index}
              file={file}
              catalog={catalog}
              label={`${roleLabel} · peldaño ${index + 1}`}
              value={rung}
              only={index > 0 ? firstClient : undefined}
              issues={issuesAt(issues, `${base}.${lane.ladder}.ladder[${index}]`)}
              onChange={(ref, next) => setRungs(rungs.map((item, at) => (at === index ? ref : item)), next)}
              extra={
                <>
                  <IconButton icon="chevron-up" size="sm" variant="ghost" aria-label={`Subir peldaño ${index + 1}`} isDisabled={index === 0}
                    onPress={() => setRungs(rungs.map((item, at) => (at === index - 1 ? rungs[index]! : at === index ? rungs[index - 1]! : item)))} />
                  <IconButton icon="trash" size="sm" variant="ghost" aria-label={`Quitar peldaño ${index + 1}`} onPress={() => setRungs(rungs.filter((_, at) => at !== index))} />
                </>
              }
            />
          ))}
          <Setting label="Añadir peldaño" description="Cada peldaño es igual o más fuerte que el anterior y usa el mismo cliente.">
            <Button size="sm" variant="ghost" icon="plus"
              onPress={() => {
                const last = rungs.at(-1);
                const alias = last?.model ?? Object.keys(file.models)[0];
                if (alias) setRungs([...rungs, withModel(last, alias, file, catalog)]);
              }}
            >
              Añadir
            </Button>
          </Setting>
          <Issues issues={issues.filter((issue) => issue.path === `${base}.${lane.ladder}.ladder` || issue.path.startsWith(`${base}.${lane.ladder}.start`))} />
        </>
      )}
      {judge ? (
        <>
          <RefRow
            file={file}
            catalog={catalog}
            label="Judge"
            value={judge}
            issues={issuesAt(issues, `${base}.judge`).filter((issue) => !issue.path.startsWith(`${base}.judge.cascade`))}
            onChange={(ref, next) => put({ judge: { ...judge, ...ref, ...(ref.variant ? {} : { variant: undefined }) } }, next)}
            extra={<IconButton icon="trash" size="sm" variant="ghost" aria-label={`Quitar el judge de ${lane.label}`} onPress={() => put({ judge: undefined })} />}
          />
          {lane.cascade && (
            <Setting label="Judge barato primero" description="Corre antes un judge más barato; si aprueba todo, el del carril no corre.">
              {({ labelId, labelText }) => (
                <Switch aria-labelledby={labelId} aria-label={labelText} isSelected={judge.cascade != null}
                  onChange={(on) => put({ judge: { ...judge, cascade: on ? { first: { model: rungs[0]?.model ?? judge.model, variant: 'low' } } : undefined } })} />
              )}
            </Setting>
          )}
          {lane.cascade && judge.cascade && (
            <RefRow
              file={file}
              catalog={catalog}
              label="Judge barato"
              value={judge.cascade.first}
              issues={issuesAt(issues, `${base}.judge.cascade`)}
              onChange={(ref, next) => put({ judge: { ...judge, cascade: { first: ref } } }, next)}
            />
          )}
          {lane.auto && (
            <Setting label="Judge automático" description="Un cambio sin judge recibe uno ligero si toca 20 líneas o 3 archivos.">
              {({ labelId, labelText }) => (
                <Switch aria-labelledby={labelId} aria-label={labelText} isSelected={judge.auto != null && judge.auto !== false}
                  onChange={(on) => put({ judge: { ...judge, auto: on ? (typeof judge.auto === 'object' ? judge.auto : { minChangedLines: 20, minFiles: 3 }) : undefined } })} />
              )}
            </Setting>
          )}
          {lane.retry && (
            <Setting label="Repetir solo los hijos señalados" description="Si el judge rechaza hijos concretos, se rehacen esos con su objeción.">
              {({ labelId, labelText }) => (
                <Switch aria-labelledby={labelId} aria-label={labelText} isSelected={judge.retryChildren != null && judge.retryChildren !== false}
                  onChange={(on) => put({ judge: { ...judge, retryChildren: on ? true : undefined } })} />
              )}
            </Setting>
          )}
        </>
      ) : (
        <Setting label="Sin judge" description="Nadie revisa el parche salvo que el contrato o la política lo pidan.">
          <Button size="sm" variant="ghost" icon="plus" onPress={() => {
            const alias = rungs.at(-1)?.model ?? Object.keys(file.models)[0];
            if (alias) put({ judge: withModel(undefined, alias, file, catalog) });
          }}>
            Añadir judge
          </Button>
        </Setting>
      )}
    </Group>
  );
}

interface ModelsSectionProps {
  draft: SettingsValues;
  set: <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => void;
  facts?: ModelsFacts;
}

export function ModelsSection({ draft, set, facts }: ModelsSectionProps) {
  const models = draft.models;
  const catalog = facts?.catalog ?? [];
  const file = models.file;
  const issues = useMemo(() => [...(file && facts?.validate ? facts.validate(file) : []), ...(facts?.saveIssues ?? [])], [file, facts]);
  const update = (next: ModelsFile | null) => set('models', { ...models, file: next });
  const setApp = (patch: Partial<SettingsValues['models']['app']>) => set('models', { ...models, app: { ...models.app, ...patch } });
  const used = file ? usedAliases(file) : new Set<string>();
  const openRouter = catalog.filter((entry) => entry.provider === 'openrouter');
  const lightOptions: SelectOption[] = useMemo(() => {
    const cheap = [...openRouter].filter((entry) => entry.price).sort((a, b) => a.price!.input - b.price!.input).slice(0, 30);
    const ids = new Set([models.app.titleModel, ...cheap.map((entry) => entry.id)]);
    return [...ids].map((id) => ({ id, label: id.replace(/^openrouter\//, ''), meta: describeModel(catalog.find((entry) => entry.id === id)), icon: 'opencode' as const }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openRouter sale de catalog.
  }, [catalog, models.app.titleModel]);
  const coordinatorOptions: SelectOption[] = useMemo(() => {
    const claude = catalog.filter((entry) => entry.provider === 'claude').map((entry) => entry.id.replace(/^claude-code\//, ''));
    const ids = new Set([...claude.map((alias) => `claude|${alias}`), ...lightOptions.map((option) => `opencode|${option.id}`), `${models.app.coordinator.provider}|${models.app.coordinator.model}`]);
    return [...ids].map((id) => {
      const [provider, model] = id.split('|') as ['claude' | 'opencode', string];
      return { id, label: provider === 'claude' ? `Claude Code · ${model}` : `OpenCode · ${model.replace(/^openrouter\//, '')}`, icon: provider };
    });
  }, [catalog, lightOptions, models.app.coordinator]);

  return (
    <>
      {facts?.state === 'no-project' && <Notice tone="info" title="Sin proyecto abierto">Abre un proyecto: los carriles se guardan en su phantom.models.json.</Notice>}
      {facts?.state === 'unreadable' && <Notice tone="warning" title="No se puede editar phantom.models.json">{facts.note}</Notice>}
      {facts?.state !== 'unreadable' && facts?.note && <Notice tone="danger" title="No se guardó phantom.models.json">{facts.note}</Notice>}
      {facts?.catalogNote && <Notice tone="info" title="Solo modelos de Claude Code">{facts.catalogNote}</Notice>}

      <Group title="Tope de contexto" description="Lo que cada sesión lee por turno (entrada y caché, sin la salida).">
        <Setting icon="gauge" label={`${capLabel(facts?.contextCap ?? 140000)} por sesión`}
          description="Aviso al 75 % y, al terminar el turno que lo cruza, la sesión se compacta sola. Vale para Claude Code y OpenCode, en la app y en el harness. Lo decidió Carlos el 2026-12-10; no se cambia aquí." />
      </Group>

      {file == null && facts?.state !== 'unreadable' && facts?.state !== 'no-project' && (
        <Group title="phantom.models.json" description="Este proyecto todavía no declara modelos por carril: el harness usa los de siempre (Claude Haiku para planificar, el modelo de la CLI para ejecutar).">
          <Setting label="Crear el archivo" description={facts?.path ?? undefined}>
            <Button size="sm" variant="secondary" icon="plus" onPress={() => update(starterModelsFile())}>Empezar con Claude Code</Button>
          </Setting>
        </Group>
      )}

      {file && (
        <>
          <Group title="Planificador" description="Quien parte un encargo en tareas antes de ejecutarlas." footnote={facts?.path ? <span className={styles.mono}>{facts.path}</span> : undefined}>
            <RefRow file={file} catalog={catalog} label="Planificador" value={file.planner} issues={issuesAt(issues, 'planner')}
              onChange={(ref, next) => update({ ...next, planner: ref })} />
          </Group>

          {MODEL_LANES.map((lane) => (
            <LaneGroup key={lane.id} lane={lane} file={file} catalog={catalog} issues={issues} update={update} />
          ))}

          <Group title="Modelos declarados" description="Alias que usan los carriles: su id, su tier y su precio. Al elegir uno del catálogo se declara solo.">
            {Object.entries(file.models).map(([alias, entry]) => (
              <div key={alias}>
                <Setting
                  lead={<Icon name={entry.id.startsWith('claude-code/') ? 'claude' : 'opencode'} className={styles.settingIcon} />}
                  label={<span className={styles.mono}>{alias}</span>}
                  description={`${entry.id} · ${describePrice(entry.price)}`}
                >
                  <Select className={styles.selectShort} aria-label={`Tier de ${alias}`} size="sm" placement="bottom end" options={TIERS}
                    selectedKey={String(entry.tier)}
                    onSelectionChange={(key) => key != null && update({ ...file, models: { ...file.models, [alias]: { ...entry, tier: Number(key) } } })} />
                  <IconButton icon="trash" size="sm" variant="ghost" aria-label={used.has(alias) ? `${alias} está en uso` : `Quitar ${alias}`} isDisabled={used.has(alias)}
                    onPress={() => { const { [alias]: _gone, ...rest } = file.models; update({ ...file, models: rest }); }} />
                </Setting>
                <Issues issues={issuesAt(issues, `models.${alias}`)} />
              </div>
            ))}
            <Issues issues={issues.filter((issue) => issue.path === 'models' || issue.path === '' || issue.path.startsWith('escalation') || issue.path.startsWith('profiles') || issue.path.startsWith('prices'))} />
          </Group>
        </>
      )}

      <Group title="Modelos de la app" description="Se guardan en este equipo, no en el proyecto.">
        <Setting name="models.app" label="Isla de Phantom" description="La conversación de abajo: coordina la mesa con pedidos cortos. Se aplica al empezar o reiniciar su hilo.">
          {({ labelId, labelText }) => (
            <Select className={styles.select} aria-labelledby={labelId} aria-label={labelText} size="sm" placement="bottom end" options={coordinatorOptions}
              selectedKey={`${models.app.coordinator.provider}|${models.app.coordinator.model}`}
              onSelectionChange={(key) => {
                if (key == null) return;
                const [provider, model] = String(key).split('|') as ['claude' | 'opencode', string];
                setApp({ coordinator: { provider, model } });
              }} />
          )}
        </Setting>
        <Setting name="models.app" label="Títulos con OpenCode" description="Modelo ligero de OpenRouter que pone nombre a una sesión de OpenCode con su primer mensaje. Las de Claude Code usan Haiku.">
          {({ labelId, labelText }) => (
            <Select className={styles.select} aria-labelledby={labelId} aria-label={labelText} size="sm" placement="bottom end" options={lightOptions}
              selectedKey={models.app.titleModel} onSelectionChange={(key) => key != null && setApp({ titleModel: String(key) })} />
          )}
        </Setting>
      </Group>
    </>
  );
}

/** Errores (no avisos) del borrador de modelos: con alguno, no se puede guardar. */
export function modelErrors(values: SettingsValues, facts?: ModelsFacts): ModelIssue[] {
  if (!values.models.file || !facts?.validate) return [];
  return facts.validate(values.models.file).filter((issue) => issue.level === 'error');
}
