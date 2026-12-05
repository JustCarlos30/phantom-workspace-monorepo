import type { ReactNode } from 'react';
import { Icon } from '../components/Icon/Icon';
import type { IconName } from '../components/Icon/icons';
import { Surface } from '../components/Surface/Surface';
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

/** Muestra de color. `size` en px de diseño (1rem = 16). */
export function Swatch({ color, size = 32 }: { color: string; size?: number }) {
  const lado = `${size / 16}rem`;
  return <span className="spec-swatch" style={{ background: color, width: lado, height: lado }} aria-hidden="true" />;
}

export function TokenName({ name }: { name: string }) {
  return <code className="spec-token">--ph-{name}</code>;
}

export function Section({ id, title, lede, children }: { id: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section className="spec-section" aria-labelledby={id}>
      <header className="spec-section-head">
        <h2 className="spec-h" id={id}>{title}</h2>
        <p className="spec-lede">{lede}</p>
      </header>
      {children}
    </section>
  );
}

export interface Caso {
  ejemplo: ReactNode;
  texto: string;
}

/** Marca «Sí» o «No» que encabeza la frase de un caso. */
export function Mark({ ok }: { ok: boolean }) {
  return (
    <span className={ok ? 'spec-uso-mark' : 'spec-uso-mark spec-uso-mark-no'}>
      <Icon name={ok ? 'check' : 'x'} size="sm" />
      {ok ? 'Sí' : 'No'}
    </span>
  );
}

/** Un caso: el ejemplo real sobre el lienzo y, debajo, la frase con su marca. */
export function CasoUso({ ok, caso }: { ok: boolean; caso: Caso }) {
  return (
    <li className="spec-uso-case">
      <div className="spec-uso-demo">{caso.ejemplo}</div>
      <p className="spec-uso-text"><Mark ok={ok} /> {caso.texto}</p>
    </li>
  );
}

/** Dos columnas, «Sí» y «No»: cada caso con un ejemplo real y una frase. */
export function Uso({ si, no, theme = 'dark' }: { si: Caso[]; no: Caso[]; theme?: PairTheme }) {
  return (
    <div className="spec spec-root" data-theme={theme}>
      <div className="spec-uso">
        {([[true, si], [false, no]] as [boolean, Caso[]][]).map(([ok, casos]) => (
          <ul key={String(ok)} className="spec-uso-col" aria-label={ok ? 'Sí' : 'No'}>
            {casos.map((c) => <CasoUso key={c.texto} ok={ok} caso={c} />)}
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
      <Surface inset="none" className="spec-table-wrap" tabIndex={0} role="region" aria-label={label}>
        <table className="spec-table spec-tokens-table">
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
      </Surface>
    </div>
  );
}

/** Check neutro del estado «Listo»: ink-2, trazo 1.5. */
export function CheckIcon() {
  return <Icon name="check" className="spec-check" />;
}

export type Tone = 'info' | 'success' | 'warning' | 'danger';

const TONE_ICON: Record<Tone, IconName> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
};

/** Icono del tono de una alerta. Hereda el color del texto. */
export function ToneIcon({ tone }: { tone: Tone }) {
  return <Icon name={TONE_ICON[tone]} />;
}
