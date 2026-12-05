/**
 * Temas: ejes y temas leídos de su definición, y una vista previa que aplica el tema a un recuadro
 * local con `applyTheme` (no toca el tema de Storybook). Solo Storybook.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { applyTheme, customThemes, DEFAULT_SETTINGS, listThemes, type ThemeSettings } from '../theme/index.ts';
import { compositionAxes, userAxes, type Axis } from '../tokens/index.ts';
import * as css from './catalog.css';

function AxisTable({ axes, label }: { axes: Record<string, Axis>; label: string }) {
  return (
    <div className={css.tableWrap} tabIndex={0} role="region" aria-label={label}>
      <table className={css.table}>
        <thead>
          <tr>
            <th className={css.th} scope="col">Atributo</th>
            <th className={css.th} scope="col">Opciones</th>
            <th className={css.th} scope="col">Tokens que cambia</th>
            <th className={css.th} scope="col">Para qué</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(axes).map((a) => {
            const touched = new Set(Object.values(a.options).flatMap((o) => Object.keys(o)));
            return (
              <tr key={a.attribute}>
                <td className={css.td}><code className={css.mono}>data-{a.attribute}</code></td>
                <td className={css.td}>
                  <code className={css.mono}>
                    {Object.keys(a.options).map((o) => (o === '' ? '(presente)' : o === a.default ? `${o} (por defecto)` : o)).join(' · ')}
                  </code>
                </td>
                <td className={`${css.td} ${css.muted}`}><code className={css.mono}>{[...touched].join(', ')}</code></td>
                <td className={`${css.td} ${css.muted}`}>{a.description}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ThemeAxes() {
  return (
    <div className={css.page} data-theme="dark">
      <AxisTable axes={userAxes} label="Ejes de usuario" />
      <AxisTable axes={compositionAxes} label="Ejes de composición" />
    </div>
  );
}

export function ThemeList() {
  return (
    <div className={css.page} data-theme="dark">
      <div className={css.tableWrap} tabIndex={0} role="region" aria-label="Temas">
        <table className={css.table}>
          <thead>
            <tr>
              <th className={css.th} scope="col">Id</th>
              <th className={css.th} scope="col">Nombre</th>
              <th className={css.th} scope="col">Base</th>
              <th className={css.th} scope="col">Cambia</th>
              <th className={css.th} scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {listThemes().map((t) => {
              const custom = customThemes.find((c) => c.id === t.id);
              return (
                <tr key={t.id}>
                  <td className={css.td}><code className={css.mono}>{t.id}</code></td>
                  <td className={css.td}>{t.label}</td>
                  <td className={css.td}><code className={css.mono}>{t.base}</code></td>
                  <td className={`${css.td} ${css.muted}`}>
                    <code className={css.mono}>{custom ? Object.keys(custom.overrides).join(', ') : 'esquema base'}</code>
                  </td>
                  <td className={`${css.td} ${css.status[custom?.status ?? 'stable']}`}>{custom?.status ?? 'stable'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const AMBIENTS = Object.keys(userAxes.ambient.options) as ThemeSettings['ambient'][];

/** Vista previa en vivo: el tema se aplica solo a este recuadro. */
export function ThemePreview() {
  const [settings, setSettings] = useState<ThemeSettings>({ ...DEFAULT_SETTINGS, theme: 'dark' });
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!box.current) return;
    const custom = customThemes.find((t) => t.id === settings.theme);
    const scheme = custom ? custom.base : settings.theme === 'light' ? 'light' : 'dark';
    applyTheme({ ...settings, scheme, activeTheme: custom ? custom.id : scheme }, box.current);
  }, [settings]);

  const set = (patch: Partial<ThemeSettings>) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <div className={css.page} data-theme="dark">
      <div className={css.filters}>
        <select className={css.input} aria-label="Tema" value={settings.theme} onChange={(e) => set({ theme: e.target.value })}>
          {listThemes().map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <select className={css.input} aria-label="Ambiente" value={settings.ambient} onChange={(e) => set({ ambient: e.target.value as ThemeSettings['ambient'] })}>
          {AMBIENTS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <select className={css.input} aria-label="Densidad" value={settings.density} onChange={(e) => set({ density: e.target.value as ThemeSettings['density'] })}>
          <option value="comfortable">Holgada</option>
          <option value="compact">Compacta</option>
        </select>
        <select className={css.input} aria-label="Familia" value={settings.sans} onChange={(e) => set({ sans: e.target.value as ThemeSettings['sans'] })}>
          {Object.keys(userAxes.sans.options).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      <div ref={box} className={css.preview}>
        <div className={css.previewRow}>
          <span className={css.chip}>Ambiente</span>
          <span className={css.muted}>Texto secundario sobre el lienzo</span>
        </div>
        <div className={css.card}>
          <strong>Nodo sobre el lienzo</strong>
          <span className={css.muted}>surface + shadow-raised · el ambiente tiñe el fondo</span>
          <code className={css.mono}>npm run verify</code>
        </div>
      </div>
    </div>
  );
}
