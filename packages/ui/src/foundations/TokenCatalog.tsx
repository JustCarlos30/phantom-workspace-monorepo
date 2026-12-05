/**
 * Catálogo de tokens: lee el registro (src/tokens), así que nunca se desincroniza con lo que se
 * emite. Solo Storybook.
 */
import { useDeferredValue, useMemo, useState } from 'react';
import { registry, type Category, type RegistryEntry, type Scope, type Status } from '../tokens/index.ts';
import * as css from './catalog.css';

const CATEGORY_LABEL: Record<Category, string> = {
  color: 'Color',
  material: 'Material',
  typography: 'Tipografía',
  space: 'Espacio',
  shape: 'Forma',
  motion: 'Movimiento',
  layer: 'Capas',
  canvas: 'Lienzo',
};

const SCOPE_LABEL: Record<Scope, string> = {
  theme: 'cambia con el tema',
  ambient: 'deriva del ambiente',
  font: 'deriva de la familia',
  root: 'fijo',
};

const STATUSES: Status[] = ['stable', 'beta', 'alpha', 'deprecated'];

const isColorish = (t: RegistryEntry) => t.category === 'color' && !/amount|opacity|halo/.test(t.name);

function Value({ token, theme, value }: { token: RegistryEntry; theme?: 'light' | 'dark'; value: string }) {
  return (
    <span className={css.valueCell}>
      {isColorish(token) && (
        // La muestra se pinta dentro de su tema para que las referencias (var(--ph-…)) se resuelvan ahí.
        <span data-theme={theme} className={css.swatch} style={{ background: `var(${token.cssVar})` }} />
      )}
      <code className={css.mono}>{value}</code>
    </span>
  );
}

export function TokenCatalog({ category: initialCategory }: { category?: Category }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>(initialCategory ?? 'all');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const deferredQuery = useDeferredValue(query);

  const rows = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return registry.filter(
      (t) =>
        (category === 'all' || t.category === category) &&
        (status === 'all' || t.status === status) &&
        (!q || t.name.includes(q) || (t.description ?? '').toLowerCase().includes(q)),
    );
  }, [deferredQuery, category, status]);

  const counts = useMemo(() => {
    const byCategory = new Map<Category, number>();
    const byStatus = new Map<Status, number>();
    for (const t of registry) {
      byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + 1);
      byStatus.set(t.status, (byStatus.get(t.status) ?? 0) + 1);
    }
    return { byCategory, byStatus };
  }, []);

  return (
    <div className={css.page} data-theme="dark">
      <ul className={css.summary} aria-label="Resumen del registro">
        <li className={css.stat}>
          <span className={css.statValue}>{registry.length}</span>
          <span className={css.statLabel}>tokens</span>
        </li>
        {[...counts.byCategory].map(([c, n]) => (
          <li key={c} className={css.stat}>
            <span className={css.statValue}>{n}</span>
            <span className={css.statLabel}>{CATEGORY_LABEL[c]}</span>
          </li>
        ))}
        {STATUSES.filter((s) => s !== 'stable').map((s) => (
          <li key={s} className={css.stat}>
            <span className={`${css.statValue} ${css.status[s]}`}>{counts.byStatus.get(s) ?? 0}</span>
            <span className={css.statLabel}>{s}</span>
          </li>
        ))}
      </ul>

      <div className={css.filters}>
        <input
          className={css.input}
          type="search"
          placeholder="Buscar por nombre o descripción"
          aria-label="Buscar token"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className={css.input} aria-label="Categoría" value={category} onChange={(e) => setCategory(e.target.value as Category | 'all')}>
          <option value="all">Todas las categorías</option>
          {Object.entries(CATEGORY_LABEL).map(([c, label]) => (
            <option key={c} value={c}>{label}</option>
          ))}
        </select>
        <select className={css.input} aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value as Status | 'all')}>
          <option value="all">Todos los estados</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <span className={css.muted} aria-live="polite">{rows.length} resultados</span>
      </div>

      <div className={css.tableWrap} tabIndex={0} role="region" aria-label="Tokens">
        <table className={css.table}>
          <thead>
            <tr>
              <th className={css.th} scope="col">Token</th>
              <th className={css.th} scope="col">Claro</th>
              <th className={css.th} scope="col">Oscuro</th>
              <th className={css.th} scope="col">Descripción</th>
              <th className={css.th} scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.name}>
                <td className={css.td}>
                  <code className={css.mono}>{t.cssVar}</code>
                  <div className={css.muted}>
                    {CATEGORY_LABEL[t.category]} · {SCOPE_LABEL[t.scope]}
                  </div>
                </td>
                {t.light !== undefined && t.dark !== undefined ? (
                  <>
                    <td className={css.td}><Value token={t} theme="light" value={t.light} /></td>
                    <td className={css.td}><Value token={t} theme="dark" value={t.dark} /></td>
                  </>
                ) : (
                  <td className={css.td} colSpan={2}><Value token={t} value={t.value ?? ''} /></td>
                )}
                <td className={`${css.td} ${css.muted}`}>{t.description ?? '—'}</td>
                <td className={`${css.td} ${css.status[t.status]}`}>{t.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
