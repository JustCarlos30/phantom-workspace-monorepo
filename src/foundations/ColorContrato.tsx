import { useState, type ReactNode } from 'react';
import { CheckIcon, Section, TablaTokens, ToneIcon, Uso } from './ColorKit';
import { Segmented, THEME_OPTIONS, type Theme } from './ColorSpecimen';
import './specimen.css';

const dot = (c: string) => <span className="spec-dot" style={{ background: c }} aria-hidden="true" />;
const ansi = (n: string) => ({ color: `var(--ph-ansi-${n})` });

type Fila = [string, string, string, string, ReactNode];

const FILAS: Fila[] = [
  ['Reposo', 'Lienzo con ambiente y paneles opacos', 'Ninguno', 'Texto en tinta',
    <span key="m" className="spec-state">Rediseño del color</span>],
  ['Acción principal', 'Cualquiera', 'Tinta (--ph-action)', 'Botón lleno',
    <button key="m" type="button" className="spec-btn spec-btn-primary">Nueva sesión</button>],
  ['Foco, selección, enlace', 'Cualquiera', 'Color del proyecto (--ph-tint)', 'Aro, fila, texto',
    <span key="m" className="spec-row">
      <button type="button" className="spec-btn spec-btn-secondary is-focus">Retomar</button>
      <span className="spec-list-row is-on">Radar Git</span>
      <a href="#spec-contrato" className="spec-link">Abrir rama main</a>
    </span>],
  ['Trabajando', 'Panel o vidrio', 'Verde vivo', 'Punto + palabra',
    <span key="m" className="spec-state">{dot('var(--ph-working)')}Trabajando</span>],
  ['Necesita atención', 'Panel o vidrio', 'Amarillo vivo', 'Punto o icono + palabra',
    <span key="m" className="spec-state">{dot('var(--ph-attention)')}Necesita atención</span>],
  ['Error', 'Panel o vidrio', 'Rojo', 'Icono + palabra',
    <span key="m" className="spec-state"><span style={{ color: 'var(--ph-danger)', display: 'inline-flex' }}><ToneIcon tone="danger" /></span>Error</span>],
  ['Listo', 'Panel o vidrio', 'Ninguno (neutro)', 'Check en ink-2 + palabra',
    <span key="m" className="spec-state"><CheckIcon />Listo</span>],
  ['En pausa', 'Panel o vidrio', 'Ninguno (neutro)', 'Punto en ink-3 + palabra',
    <span key="m" className="spec-state">{dot('var(--ph-ink-3)')}En pausa</span>],
  ['Aviso flotante', 'Vidrio', 'Solo el icono', 'Toast',
    <span key="m" className="spec-thumb-float ph-glass">
      <span style={{ color: 'var(--ph-alert-info-ink)', display: 'inline-flex' }}><ToneIcon tone="info" /></span>Sesión guardada
    </span>],
  ['Aviso en línea', 'Opaco neutro (bg-elevated)', 'Solo el icono', 'Icono + título',
    <span key="m" className="spec-state" style={{ background: 'var(--ph-bg-elevated)', padding: '8px 12px', borderRadius: 6, border: '1px solid var(--ph-border)' }}>
      <span style={{ color: 'var(--ph-alert-warning-ink)', display: 'inline-flex' }}><ToneIcon tone="warning" /></span>Rama sin subir
    </span>],
  ['Acción destructiva', 'Diálogo', 'Rojo solo en el botón', 'Botón',
    <button key="m" type="button" className="spec-btn" style={{ background: 'var(--ph-sys-red)', color: 'var(--ph-on-sys)' }}>Eliminar sesión</button>],
  ['Salida de terminal, sintaxis y diff', 'Hundido opaco (well)', 'Versión texto de cada tono', 'Texto',
    <span key="m" className="spec-mono-block spec-term" style={{ padding: 8 }}>
      <span className="spec-line"><span style={ansi('green')}>ok  </span> tokens</span>
      <span className="spec-line"><span style={ansi('red')}>FAIL</span> especimen</span>
    </span>],
];

