import { useState } from 'react';
import './specimen.css';

export type Theme = 'light' | 'dark';
type Brand = 'cobalto' | 'lima' | 'bermellon';

interface Option<T extends string> {
  value: T;
  label: string;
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
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const THEME_OPTIONS: Option<Theme>[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

const BRAND_OPTIONS: Option<Brand>[] = [
  { value: 'cobalto', label: 'Cobalto' },
  { value: 'lima', label: 'Lima' },
  { value: 'bermellon', label: 'Bermellón' },
];

const NEUTRALS: [string, string, string][] = [
  ['canvas', '.965 .006', '.165 .022'],
  ['surface', '.995 .002', '.215 .026'],
  ['well', '.978 .004', '.19 .024'],
  ['fill', '.94 .008', '.27 .03'],
  ['fill-hover', '.915 .009', '.31 .032'],
  ['fill-press', '.89 .01', '.24 .028'],
  ['border', '.905 .008', '.30 .03'],
  ['border-strong', '.80 .012', '.42 .035'],
  ['ink', '.22 .02', '.94 .015'],
  ['ink-2', '.45 .02', '.76 .03'],
  ['ink-3', '.53 .018', '.64 .035'],
  ['ink-disabled', '.72 .012', '.48 .03'],
];

const STATES = [
  { token: 'working', label: 'Trabajando' },
  { token: 'attention', label: 'Necesita atención' },
  { token: 'danger', label: 'Error' },
  { token: 'success', label: 'Listo' },
];

const OBJECTS = ['rojo', 'naranja', 'ambar', 'lima', 'verde', 'turquesa', 'azul', 'violeta', 'rosa'];
const OBJECT_NAMES: Record<string, string> = { ambar: 'ámbar' };

export function ColorSpecimen() {
  const [theme, setTheme] = useState<Theme>('light');
  const [brand, setBrand] = useState<Brand>('cobalto');

  return (
    <div className="spec spec-root" data-theme={theme} data-brand={brand}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Marca" options={BRAND_OPTIONS} value={brand} onChange={setBrand} />
      </div>

      <section className="spec-section" aria-labelledby="spec-c-neutros">
        <h2 className="spec-h" id="spec-c-neutros">Neutros</h2>
        <p className="spec-lede">
          Tintados hacia el azul (H {theme === 'light' ? '275' : '285'}). Nunca negro puro ni gris plano.
        </p>
        <div className="spec-swatches">
          {NEUTRALS.map(([name, light, dark]) => (
            <div key={name}>
              <div className="spec-swatch-chip" style={{ background: `var(--ph-${name})` }} />
              <div className="spec-swatch-name">--ph-{name}</div>
              <div className="spec-meta spec-mono">
                oklch({theme === 'light' ? light : dark} {theme === 'light' ? 275 : 285})
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-marca">
        <h2 className="spec-h" id="spec-c-marca">Marca en uso</h2>
        <p className="spec-lede">Relleno, texto sobre relleno, tinta de marca, fondo suave y aro de foco.</p>
        <div className="spec-row">
          <button type="button" className="spec-btn spec-btn-primary">Abrir sesión</button>
          <button type="button" className="spec-btn spec-btn-secondary">Duplicar</button>
          <a className="spec-link" href="#spec-c-marca">Ver contexto del proyecto</a>
          <button type="button" className="spec-btn spec-btn-secondary spec-focus-demo">Con foco</button>
        </div>
        <ul className="spec-list" aria-label="Sesiones (ejemplo)">
          <li>
            <span>Rediseño del lienzo</span>
            <span className="spec-meta">hace 4 min</span>
          </li>
          <li aria-current="true">
            <span>Radar Git · phantom-workspace</span>
            <span className="spec-meta">seleccionada</span>
          </li>
          <li>
            <span>Servicios Docker</span>
            <span className="spec-meta">ayer</span>
          </li>
        </ul>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-estados">
        <h2 className="spec-h" id="spec-c-estados">Estados</h2>
        <p className="spec-lede">El color va solo en el punto; la palabra queda en tinta.</p>
        <ul className="spec-states">
          {STATES.map((s) => (
            <li key={s.token} className="spec-state">
              <span className="spec-dot" style={{ background: `var(--ph-${s.token})` }} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-objetos">
        <h2 className="spec-h" id="spec-c-objetos">Colores de objeto</h2>
        <p className="spec-lede">Para notas, cards y agrupaciones en el lienzo: soft, solid e ink por tono.</p>
        <div className="spec-obj-scroll" tabIndex={0} role="region" aria-label="Paleta de objetos">
          <div className="spec-obj-grid">
            <span />
            {OBJECTS.map((o) => (
              <span key={o} className="spec-obj-label">{OBJECT_NAMES[o] ?? o}</span>
            ))}
            {(['soft', 'solid', 'ink'] as const).map((v) => (
              <ObjectRow key={v} variant={v} />
            ))}
          </div>
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-lienzo">
        <h2 className="spec-h" id="spec-c-lienzo">Escena de lienzo</h2>
        <p className="spec-lede">Ejemplo con datos sintéticos.</p>
        <div className="spec-canvas">
          <div className="spec-panel" aria-current="true">
            <h3 className="spec-panel-title">Sesión · tokens de color</h3>
            <span className="spec-state">
              <span className="spec-dot" style={{ background: 'var(--ph-working)' }} aria-hidden="true" />
              Trabajando
            </span>
            <p className="spec-meta" style={{ margin: '8px 0 0' }}>12 min · 3 pendientes</p>
          </div>
          <div
            className="spec-panel"
            style={{ background: 'var(--ph-obj-ambar-soft)', color: 'var(--ph-obj-ambar-ink)', borderColor: 'transparent' }}
          >
            <h3 className="spec-panel-title">Nota</h3>
            <p style={{ margin: 0 }}>¿Claro u oscuro por defecto? Decidir antes del viernes.</p>
          </div>
          <div className="spec-panel">
            <h3 className="spec-panel-title">Terminal</h3>
            <pre className="spec-term">{'$ docker compose ps\npreview  running  :6006'}</pre>
          </div>
        </div>
      </section>
    </div>
  );
}

function ObjectRow({ variant }: { variant: 'soft' | 'solid' | 'ink' }) {
  return (
    <>
      <span className="spec-obj-label">{variant}</span>
      {OBJECTS.map((o) =>
        variant === 'soft' ? (
          <div
            key={o}
            className="spec-obj-cell"
            style={{ background: `var(--ph-obj-${o}-soft)`, color: `var(--ph-obj-${o}-ink)` }}
          >
            Nota
          </div>
        ) : (
          <div
            key={o}
            className="spec-obj-cell"
            aria-hidden="true"
            style={{ background: `var(--ph-obj-${o}-${variant})` }}
          />
        ),
      )}
    </>
  );
}
