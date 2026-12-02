import { useState, type ReactNode } from 'react';
import { Section, TablaTokens, Uso } from './ColorKit';
import {
  AMBIENT_OPTIONS,
  DIFF,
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

function Terminal() {
  return (
    <div className="spec-panel spec-a-term">
      <PanelHead title="Terminal" meta="zsh · 120×32" />
      <div className="spec-mono-block spec-term" tabIndex={0} role="region" aria-label="Salida de terminal">
        <Prompt cmd="git status" />
        <span className="spec-line">En la rama feature/vidrio</span>
        <span className="spec-line" style={a('green')}>{'  modificado:   src/foundations/tokens.css'}</span>
        <span className="spec-line" style={a('red')}>{'  modificado:   src/foundations/specimen.css'}</span>
        <Prompt cmd="npm test" />
        <span className="spec-line"><span style={a('green')}>ok  </span> tokens › contraste texto   9 ms</span>
        <span className="spec-line"><span style={a('red')}>FAIL</span> vidrio › respaldo opaco  31 ms</span>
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
        <span className="spec-activity" role="status">
          <span className="spec-dot" aria-hidden="true" />
          Trabajando · 3 sesiones
        </span>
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

      <Terminal />
      <Sessions />
      <Diff />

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
  ['Relleno translúcido', 'glass-bg · glass-tinted-bg', 'Neutro con alfa .34 en oscuro y .46 en claro; teñido, mezcla el ambiente al 15%.'],
  ['Desenfoque + saturación', 'glass-blur · glass-saturate', '32 px y 1,7: el color de debajo se recoge sin leerse.'],
  ['Borde de luz', 'glass-edge · glass-highlight', 'Degradado vertical de 1 px y una línea interior arriba.'],
  ['Sombra', 'glass-shadow', 'Separa la pieza del lienzo; más densa en oscuro.'],
];

const STAGE: [string, string][] = [
  ['bright-green', 'ok   tokens › sys definidos'],
  ['bright-red', 'FAIL vidrio › respaldo opaco'],
  ['bright-blue', 'info 3 sesiones abiertas'],
  ['bright-yellow', 'aviso: 2 archivos sin formatear'],
  ['bright-magenta', '(feature/vidrio)'],
  ['bright-cyan', '~/proyectos/phantom-workspace'],
  ['bright-green', 'ok   tokens › contraste texto'],
  ['bright-red', 'FAIL especimen › 360 px'],
  ['bright-blue', 'info rama al día con origin'],
  ['bright-yellow', 'aviso: rama con 2 commits'],
];

function Anatomy() {
  return (
    <div className="spec-stack">
      <div className="spec-anatomy-stage">
        <div className="spec-mono-block spec-term" aria-hidden="true">
          {STAGE.map(([c, text], i) => (
            <span key={i} className="spec-line" style={a(c)}>
              {text}
              <span className="spec-anatomy-band" style={{ background: `var(--ph-ansi-${c})` }} />
            </span>
          ))}
        </div>
        <div className="spec-anatomy-piece ph-glass">
          <span className="spec-dot" style={{ background: 'var(--ph-working)' }} aria-hidden="true" />
          Vidrio
        </div>
        <div data-glass="off" style={{ position: 'relative', width: '100%' }}>
          <div className="spec-anatomy-piece ph-glass">
            <span className="spec-dot" style={{ background: 'var(--ph-working)' }} aria-hidden="true" />
            Respaldo opaco
          </div>
        </div>
      </div>
      <ol className="spec-anatomy-parts" aria-label="Partes del vidrio">
        {PARTS.map(([name, tokens, text], i) => (
          <li key={name}>
            <span className="spec-anatomy-num" aria-hidden="true">{i + 1}</span>
            <strong>{name}</strong>
            <span><code className="spec-token">{tokens}</code> — {text}</span>
          </li>
        ))}
      </ol>
      <p className="spec-lede">
        Sin backdrop-filter, con transparencia reducida o con data-glass="off": relleno bg-elevated y borde neutro. Misma forma, mismo radio.
      </p>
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

      <Section id="spec-p-escena" title="Lienzo con profundidad" lede="Contenido opaco sobre el lienzo; barra, dock y menú flotan en vidrio. Datos sintéticos.">
        <DepthScene />
      </Section>

      <Section id="spec-p-anatomia" title="Anatomía del vidrio" lede="Vidrio y respaldo opaco sobre la misma salida de terminal, el peor caso para el desenfoque.">
        <Anatomy />
      </Section>
    </div>
  );
}

export function ProfundidadUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <nav className="spec-dock ph-glass" aria-label="Dock de ejemplo" style={{ position: 'relative', left: 'auto', bottom: 'auto', transform: 'none' }}>
              <button type="button" className="spec-icon-btn" aria-label="Terminal"><Icon>{DOCK[0]?.[1]}</Icon></button>
              <button type="button" className="spec-icon-btn" aria-label="Nota"><Icon>{DOCK[2]?.[1]}</Icon></button>
            </nav>
          ),
          texto: 'Dock, barra superior, menús y popovers: lo que flota sobre el lienzo va en vidrio.',
        },
        {
          ejemplo: (
            <div className="spec-panel">
              <PanelHead title="Terminal" meta="zsh" />
              <div className="spec-mono-block spec-term"><Prompt cmd="npm test" /></div>
            </div>
          ),
          texto: 'La terminal es contenido: panel opaco con terminal-bg.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="spec-panel ph-glass">
              <PanelHead title="Diff" meta="+2 −2" />
              <div className="spec-mono-block"><span style={{ color: 'var(--ph-diff-add)' }}>+ --ph-focus: var(--ph-tint);</span></div>
            </div>
          ),
          texto: 'Diff, código o listas en vidrio: el contenido compite con lo que hay detrás.',
        },
        {
          ejemplo: (
            <header className="spec-topbar ph-glass" style={{ position: 'relative', inset: 'auto' }}>
              <span className="spec-activity ph-glass" style={{ marginLeft: 0 }}>
                <span className="spec-dot" aria-hidden="true" />
                Trabajando
              </span>
            </header>
          ),
          texto: 'Vidrio dentro de vidrio: el desenfoque anidado no se ve. Dentro de una barra, relleno simple.',
        },
      ]}
    />
  );
}

export function ProfundidadTokens() {
  return (
    <TablaTokens
      label="Tokens de vidrio"
      filas={[
        ['glass-bg', 'blanco / .46', '.24 .006 265 / .34', 'Relleno del vidrio neutro.'],
        ['glass-tinted-bg', 'ambient 15% + glass-bg', 'ambient 15% + glass-bg', 'Vidrio que recoge el color del proyecto.'],
        ['glass-blur', '32px', '32px', 'Desenfoque de lo que queda detrás.'],
        ['glass-saturate', '1,7', '1,7', 'Aviva el color recogido.'],
        ['glass-edge', 'blanco .9 → negro .08', 'blanco .24 → .06', 'Borde de luz de 1 px.'],
        ['glass-highlight', 'blanco / .7 interior', 'blanco / .14 interior', 'Línea de luz superior.'],
        ['glass-shadow', 'negro / .14 · 36 px', 'negro / .38 · 36 px', 'Separa la pieza del lienzo.'],
      ]}
    />
  );
}
