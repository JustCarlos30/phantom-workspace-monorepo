import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Section, TablaTokens, TokenName, Uso } from './ColorKit';
import { THEME_OPTIONS, Segmented } from './ColorSpecimen';
import type { Theme } from './ColorSpecimen';
import {
  DemoButton,
  DemoChip,
  DemoMenu,
  DemoPanel,
  DemoRow,
  DemoSelect,
  DemoToast,
  Icon,
} from './FoundationKit';
import type { DemoMenuItem, DemoOption } from './FoundationKit';
import './specimen.css';
import './elevacion.specimen.css';

const BRANCHES: DemoOption[] = [
  { id: 'main', label: 'main', icon: 'branch' },
  { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
  { id: 'foco', label: 'fix/foco-teclado', icon: 'branch' },
];

const MENU: DemoMenuItem[] = [
  { id: 'rename', label: 'Renombrar sesión', icon: 'file' },
  { id: 'dup', label: 'Duplicar', icon: 'plus', selected: true },
  { id: 'close', label: 'Cerrar', icon: 'x' },
];

const REDUCED = '(prefers-reduced-transparency: reduce)';

/** Los menús de React Aria se montan en <body>: allí también debe regir el tema elegido. */
function useBodyTheme(theme: Theme) {
  useEffect(() => {
    const prev = document.body.getAttribute('data-theme');
    document.body.setAttribute('data-theme', theme);
    return () => {
      if (prev === null) document.body.removeAttribute('data-theme');
      else document.body.setAttribute('data-theme', prev);
    };
  }, [theme]);
}

function useReducedTransparency() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(REDUCED);
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/* ---------- (a) Cuatro planos ---------- */

function Plane({ name, tokens, lives, children }: { name: string; tokens: string[]; lives: string[]; children: ReactNode }) {
  return (
    <div className="elev-plane">
      <h3 className="elev-plane-name">{name}</h3>
      <div className="elev-plane-tokens">
        {tokens.map((t) => <TokenName key={t} name={t} />)}
      </div>
      {children}
      <ul className="elev-lives" aria-label={`Vive en ${name.toLowerCase()}`}>
        {lives.map((l) => <li key={l}>{l}</li>)}
      </ul>
    </div>
  );
}

function Planes() {
  return (
    <div className="elev-canvas">
      <div className="elev-planes">
        <Plane name="Hundido" tokens={['well']} lives={['Terminal', 'Diff y código']}>
          <DemoPanel plane="well" className="elev-tile" aria-label="Plano hundido">
            <div className="elev-code">
              <span>$ git diff</span>
              <span className="elev-code-del">- --ph-focus: azul;</span>
              <span className="elev-code-add">+ --ph-focus: var(--ph-tint);</span>
            </div>
          </DemoPanel>
        </Plane>

        <Plane name="Plano" tokens={['surface', 'border']} lives={['Paneles', 'Filas de sesión']}>
          <DemoPanel plane="flat" className="elev-tile" aria-label="Plano plano">
            <DemoRow icon="bot" meta="00:12">Rediseño del color</DemoRow>
            <DemoRow icon="bot" meta="00:03">Radar Git</DemoRow>
          </DemoPanel>
        </Plane>

        <Plane name="Elevado" tokens={['bg-elevated', 'shadow-raised']} lives={['Tarjetas', 'Avisos en línea']}>
          <DemoPanel plane="raised" className="elev-tile" aria-label="Plano elevado" title="Resumen">
            <p className="elev-text">3 archivos cambiados en feature/vidrio.</p>
            <div className="elev-inline">
              <DemoChip dot="working">Trabajando</DemoChip>
              <DemoButton size="sm">Ver diff</DemoButton>
            </div>
          </DemoPanel>
        </Plane>

        <Plane name="Flotante" tokens={['glass-bg', 'shadow-float']} lives={['Menús y popovers', 'Toasts y diálogos']}>
          <DemoPanel plane="float" className="elev-tile" aria-label="Plano flotante">
            <DemoRow icon="file">Renombrar sesión</DemoRow>
            <DemoRow icon="plus">Duplicar</DemoRow>
          </DemoPanel>
        </Plane>
      </div>
    </div>
  );
}

/* ---------- (b) Escena apilada ---------- */

function Scene() {
  return (
    <div className="elev-canvas elev-scene">
      <DemoPanel plane="flat" title="Rediseño del color">
        <div className="elev-inline"><DemoChip>2 · Plano</DemoChip></div>
        <DemoPanel plane="well" aria-label="Terminal">
          <DemoChip>1 · Hundido</DemoChip>
          <div className="elev-code">
            <span>$ npm test</span>
            <span>ok   tokens › roles resuelven</span>
          </div>
        </DemoPanel>
        <DemoRow icon="bot" meta="00:12">Rediseño del color</DemoRow>
        <DemoPanel plane="raised" title="Resumen">
          <DemoChip>3 · Elevado</DemoChip>
          <p className="elev-text">Lo elevado se despega un palmo; lo flotante cae encima.</p>
        </DemoPanel>
      </DemoPanel>

      <div className="elev-scene-float">
        <DemoToast tone="success" title="Sesión lista">
          <DemoChip>4 · Flotante</DemoChip>
        </DemoToast>
        <DemoMenu items={MENU} aria-label="Menú de sesión" />
      </div>

      <ol className="elev-legend" aria-label="Los cuatro planos">
        <li><strong>1 · Hundido</strong><TokenName name="well" /></li>
        <li><strong>2 · Plano</strong><TokenName name="surface" /></li>
        <li><strong>3 · Elevado</strong><TokenName name="shadow-raised" /></li>
        <li><strong>4 · Flotante</strong><TokenName name="shadow-float" /></li>
      </ol>
    </div>
  );
}

/* ---------- (c) Lo flotante nace de su origen ---------- */

function Verdict({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className="elev-verdict" data-ok={String(ok)}>
      <Icon name={ok ? 'check' : 'x'} />
      {ok ? 'Sí' : 'No'}: {children}
    </span>
  );
}

function Origin() {
  return (
    <div className="elev-origin">
      <div className="elev-origin-col">
        <Verdict ok>nace de su control</Verdict>
        <div className="elev-origin-stage">
          <DemoSelect label="Rama" options={BRANCHES} defaultSelectedKey="main" />
        </div>
        <dl className="elev-facts">
          <dt>Distancia</dt><dd>6 px, <TokenName name="float-offset" /></dd>
          <dt>Ancho</dt><dd>el del control</dd>
          <dt>Radio</dt><dd><TokenName name="radius-group" /></dd>
          <dt>Sombra</dt><dd><TokenName name="shadow-float" /></dd>
        </dl>
        <p className="elev-text">Ábrelo con clic, Enter o ↓: es el menú real y crece desde el control.</p>
      </div>

      <div className="elev-origin-col">
        <Verdict ok={false}>ventana ajena</Verdict>
        <div className="elev-origin-stage">
          <span className="demo-label">Rama</span>
          <DemoButton className="elev-wide" icon="branch">main<Icon name="chevron-down" /></DemoButton>
          <DemoMenu className="elev-alien" items={BRANCHES.map((b, i) => ({ ...b, selected: i === 0 }))} aria-label="Menú desfasado" />
        </div>
        <dl className="elev-facts">
          <dt>Distancia</dt><dd>24 px, desfasado</dd>
          <dt>Ancho</dt><dd>más estrecho que el control</dd>
          <dt>Radio</dt><dd><TokenName name="radius-mark" /></dd>
          <dt>Sombra</dt><dd><TokenName name="shadow-raised" /></dd>
        </dl>
        <p className="elev-text">Parece otra ventana: no se lee como parte del control.</p>
      </div>
    </div>
  );
}

/* ---------- (d) Respaldo opaco ---------- */

function Behind() {
  return (
    <div className="elev-behind" aria-hidden="true" inert>
      <DemoRow icon="bot" meta="00:12">Rediseño del color</DemoRow>
      <DemoRow icon="bot" meta="00:03">Radar Git</DemoRow>
      <DemoRow icon="bot" meta="01:15">Servicios Docker</DemoRow>
      <span className="elev-blob" />
    </div>
  );
}

function Backing() {
  const reduced = useReducedTransparency();
  return (
    <div className="elev-canvas">
      <div className="elev-backing">
        {([['glass', 'Con vidrio', 'glass-bg'], ['opaque', 'Respaldo opaco', 'bg-elevated']] as const).map(([mode, name, token]) => (
          <div key={mode} className="elev-backing-col" data-backing={mode}>
            <h3 className="elev-plane-name">{name}</h3>
            <TokenName name={token} />
            <div className="elev-stack">
              <Behind />
              <DemoMenu className="elev-over" items={MENU} aria-label={`Menú: ${name.toLowerCase()}`} />
            </div>
          </div>
        ))}
      </div>
      <p className="elev-text">
        Con <code className="spec-token">prefers-reduced-transparency: reduce</code> todo lo flotante usa el respaldo opaco.
        Tu sistema ahora: {reduced ? 'pide menos transparencia, así que ambos son opacos.' : 'permite transparencia.'}
      </p>
    </div>
  );
}

export function Elevacion() {
  const [theme, setTheme] = useState<Theme>('dark');
  useBodyTheme(theme);

  return (
    <div className="spec spec-root elev" data-theme={theme} data-ambient="blue">
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <Section id="elev-planos" title="Cuatro planos" lede="Hundido, plano, elevado y flotante, lado a lado sobre el lienzo con ambiente.">
        <Planes />
      </Section>

      <Section id="elev-escena" title="Escena apilada" lede="Los cuatro a la vez: cada plano se lee contra el que tiene debajo.">
        <Scene />
      </Section>

      <Section id="elev-origen" title="Lo flotante nace de su origen" lede="Mismo ancho, misma distancia, mismo radio y misma sombra que el control que lo abre.">
        <Origin />
      </Section>

      <Section id="elev-respaldo" title="Respaldo opaco" lede="El vidrio es un lujo, no un requisito: sin transparencia, el menú sigue legible.">
        <Backing />
      </Section>
    </div>
  );
}

/* ---------- Uso y tokens ---------- */

function Stage({ children }: { children: ReactNode }) {
  return <div className="elev-uso-stage">{children}</div>;
}

export function ElevacionUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Stage>
              <DemoPanel plane="raised" title="Resumen">
                <p className="elev-text">3 archivos cambiados.</p>
              </DemoPanel>
            </Stage>
          ),
          texto: 'Sombra en lo elevado: la tarjeta lleva shadow-raised, corta y de contacto.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoToast tone="info" title="Sesión guardada">Se retoma donde la dejaste.</DemoToast>
            </Stage>
          ),
          texto: 'Vidrio y shadow-float en lo flotante: un toast sobre el lienzo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Stage>
              <DemoPanel plane="flat" title="Sesiones" className="elev-bad-shadow">
                <DemoRow icon="bot">Radar Git</DemoRow>
              </DemoPanel>
            </Stage>
          ),
          texto: 'Sombra en un plano plano: un panel con shadow-float parece flotar sin motivo.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoPanel plane="flat" title="Sesiones" className="elev-bad-glass">
                <DemoRow icon="bot">Radar Git</DemoRow>
              </DemoPanel>
            </Stage>
          ),
          texto: 'Vidrio en un panel plano: el vidrio es solo de lo flotante.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoToast tone="info" title="Sesión guardada" className="elev-tinted" />
              <DemoToast tone="warning" title="Cambios sin guardar" className="elev-tinted" />
            </Stage>
          ),
          texto: 'Dos flotantes teñidos a la vez: el ambiente tiñe un solo flotante.',
        },
      ]}
    />
  );
}

