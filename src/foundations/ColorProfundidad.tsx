import { useState, type CSSProperties, type ReactNode } from 'react';
import { Section } from './ColorKit';
import {
  AMBIENT_OPTIONS,
  DIFF,
  HUES,
  PanelHead,
  Prompt,
  SESSIONS,
  Segmented,
  THEME_OPTIONS,
  type Ambient,
  type Theme,
} from './ColorSpecimen';
import './specimen.css';

type Glass = 'on' | 'off';

const GLASS_OPTIONS: { value: Glass; label: string }[] = [
  { value: 'on', label: 'Vidrio' },
  { value: 'off', label: 'Opaco' },
];

const a = (name: string) => ({ color: `var(--ph-ansi-${name})` });

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const DOCK: [string, ReactNode][] = [
  ['Terminal', <><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" /><path d="m6 8 2.5 2L6 12M10.5 12.5h3.5" /></>],
  ['Navegador', <><circle cx="10" cy="10" r="7.25" /><path d="M2.75 10h14.5M10 2.75c2 2 3 4.5 3 7.25s-1 5.25-3 7.25c-2-2-3-4.5-3-7.25s1-5.25 3-7.25Z" /></>],
  ['Nota', <><path d="M5 2.75h7l3.25 3.25v11.25H5Z" /><path d="M11.75 2.75V6.25h3.5M7.75 10.25h4.5M7.75 13.25h4.5" /></>],
  ['Agente', <><path d="M10 2.75c3.2 0 5.25 2.3 5.25 5.5v8.5l-1.75-1.25-1.75 1.25L10 15.5l-1.75 1.25-1.75-1.25-1.75 1.25v-8.5c0-3.2 2.05-5.5 5.25-5.5Z" /><path d="M8 8.5v.5M12 8.5v.5" /></>],
  ['Más', <path d="M10 4.25v11.5M4.25 10h11.5" />],
];

const PILLS: { hue: string; name: string; time: string }[] = [
  { hue: 'blue', name: 'Rediseño del color', time: '00:12:40' },
  { hue: 'purple', name: 'Radar Git', time: '00:03:05' },
  { hue: 'pink', name: 'Dictado por voz', time: '00:00:48' },
  { hue: 'red', name: 'Servicios Docker', time: '01:15:59' },
  { hue: 'orange', name: 'Migración de cards', time: '00:27:12' },
  { hue: 'yellow', name: 'Revisión de skills', time: '00:08:33' },
  { hue: 'green', name: 'Tests de tokens', time: '00:41:07' },
  { hue: 'cyan', name: 'Navegador interno', time: '02:03:19' },
];

function Terminal() {
  return (
    <div className="spec-panel spec-a-term">
      <PanelHead title="Terminal" meta="zsh · 120×32" />
      <div className="spec-mono-block spec-term" tabIndex={0} role="region" aria-label="Salida de terminal">
        <Prompt cmd="git status" />
        <span className="spec-line">En la rama feature/vidrio</span>
        <span className="spec-line">Cambios a confirmar:</span>
        <span className="spec-line" style={a('green')}>{'  modificado:   src/foundations/tokens.css'}</span>
        <span className="spec-line" style={a('green')}>{'  nuevo:        src/foundations/ColorProfundidad.tsx'}</span>
        <span className="spec-line">Cambios no preparados:</span>
        <span className="spec-line" style={a('red')}>{'  modificado:   src/foundations/specimen.css'}</span>
        <Prompt cmd="npm test" />
        <span className="spec-line"><span style={a('green')}>ok  </span> tokens › sys definidos         12 ms</span>
        <span className="spec-line"><span style={a('green')}>ok  </span> tokens › contraste texto        9 ms</span>
        <span className="spec-line"><span style={a('red')}>FAIL</span> vidrio › respaldo opaco       31 ms</span>
        <span className="spec-line"><span style={a('blue')}>info</span> 3 sesiones en <span style={a('magenta')}>feature/vidrio</span></span>
        <span className="spec-line">Tests: <span style={a('red')}>1 fallido</span>, <span style={a('green')}>2 correctos</span>, 3 en total</span>
        <span className="spec-line" style={a('yellow')}>aviso: 2 archivos sin formatear</span>
        <span className="spec-line" style={a('cyan')}>listo en 1,84 s</span>
        <Prompt cursor />
      </div>
    </div>
  );
}

function Sessions() {
  return (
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
    </div>
  );
}

function Diff() {
  return (
    <div className="spec-panel spec-a-diff">
      <PanelHead title="Diff" meta="tokens.css +2 −2" />
      <div className="spec-mono-block" tabIndex={0} role="region" aria-label="Diff de tokens.css">
        {DIFF.map(([sign, from, to, text], i) => (
          <span
            key={i}
            className="spec-diff-row"
            style={{ background: sign === '+' ? 'var(--ph-diff-add-bg)' : sign === '-' ? 'var(--ph-diff-del-bg)' : undefined }}
          >
            <span className="spec-ln">{from ?? ''}</span>
            <span className="spec-ln">{to ?? ''}</span>
            <span style={{ color: sign === '+' ? 'var(--ph-diff-add)' : sign === '-' ? 'var(--ph-diff-del)' : undefined }}>{sign}</span>
            <span>{text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function DepthScene() {
  const [zoom, setZoom] = useState(100);
  return (
    <div className="spec-depth">
      <header className="spec-topbar ph-glass">
        <span className="spec-topbar-project">
          <span className="spec-dot" aria-hidden="true" />
          phantom-workspace
        </span>
        <span className="spec-topbar-branch">feature/vidrio</span>
        <div className="spec-zoom" role="group" aria-label="Zoom del lienzo">
          <button type="button" className="spec-icon-btn" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(50, z - 10))}>
            <Icon><path d="M5 10h10" /></Icon>
          </button>
          <output aria-live="polite">{zoom}%</output>
          <button type="button" className="spec-icon-btn" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(200, z + 10))}>
            <Icon><path d="M10 5v10M5 10h10" /></Icon>
          </button>
        </div>
      </header>

      <span className="spec-activity ph-glass ph-glass--tinted" role="status">
        <span className="spec-dot" aria-hidden="true" />
        Trabajando · 3 sesiones
      </span>

      <div className="spec-depth-grid">
        <Terminal />
        <Sessions />
        <Diff />
      </div>

      <ul className="spec-ctx ph-glass" aria-label="Menú contextual de la terminal">
        <li>Copiar <kbd>Ctrl ⇧ C</kbd></li>
        <li>Pegar <kbd>Ctrl ⇧ V</kbd></li>
        <li aria-hidden="true" className="spec-ctx-sep" />
        <li>Dividir panel</li>
        <li>Enviar al agente</li>
      </ul>

      <nav className="spec-dock ph-glass" aria-label="Dock">
        {DOCK.map(([label, icon]) => (
          <button key={label} type="button" className="spec-icon-btn" aria-label={label} title={label}>
            <Icon>{icon}</Icon>
          </button>
        ))}
        <span className="spec-dock-sep" aria-hidden="true" />
        <button type="button" className="spec-btn spec-btn-primary">Nueva sesión</button>
      </nav>
    </div>
  );
}

const PARTS: [string, string, string][] = [
  ['Relleno translúcido', 'glass-bg · glass-tinted-bg', 'Neutro con alfa; teñido, mezcla el ambiente al 22%.'],
  ['Desenfoque + saturación', 'glass-blur · glass-saturate', '28 px y 1,7: el color de debajo se recoge sin leerse.'],
  ['Borde de luz', 'glass-edge · glass-highlight', 'Degradado vertical de 1 px y una línea interior arriba.'],
  ['Sombra', 'glass-shadow', 'Separa la pieza del lienzo; más densa en oscuro.'],
];

function AnatomyStage({ opaque }: { opaque?: boolean }) {
  return (
    <div className="spec-anatomy-stage" data-glass={opaque ? 'off' : undefined}>
      <div className="spec-mono-block spec-term" aria-hidden="true">
        <span className="spec-line" style={a('green')}>ok   tokens › sys definidos</span>
        <span className="spec-line" style={a('red')}>FAIL vidrio › respaldo opaco</span>
        <span className="spec-line" style={a('blue')}>info 3 sesiones abiertas</span>
        <span className="spec-line" style={a('yellow')}>aviso: 2 archivos sin formatear</span>
        <span className="spec-line" style={a('magenta')}>(feature/vidrio)</span>
        <span className="spec-line" style={a('cyan')}>~/proyectos/phantom-workspace</span>
        <span className="spec-line" style={a('green')}>ok   tokens › contraste texto</span>
        <span className="spec-line" style={a('red')}>FAIL especimen › 360 px</span>
        <span className="spec-line" style={a('blue')}>info rama al día con origin</span>
      </div>
      <div className="spec-anatomy-piece ph-glass">
        <span className="spec-dot" style={{ background: 'var(--ph-working)' }} aria-hidden="true" />
        {opaque ? 'Respaldo opaco' : 'Vidrio'}
      </div>
    </div>
  );
}

function Anatomy() {
  return (
    <div className="spec-anatomy">
      <div>
        <AnatomyStage />
        <ol className="spec-anatomy-parts" aria-label="Partes del vidrio">
          {PARTS.map(([name, tokens, text], i) => (
            <li key={name}>
              <span className="spec-anatomy-num" aria-hidden="true">{i + 1}</span>
              <strong>{name}</strong>
              <span><code className="spec-token">{tokens}</code> — {text}</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <AnatomyStage opaque />
        <p className="spec-lede" style={{ marginTop: 12 }}>
          Sin backdrop-filter, con transparencia reducida o con data-glass="off": relleno bg-elevated y borde neutro. Misma forma, mismo radio.
        </p>
      </div>
    </div>
  );
}

export function ColorProfundidad() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [ambient, setAmbient] = useState<Ambient>('blue');
  const [glass, setGlass] = useState<Glass>('on');

  return (
    <div className="spec spec-root" data-theme={theme} data-ambient={ambient} data-glass={glass}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
        <Segmented label="Vidrio" options={GLASS_OPTIONS} value={glass} onChange={setGlass} />
      </div>

      <Section id="spec-p-escena" title="Lienzo con profundidad" lede="Contenido opaco sobre el lienzo; barra, dock, menú y actividad flotan en vidrio. Datos sintéticos.">
        <DepthScene />
      </Section>

      <Section id="spec-p-pildoras" title="Píldoras de sesión" lede="Un negro, o un blanco, con el tono de la sesión. El texto siempre en tinta.">
        <ul className="spec-pills" aria-label="Píldoras de sesión">
          {PILLS.map((p) => (
            <li key={p.hue} className="ph-pill-tinted" style={{ '--c': `var(--ph-sys-${p.hue})` } as CSSProperties}>
              <span className="spec-dot" aria-hidden="true" />
              <span className="spec-pill-name">{p.name}</span>
              <span className="spec-pill-time">{p.time}</span>
              <span className="spec-visually-hidden">, {HUES.find(([h]) => h === p.hue)?.[1]}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="spec-p-anatomia" title="Anatomía del vidrio" lede="Cuatro partes y sus tokens, sobre salida de terminal para ver el desenfoque en el peor caso.">
        <Anatomy />
      </Section>

      <Section id="spec-p-regla" title="Regla" lede="Dónde va el vidrio y dónde no.">
        <div className="spec-rules">
          <p>El vidrio es solo para lo que flota sobre el lienzo: barras, dock, menús, popovers y avisos de actividad.</p>
          <p>Terminales, código, diff, listas y cualquier panel de contenido son siempre opacos; el color del proyecto llega a ellos solo a través del lienzo.</p>
        </div>
      </Section>
    </div>
  );
}
