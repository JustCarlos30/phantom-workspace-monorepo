import type { ReactNode } from 'react';
import './specimen.css';

export type PairTheme = 'light' | 'dark';

const THEMES: [PairTheme, string][] = [
  ['dark', 'Oscuro'],
  ['light', 'Claro'],
];

/** Renderiza sus hijos dos veces: una columna en claro y otra en oscuro. */
export function ThemePair({ children }: { children: ReactNode | ((theme: PairTheme) => ReactNode) }) {
  return (
    <div className="spec-pair">
      {THEMES.map(([theme, label]) => (
        <div key={theme} className="spec-pair-col" data-theme={theme}>
          <span className="spec-pair-label">{label}</span>
          {typeof children === 'function' ? children(theme) : children}
        </div>
      ))}
    </div>
  );
}

export function Swatch({ color, size = 32 }: { color: string; size?: number }) {
  return <span className="spec-swatch" style={{ background: color, width: size, height: size }} aria-hidden="true" />;
}

export function TokenName({ name }: { name: string }) {
  return <code className="spec-token">--ph-{name}</code>;
}

export function Section({ id, title, lede, children }: { id: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section className="spec-section" aria-labelledby={id}>
      <h2 className="spec-h" id={id}>{title}</h2>
      <p className="spec-lede">{lede}</p>
      {children}
    </section>
  );
}

export interface Caso {
  ejemplo: ReactNode;
  texto: string;
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <span className={ok ? 'spec-uso-mark' : 'spec-uso-mark spec-uso-mark-no'}>
      <svg className="spec-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ok ? <path d="m3.5 8.4 3 3 6-6.6" /> : <path d="m4 4 8 8m0-8-8 8" />}
      </svg>
      {ok ? 'Sí' : 'No'}
    </span>
  );
}

/** Dos columnas, «Sí» y «No»: cada caso con un ejemplo real y una frase. */
export function Uso({ si, no, theme = 'dark' }: { si: Caso[]; no: Caso[]; theme?: PairTheme }) {
  return (
    <div className="spec spec-root" data-theme={theme}>
      <div className="spec-uso">
        {([[true, si], [false, no]] as [boolean, Caso[]][]).map(([ok, casos]) => (
          <ul key={String(ok)} className="spec-uso-col" aria-label={ok ? 'Sí' : 'No'}>
            {casos.map((c) => (
              <li key={c.texto} className="spec-uso-case">
                <div className="spec-uso-demo">{c.ejemplo}</div>
                <p className="spec-uso-text"><Mark ok={ok} /> {c.texto}</p>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** [token sin prefijo, valor claro, valor oscuro, para qué sirve] */
export type FilaToken = [string, string, string, string];

export function TablaTokens({ filas, label = 'Tokens' }: { filas: FilaToken[]; label?: string }) {
  return (
    <div className="spec spec-root" data-theme="dark">
      <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label={label}>
        <table className="spec-tokens-table">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col">Claro</th>
              <th scope="col">Oscuro</th>
              <th scope="col">Para qué sirve</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(([token, claro, oscuro, uso]) => (
              <tr key={token}>
                <td><code className="spec-token">--ph-{token}</code></td>
                <td className="spec-mono">{claro}</td>
                <td className="spec-mono">{oscuro}</td>
                <td className="spec-tokens-use">{uso}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Check neutro del estado «Listo»: ink-2, trazo 1.5. */
export function CheckIcon() {
  return (
    <svg className="spec-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--ph-ink-2)"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3.5 8.4 3 3 6-6.6" />
    </svg>
  );
}

export type Tone ='info' | 'success' | 'warning' | 'danger';

export function ToneIcon({ tone }: { tone: Tone }) {
  return (
    <svg className="spec-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {tone === 'info' && (<><circle cx="8" cy="8" r="6.25" /><path d="M8 7.25v3.5M8 5.1v.01" /></>)}
      {tone === 'success' && (<><circle cx="8" cy="8" r="6.25" /><path d="m5.5 8.2 1.7 1.7 3.3-3.6" /></>)}
      {tone === 'warning' && (<><path d="M8 2.25 14.25 13.5H1.75Z" /><path d="M8 6.5v3M8 11.6v.01" /></>)}
      {tone === 'danger' && (<><circle cx="8" cy="8" r="6.25" /><path d="m5.75 5.75 4.5 4.5m0-4.5-4.5 4.5" /></>)}
    </svg>
  );
}
