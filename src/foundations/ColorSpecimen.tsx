import { useState } from 'react';
import './specimen.css';

export type Theme = 'light' | 'dark';

interface Option<T extends string> {
  value: T;
  label: string;
  swatch?: string;
}

export function Segmented<T extends string>(props: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="spec-control">
      <span className="spec-control-label">{props.label}</span>
      <div className="spec-segmented" role="group" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === props.value}
            onClick={() => props.onChange(o.value)}
            title={o.swatch ? o.label : undefined}
          >
            {o.swatch ? (
              <>
                <span className="spec-seg-dot" style={{ background: o.swatch }} aria-hidden="true" />
                <span className="spec-visually-hidden">{o.label}</span>
              </>
            ) : (
              o.label
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

export const THEME_OPTIONS: Option<Theme>[] = [
  { value: 'dark', label: 'Oscuro' },
  { value: 'light', label: 'Claro' },
];

const a = (name: string) => ({ color: `var(--ph-ansi-${name})` });
const s = (role: string) => ({ color: `var(--ph-syntax-${role})` });

export type Hue = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';
export type Ambient = Hue | 'none';

export const HUES: [Hue, string][] = [
  ['blue', 'Azul'],
  ['purple', 'Morado'],
  ['pink', 'Rosa'],
  ['red', 'Rojo'],
  ['orange', 'Naranja'],
  ['yellow', 'Amarillo'],
  ['green', 'Verde'],
  ['cyan', 'Cian'],
];

export const AMBIENT_OPTIONS: Option<Ambient>[] = [
  ...HUES.map(([value, label]) => ({ value, label, swatch: `var(--ph-sys-${value})` })),
  { value: 'none', label: 'Ninguno' },
];

const PAGES: [string, string, string][] = [
  ['foundations-color-profundidad-y-vidrio--docs', 'Profundidad y vidrio', 'El lienzo con ambiente de proyecto, el vidrio de lo que flota y las píldoras teñidas.'],
  ['foundations-color-fondos-y-texto--docs', 'Fondos y texto', 'Las capas de fondo, las etiquetas de texto, los rellenos de control y los separadores, todos neutros.'],
  ['foundations-color-colores-de-sistema--docs', 'Colores de sistema', 'Los ocho colores de sistema, vivo y texto, el ambiente de proyecto y la tabla completa de roles.'],
  ['foundations-color-alertas--docs', 'Alertas', 'Información, éxito, aviso y peligro como aviso en línea, aviso flotante y diálogo.'],
  ['foundations-color-estados--docs', 'Estados', 'Reposo, hover, pulsado, foco, seleccionado y deshabilitado, y los estados de proceso de una sesión.'],
];

export const DIFF:[' ' | '+' | '-', number | null, number | null, string][] = [
  [' ', 12, 12, ':root,'],
  [' ', 13, 13, '[data-theme="light"] {'],
  ['-', 14, null, '  --ph-ink: oklch(0.22 0.02 275);'],
  ['-', 15, null, '  --ph-focus: oklch(0.52 0.22 264);'],
  ['+', null, 14, '  --ph-ink: oklch(0.18 0.004 90);'],
  ['+', null, 15, '  --ph-focus: var(--ph-tint);'],
  [' ', 16, 16, '}'],
];

export const SESSIONS = [
  { name: 'Rediseño del color', state: 'working', label: 'Trabajando', time: '00:12:40', selected: true },
  { name: 'Radar Git', state: 'attention', label: 'Necesita atención', time: '00:03:05' },
  { name: 'Servicios Docker', state: 'danger', label: 'Error', time: '01:15:59' },
  { name: 'Dictado por voz', state: 'success', label: 'Listo', time: '00:00:48' },
];

export function Prompt({ cmd, cursor }: { cmd?: string; cursor?: boolean }) {
  return (
    <span className="spec-line">
      <span style={a('cyan')}>~/proyectos/phantom-workspace</span> <span style={a('magenta')}>(main)</span> ${' '}
      {cmd}
      {cursor && <span className="spec-cursor" aria-hidden="true" />}
    </span>
  );
}

export function PanelHead({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="spec-panel-head">
      <h3 className="spec-panel-title">{title}</h3>
      <span className="spec-panel-meta">{meta}</span>
    </div>
  );
}

function Scene() {
  return (
    <div className="spec-scene">
      <div className="spec-panel spec-a-term spec-focused">
        <PanelHead title="Terminal" meta="zsh · 120×32" />
        <div className="spec-mono-block spec-term" tabIndex={0} role="region" aria-label="Salida de terminal">
          <Prompt cmd="git status" />
          <span className="spec-line">En la rama main</span>
          <span className="spec-line">Cambios a confirmar:</span>
          <span className="spec-line" style={a('green')}>{'  modificado:   src/foundations/tokens.css'}</span>
          <span className="spec-line">Cambios no preparados:</span>
          <span className="spec-line" style={a('red')}>{'  modificado:   src/foundations/ColorSpecimen.tsx'}</span>
          <span className="spec-line" style={a('red')}>{'  modificado:   PRODUCT.md'}</span>
          <Prompt cmd="npm test" />
          <span className="spec-line"><span style={a('green')}>ok  </span> tokens › ansi definidos        12 ms</span>
          <span className="spec-line"><span style={a('green')}>ok  </span> tokens › roles resuelven        4 ms</span>
          <span className="spec-line"><span style={a('red')}>FAIL</span> especimen › sin desborde 360   31 ms</span>
          <span className="spec-line">Tests: <span style={a('red')}>1 fallido</span>, <span style={a('green')}>2 correctos</span>, 3 en total</span>
          <span className="spec-line" style={a('yellow')}>aviso: 2 archivos sin formatear</span>
          <Prompt cursor />
        </div>
      </div>

      <div className="spec-panel spec-a-sess">
        <PanelHead title="Sesiones" meta="4 abiertas" />
        <ul className="spec-sessions" aria-label="Sesiones">
          {SESSIONS.map((x) => (
            <li key={x.name} aria-current={x.selected ? 'true' : undefined}>
              <span className="spec-session-name">{x.name}</span>
              <span className="spec-state">
                <span className="spec-dot" style={{ background: `var(--ph-${x.state})` }} aria-hidden="true" />
                {x.label}
              </span>
              <span className="spec-session-time">{x.time}</span>
            </li>
          ))}
        </ul>
        <div className="spec-row spec-actions">
          <button type="button" className="spec-btn spec-btn-primary">Nueva sesión</button>
          <button type="button" className="spec-btn spec-btn-secondary">Retomar</button>
        </div>
      </div>

      <div className="spec-panel spec-a-diff">
        <PanelHead title="Diff" meta="tokens.css +2 −2" />
        <div className="spec-mono-block" tabIndex={0} role="region" aria-label="Diff de tokens.css">
          {DIFF.map(([sign, from, to, text], i) => (
            <span
              key={i}
              className="spec-diff-row"
              style={{
                background: sign === '+' ? 'var(--ph-diff-add-bg)' : sign === '-' ? 'var(--ph-diff-del-bg)' : undefined,
              }}
            >
              <span className="spec-ln">{from ?? ''}</span>
              <span className="spec-ln">{to ?? ''}</span>
              <span
                style={{
                  color: sign === '+' ? 'var(--ph-diff-add)' : sign === '-' ? 'var(--ph-diff-del)' : undefined,
                }}
              >
                {sign}
              </span>
              <span>{text}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="spec-panel spec-a-code">
        <PanelHead title="sesion.ts" meta="TypeScript · 6 líneas" />
        <div className="spec-mono-block" tabIndex={0} role="region" aria-label="Código TypeScript">
          <span className="spec-line">
            <span style={s('keyword')}>type</span> <span style={s('type')}>Estado</span> ={' '}
            <span style={s('string')}>'trabajando'</span> | <span style={s('string')}>'error'</span>;
          </span>
          <span className="spec-line" style={s('comment')}>// reintenta antes de marcar error</span>
          <span className="spec-line">
            <span style={s('keyword')}>export async function</span> <span style={s('function')}>abrir</span>(id:{' '}
            <span style={s('type')}>string</span>): <span style={s('type')}>Promise</span>&lt;
            <span style={s('type')}>Estado</span>&gt; {'{'}
          </span>
          <span className="spec-line">
            {'  '}
            <span style={s('keyword')}>const</span> intentos = <span style={s('number')}>3</span>;
          </span>
          <span className="spec-line">
            {'  '}
            <span style={s('keyword')}>return</span> <span style={s('function')}>reintentar</span>(id, intentos);
          </span>
          <span className="spec-line">{'}'}</span>
        </div>
      </div>
    </div>
  );
}

export function ColorSpecimen() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [ambient, setAmbient] = useState<Ambient>('blue');

  return (
    <div className="spec spec-root" data-theme={theme} data-ambient={ambient}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
      </div>

      <section className="spec-section" aria-labelledby="spec-c-lienzo">
        <h2 className="spec-h" id="spec-c-lienzo">Lienzo</h2>
        <p className="spec-lede">Ejemplo con datos sintéticos.</p>
        <Scene />
      </section>

      <section className="spec-section" aria-labelledby="spec-c-indice">
        <h2 className="spec-h" id="spec-c-indice">En esta sección</h2>
        <ul className="spec-index">
          {PAGES.map(([id, title, text]) => (
            <li key={id}>
              <a href={`./?path=/docs/${id}`} target="_top">{title}</a>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