export function ElevacionTokens() {
  return (
    <TablaTokens
      label="Tokens de elevación"
      filas={[
        ['well', '.975 .003 265', '.145 .004 265', 'Plano hundido: terminal, diff y código.'],
        ['surface · border', '1 0 · negro / .10', '.185 .005 265 · blanco / .10', 'Plano: paneles y filas.'],
        ['bg-elevated', '1 0', '.23 .006 265', 'Elevado, y respaldo opaco del vidrio.'],
        ['shadow-raised', '0 1px 2px negro / .10 + aro negro / .04', '0 1px 2px negro / .50 + aro blanco / .04', 'Sombra corta de contacto del plano elevado.'],
        ['glass-bg', 'blanco / .46', '.24 .006 265 / .34', 'Vidrio del plano flotante.'],
        ['glass-blur · glass-saturate', '32px · 1.7', '32px · 1.7', 'Desenfoque y saturación tras el vidrio.'],
        ['shadow-float', '0 18px 44px negro / .16 + 0 2px 6px / .10', '0 18px 44px negro / .50 + 0 2px 6px / .40', 'Sombra larga y suave más contacto del flotante.'],
        ['glass-tinted-bg', 'ambient 15% + glass-bg', 'ambient 15% + glass-bg', 'Vidrio teñido: un solo flotante a la vez.'],
        ['canvas-ambient', 'dos radiales del ambiente', 'dos radiales del ambiente', 'Lienzo con ambiente bajo los planos.'],
        ['float-offset', '6px', '6px', 'Distancia entre lo flotante y su origen.'],
      ]}
    />
  );
}
