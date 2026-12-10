/**
 * El cableado de Ajustes con la mesa, fuera de `Mesa.tsx`. En Electron con host: lee la foto del main al abrir,
 * detecta proveedores aparte (tarda), reparte cada guardado a su dueño y dice en el pie de la ventana lo que
 * pasó. Sin puente (la demo de Storybook): los datos de la fuente, como antes.
 *
 * También entrega los atajos reasignados desde el arranque, para `CommandProvider`.
 */
import type { CommandId, Provider } from '@ds/patterns/mesa';
import type { SettingsAction, SettingsFacts, SettingsProps, SettingsValues } from '@ds/patterns/settings';
import { validShortcutOverrides } from '@ds/patterns/mesa';
import { themeStore } from '@ds/theme';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MesaSource } from '../../data';
import { modelsFacts, modelsFileChange, sessionDefaultsChange, settingsChange, settingsFacts, settingsValues, type ProvidersReading, type SessionDefaultsReading } from '../../data/settings';
import type { ModelIssue } from '../../../shared/models-file';
import type { ModelsSnapshot } from '../../../shared/models';
import type { DesktopPreferences, SettingsSnapshot } from '../../../shared/settings';

export interface SettingsDeskView {
  isOpen: boolean;
  setOpen(open: boolean): void;
  /** Abre la ventana con lo guardado recién leído. */
  open(): void;
  /** Atajos reasignados vigentes (ya sin los que chocan). */
  shortcuts: Partial<Record<CommandId, string>>;
  /** Lo que recibe `SettingsWindow`. */
  window: Pick<SettingsProps, 'values' | 'facts' | 'onSave' | 'onAction' | 'message' | 'isBusy'>;
}

const NO_SHORTCUTS: Partial<Record<CommandId, string>> = {};
const text = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const appearanceNow = (): Pick<SettingsValues['appearance'], 'theme' | 'density'> => {
  const { theme, density } = themeStore.get();
  return { theme: theme === 'light' || theme === 'dark' ? theme : 'system', density };
};

