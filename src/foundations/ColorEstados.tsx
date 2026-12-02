import type { ReactNode } from 'react';
import { CheckIcon, Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';

const COLS = ['Reposo', 'Hover', 'Pulsado', 'Foco', 'Seleccionado', 'Deshabilitado'];
const MOD = ['', 'is-hover', 'is-press', 'is-focus', 'is-on', 'is-disabled'];

const none = <span className="spec-none" aria-label="No aplica">—</span>;

type Row = [string, (mod: string, i: number) => ReactNode];

const ROWS: Row[] = [
  ['Botón primario', (m, i) => (i === 4 ? none : (
    <button type="button" className={`spec-btn spec-btn-primary ${m}`} disabled={i === 5}>Nueva sesión</button>
  ))],
  ['Botón secundario', (m, i) => (i === 4 ? none : (
    <button type="button" className={`spec-btn spec-btn-secondary ${m}`} disabled={i === 5}>Retomar</button>
  ))],
  ['Fila de lista', (m, i) => (
    <span className={`spec-list-row ${m}`} aria-current={i === 4 ? 'true' : undefined} aria-disabled={i === 5 || undefined}>
      Radar Git
    </span>
  )],
  ['Campo de texto', (m, i) => (i === 2 || i === 4 ? none : (
    <input className={`spec-input ${m}`} defaultValue="main" aria-label="Rama" disabled={i === 5} />
  ))],
  ['Interruptor', (m, i) => (
    <span
      className={`spec-switch ${m}`}
      role="switch"
      aria-checked={i === 4}
      aria-disabled={i === 5 || undefined}
      aria-label="Interruptor"
    >
      <span />
    </span>
  )],
];

const PROCESS: { label: string; dot: string; bg: string; ink: string }[] = [
  { label: 'Trabajando', dot: 'working', bg: 'alert-info-bg', ink: 'alert-info-ink' },
  { label: 'Necesita atención', dot: 'attention', bg: 'alert-warning-bg', ink: 'alert-warning-ink' },
  { label: 'Error', dot: 'danger', bg: 'alert-danger-bg', ink: 'alert-danger-ink' },
  { label: 'Listo', dot: '', bg: 'fill', ink: 'ink' },
  { label: 'En pausa', dot: 'ink-3', bg: 'fill', ink: 'ink-2' },
];

function Matrix() {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Matriz de estados de control">
      <table className="spec-matrix">
        <thead>
          <tr>
            <th scope="col"><span className="spec-visually-hidden">Control</span></th>
            {COLS.map((c) => <th key={c} scope="col">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([name, render]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {MOD.map((m, i) => <td key={i}>{render(m, i)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Process() {
  return (
    <div className="spec-stack">
      <ul className="spec-row" aria-label="Estados como punto y palabra">
        {PROCESS.map((p) => (
          <li key={p.label} className="spec-state">
            {p.dot ? <span className="spec-dot" style={{ background: `var(--ph-${p.dot})` }} aria-hidden="true" /> : <CheckIcon />}
            {p.label}
          </li>
        ))}
      </ul>
      <ul className="spec-row" aria-label="Estados como insignia">
        {PROCESS.map((p) => (
          <li key={p.label} className="spec-badge" style={{ background: `var(--ph-${p.bg})`, color: `var(--ph-${p.ink})` }}>
            {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ColorEstados() {
  return (
    <div className="spec spec-root">
      <Section id="spec-e-control" title="Estados de control" lede="Cada estado forzado a la vez. Un guion indica que el estado no tiene sentido en ese control.">
        <ThemePair>
          <Matrix />
        </ThemePair>
      </Section>

      <Section id="spec-e-proceso" title="Estados de proceso" lede="Punto y palabra en listas; insignia compacta donde falta sitio. La palabra siempre acompaña al color.">
        <ThemePair>
          <Process />
        </ThemePair>
      </Section>
    </div>
  );
}

export function EstadosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <span className="spec-state">
              <span className="spec-dot" style={{ background: 'var(--ph-attention)' }} aria-hidden="true" />
              Necesita atención
            </span>
          ),
          texto: 'Sesión que espera respuesta: punto vivo y la palabra, sobre el fondo de la fila.',
        },
        {
          ejemplo: <button type="button" className="spec-btn spec-btn-secondary is-focus">Retomar</button>,
          texto: 'Foco de teclado: aro de 2 px en el tinte del proyecto, con separación.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <span className="spec-list-row" style={{ background: 'var(--ph-sys-red-soft)' }}>Servicios Docker</span>
          ),
          texto: 'Fila con fondo rojo lavado para marcar error: sin palabra no se sabe qué pasa.',
        },
        {
          ejemplo: <button type="button" className="spec-btn spec-btn-primary" style={{ opacity: 0.2 }}>Nueva sesión</button>,
          texto: 'Opacidad propia para deshabilitar: usa disabled-opacity, igual en todo.',
        },
      ]}
    />
  );
}

export function EstadosTokens() {
  return (
    <TablaTokens
      label="Tokens de estados"
      filas={[
        ['action · action-hover', '= ink · ink-2', '= ink · ink-2', 'Botón primario en reposo y hover.'],
        ['fill-hover · fill-press', '.90 · .875', '.30 · .235', 'Hover y pulsado de controles secundarios.'],
        ['focus', '= tint', '= tint', 'Aro de foco.'],
        ['selection', '= tint-soft', '= tint-soft', 'Fila seleccionada.'],
        ['disabled-opacity', '.45', '.45', 'Opacidad común de lo deshabilitado.'],
        ['working · attention', '= sys-green · sys-yellow', 'igual', 'Punto de sesión trabajando o en espera.'],
        ['danger · success', '= sys-red-text · sys-green-text', 'igual', 'Error como texto; success, solo en alertas de éxito y diff añadido. «Listo» es neutro.'],
      ]}
    />
  );
}