function NoMark() {
  return (
    <span className="spec-uso-mark spec-uso-mark-no">
      <svg className="spec-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m4 4 8 8m0-8-8 8" />
      </svg>
      No
    </span>
  );
}

const NUNCA: [ReactNode, string][] = [
  [
    <div key="a" className="spec-panel" style={{ padding: 12, background: 'var(--ph-sys-red-soft)' }}>Servicios Docker</div>,
    'Un color de estado como fondo de panel.',
  ],
  [
    <span key="b" className="spec-row">
      <span className="spec-thumb-float ph-glass ph-glass-tinted">Trabajando</span>
      <span className="spec-thumb-float ph-glass ph-glass-tinted">Retomar</span>
    </span>,
    'Dos vidrios teñidos a la vez.',
  ],
  [
    <span key="c" className="spec-swatch" style={{ background: 'var(--ph-sys-red)', width: 12, height: 12, borderRadius: '50%' }} aria-hidden="true" />,
    'Un estado comunicado solo con color, sin palabra ni icono.',
  ],
];

export function ColorContrato() {
  const [theme, setTheme] = useState<Theme>('dark');
  return (
    <div className="spec spec-root" data-theme={theme} id="spec-contrato">
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <Section id="spec-ct-tabla" title="Qué color, cuándo y sobre qué" lede="Cada situación con su muestra real en el tema activo.">
        <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Contrato de uso del color">
          <table className="spec-tokens-table">
            <thead>
              <tr>
                <th scope="col">Situación</th>
                <th scope="col">Superficie</th>
                <th scope="col">Color</th>
                <th scope="col">Forma</th>
                <th scope="col">Muestra</th>
              </tr>
            </thead>
            <tbody>
              {FILAS.map(([sit, sup, col, forma, muestra]) => (
                <tr key={sit}>
                  <th scope="row">{sit}</th>
                  <td className="spec-tokens-use">{sup}</td>
                  <td className="spec-tokens-use">{col}</td>
                  <td className="spec-tokens-use">{forma}</td>
                  <td>{muestra}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="spec-ct-nunca" title="Nunca" lede="Tres casos que rompen el contrato.">
        <ul className="spec-uso-col" aria-label="Nunca">
          {NUNCA.map(([ejemplo, texto]) => (
            <li key={texto} className="spec-uso-case">
              <div className="spec-uso-demo">{ejemplo}</div>
              <p className="spec-uso-text"><NoMark /> {texto}</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

export function ContratoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <span className="spec-state"><CheckIcon />Listo</span>,
          texto: 'Listo es neutro: check en ink-2 y la palabra en tinta.',
        },
        {
          ejemplo: <span className="spec-state">{dot('var(--ph-working)')}Trabajando</span>,
          texto: 'El verde vivo es solo de «Trabajando».',
        },
      ]}
      no={[
        {
          ejemplo: <span className="spec-state">{dot('var(--ph-success)')}Listo</span>,
          texto: 'Listo en verde: se confunde con «Trabajando».',
        },
        {
          ejemplo: <button type="button" className="spec-btn" style={{ background: 'var(--ph-sys-red)', color: 'var(--ph-on-sys)' }}>Cerrar</button>,
          texto: 'Rojo fuera del botón de un diálogo destructivo.',
        },
      ]}
    />
  );
}

export function ContratoTokens() {
  return (
    <TablaTokens
      label="Tokens del contrato"
      filas={[
        ['action', '= ink', '= ink', 'Acción principal.'],
        ['tint', '= sys-<tono>-text', '= sys-<tono>-text', 'Foco, selección y enlace.'],
        ['working · attention · danger', '= sys-green · sys-yellow · sys-red-text', 'igual', 'Estados vivos.'],
        ['ink-2 · ink-3', 'neutros', 'neutros', 'Check de «Listo» y punto de «En pausa».'],
        ['success', '= sys-green-text', 'igual', 'Solo alertas de éxito y diff añadido.'],
      ]}
    />
  );
}