export function useSettingsDesk(source: MesaSource, usage: readonly Provider[], fail: (error: unknown) => void): SettingsDeskView {
  const bridge = source.mode === 'host' && typeof window !== 'undefined' ? window.phantom?.settings : undefined;
  const [isOpen, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<SettingsSnapshot>();
  const [preferences, setPreferences] = useState<DesktopPreferences>();
  const [reading, setReading] = useState<ProvidersReading>({ state: 'loading' });
  const [message, setMessage] = useState<SettingsProps['message']>();
  const [busy, setBusy] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(false);
  /* Permisos predeterminados del proyecto: salen de la foto del proyecto, no de la de ajustes. */
  const project = bridge && typeof window !== 'undefined' ? window.phantom?.workspace : undefined;
  const [sessionDefaults, setSessionDefaults] = useState<SessionDefaultsReading>();
  const readDefaults = useCallback(async () => {
    if (!project?.setSessionDefaults) return;
    const state = await project.snapshot();
    if (alive.current) setSessionDefaults(state.project && state.extras ? { project: state.project.name, mode: state.extras.defaultPermissionMode } : undefined);
  }, [project]);
  /* Configurador de modelos: phantom.models.json del proyecto, catálogo y modelos de la app (`models:*`). */
  const modelsBridge = bridge && typeof window !== 'undefined' ? window.phantom?.models : undefined;
  const [models, setModels] = useState<ModelsSnapshot>();
  const [modelsSave, setModelsSave] = useState<{ issues: ModelIssue[]; note?: string }>({ issues: [] });
  const readModels = useCallback(async () => {
    if (!modelsBridge) return;
    const next = await modelsBridge.read();
    if (alive.current) { setModels(next); setModelsSave({ issues: [] }); }
  }, [modelsBridge]);
  /* Sube cuando cambia el tema: los valores de apariencia salen de él. */
  const [themeTick, setThemeTick] = useState(0);
  const [demo, setDemo] = useState<SettingsValues>(() => ({ ...source.settings.saved, appearance: { ...source.settings.saved.appearance, ...appearanceNow() } }));
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /* Al arrancar: las preferencias del perfil, para que los atajos reasignados valgan sin abrir Ajustes. */
  useEffect(() => {
    if (!bridge) return;
    void bridge.preferences().then(next => { if (alive.current) setPreferences(next); }, fail);
  }, [bridge, fail]);

  const accept = useCallback((next: SettingsSnapshot) => { setSnapshot(next); setPreferences(next.preferences); }, []);
  const detect = useCallback((force: boolean) => {
    if (!bridge) return;
    setReading(current => (current.state === 'ready' && !force ? current : { state: 'loading' }));
    void bridge.providers(force).then(
      value => { if (alive.current) setReading({ state: 'ready', value }); },
      error => { if (alive.current) setReading({ state: 'failed', reason: text(error) }); },
    );
  }, [bridge]);

  const open = useCallback(() => {
    if (!bridge) return setOpen(true);
    setMessage(undefined);
    void Promise.all([bridge.read(), readDefaults().catch(() => { if (alive.current) setSessionDefaults(undefined); }), readModels().catch(() => { if (alive.current) setModels(undefined); })]).then(([next]) => {
      if (!alive.current) return;
      accept(next); setOpen(true);
      if (next.host.ok) detect(false); else setReading({ state: 'failed', reason: next.host.reason });
    }, fail);
  }, [bridge, accept, detect, fail, readDefaults, readModels]);

  const values = useMemo<SettingsValues>(
    () => (bridge && snapshot ? settingsValues(snapshot, { ...appearanceNow(), includeHistory, now: Date.now(), ...(sessionDefaults ? { sessionDefaults } : {}), ...(models ? { models } : {}) }) : demo),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- themeTick: el tema vive fuera de React.
    [bridge, snapshot, includeHistory, themeTick, demo, sessionDefaults, models],
  );
  const facts = useMemo<SettingsFacts>(() => {
    if (bridge && snapshot) {
      const base = settingsFacts(snapshot, reading, usage, sessionDefaults !== undefined);
      const forModels = modelsFacts(models, modelsSave.issues, modelsSave.note);
      return forModels ? { ...base, models: forModels, live: [...(base.live ?? []), 'models.app'] } : base;
    }
    const base = source.settings.facts;
    return { ...base, version: { ...base.version, electron: (typeof window !== 'undefined' ? window.phantom?.versions.electron : undefined) ?? base.version.electron } };
  }, [bridge, snapshot, reading, usage, source, sessionDefaults, models, modelsSave]);

  const onSave = useCallback((next: SettingsValues) => {
    /* La apariencia cambia el tema de verdad, que la guarda en este equipo. */
    themeStore.set({ theme: next.appearance.theme, density: next.appearance.density });
    setThemeTick(tick => tick + 1);
    if (!bridge || !snapshot) { setDemo(next); source.saveSettings(next); return; }
    setIncludeHistory(next.data.includeHistory);
    let change;
    try { change = settingsChange(values, next); } catch (error) { setMessage({ tone: 'danger', text: text(error) }); return; }
    const defaults = sessionDefaultsChange(values, next);
    const modelsFile = modelsFileChange(values, next);
    if (Object.keys(change).length === 0 && defaults === undefined && modelsFile === undefined) { setMessage({ tone: 'info', text: 'Guardado.' }); return; }
    setBusy(true);
    /* Los permisos del proyecto van por su puente; un rechazo se dice junto a lo demás y no impide guardar el resto. */
    const savingDefaults: Promise<string[]> = defaults === undefined || !project?.setSessionDefaults ? Promise.resolve([])
      : project.setSessionDefaults(defaults).then(() => [], error => [`Permisos de las sesiones: ${text(error)}`]).then(async errors => { await readDefaults().catch(() => {}); return errors; });
    /* phantom.models.json va por su canal: el main lo valida otra vez y solo lo escribe si no tiene errores. */
    const savingModels: Promise<string[]> = modelsFile === undefined || !modelsBridge ? Promise.resolve([])
      : modelsBridge.save({ document: modelsFile, revision: models?.revision ?? null }).then(result => {
        if (!alive.current) return [];
        if (result.saved) { setModels(result.snapshot); setModelsSave({ issues: [] }); return []; }
        setModelsSave({ issues: result.issues, note: result.message });
        return [`Modelos: ${result.message}`];
      }, error => [`Modelos: ${text(error)}`]);
    const saving = Object.keys(change).length === 0 ? bridge.read().then(snapshot => ({ snapshot, errors: [] as string[] })) : bridge.save(change);
    void Promise.all([saving, savingDefaults, savingModels]).then(async ([saved, more, fromModels]) => {
      if (!alive.current) return;
      /* Los modelos de la app viven en las preferencias: tras guardarlas, la sección relee lo que quedó en vigor. */
      if (change.preferences?.models && modelsFile === undefined) await readModels().catch(() => {});
      const result = { snapshot: saved.snapshot, errors: [...saved.errors, ...more, ...fromModels] };
      accept(result.snapshot);
      setMessage(result.errors.length ? { tone: 'danger', text: `No se guardó todo. ${result.errors.join(' · ')}` } : { tone: 'info', text: 'Guardado.' });
      if (change.policy && result.snapshot.host.ok) detect(true);
    }, error => {
      if (!alive.current) return;
      setMessage({ tone: 'danger', text: `No se pudo guardar: ${text(error)}` });
      // Lo que la ventana enseña vuelve a ser lo que de verdad quedó guardado.
      void bridge.read().then(next => { if (alive.current) accept(next); }, () => {});
    }).finally(() => { if (alive.current) setBusy(false); });
  }, [bridge, snapshot, values, source, accept, detect, project, readDefaults, modelsBridge, models, readModels]);

  const onAction = useCallback((action: SettingsAction) => {
    if (!bridge) return;
    const run = (work: Promise<string | void>) => {
      void work.then(done => { if (alive.current && done) setMessage({ tone: 'info', text: done }); }, error => { if (alive.current) setMessage({ tone: 'danger', text: text(error) }); });
    };
    if (action.type === 'provider.rescan') return detect(true);
    if (action.type === 'copy') return run(navigator.clipboard.writeText(action.text).then(() => 'Copiado.'));
    if (action.type === 'folder.open') return run(bridge.openFolder('data'));
    if (action.type === 'data.export') return run(bridge.exportData(action.includeHistory).then(async result => {
      if (!result.saved) return 'Exportación cancelada: no se guardó ningún archivo.';
      accept(await bridge.read());
      return `Exportación guardada en ${result.path}`;
    }));
    if (action.type === 'data.import') return run(bridge.importData().then(async result => {
      if (!result.imported) return 'Importación cancelada: no cambió nada.';
      accept(await bridge.read());
      return `Datos importados de ${result.path}`;
    }));
    if (action.type === 'app.quit') return run(bridge.shutdown());
    setMessage({ tone: 'danger', text: 'Esa acción todavía no está conectada a esta mesa.' });
  }, [bridge, detect, accept]);

  const shortcuts = useMemo(() => {
    if (!bridge) return demo.shortcuts.overrides;
    return preferences ? validShortcutOverrides(preferences.shortcuts).overrides : NO_SHORTCUTS;
  }, [bridge, preferences, demo]);

  return { isOpen, setOpen, open, shortcuts, window: { values, facts, onSave, onAction, message, isBusy: busy } };
}
