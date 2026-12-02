import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { DemoButton, DemoChip, DemoField, DemoPanel, DemoRow, DemoSidebar, DemoStatus, Icon } from './FoundationKit';
import type { DemoSidebarSection } from './FoundationKit';
import { Section, TablaTokens, TokenName, Uso } from './ColorKit';
import { Segmented, THEME_OPTIONS } from './ColorSpecimen';
import type { Theme } from './ColorSpecimen';
import './espaciado.specimen.css';

/* ---------- Datos ---------- */

const SCALE: [number, string][] = [
  [2, 'Hilo entre filas de una lista.'],
  [4, 'Relleno del menú y de los conmutadores.'],
  [6, 'Icono y texto (gap-inline).'],
  [8, 'Hermanos (gap-related) y lados de una fila.'],
  [12, 'Lados de un control y relleno de grupo.'],
  [16, 'Entre grupos (gap-group) y relleno de panel.'],
  [20, 'Relleno de ventana (inset-window).'],
  [24, 'Entre secciones (gap-section).'],
  [32, 'Respiro de página.'],
  [48, 'Margen de composición mayor.'],
];

const PROYECTOS: DemoSidebarSection = {
  title: 'Proyectos',
  items: [
    { id: 'phantom', label: 'phantom-workspace', icon: 'folder', meta: '3' },
    { id: 'diseno', label: 'sistema-de-diseno', icon: 'folder', meta: '1' },
  ],
};

const SESIONES: DemoSidebarSection = {
  title: 'Sesiones',
  items: [
    { id: 'color', label: 'Rediseño del color', status: 'working' },
    { id: 'git', label: 'Radar Git', status: 'attention' },
    { id: 'voz', label: 'Dictado por voz', status: 'done' },
  ],
};

const SECTIONS: DemoSidebarSection[] = [PROYECTOS, SESIONES];

interface Zone {
  token: string;
  px: number;
  kind: 'inset' | 'gap';
  use: string;
}

const ZONES: Zone[] = [
  { token: 'inset-panel', px: 16, kind: 'inset', use: 'Del borde del panel a su contenido.' },
  { token: 'inset-group', px: 12, kind: 'inset', use: 'Del borde de la barra lateral a sus filas.' },
  { token: 'inset-control', px: 12, kind: 'inset', use: 'Lados de un botón.' },
  { token: 'inset-row', px: 8, kind: 'inset', use: 'Lados de una fila.' },
  { token: 'gap-section', px: 24, kind: 'gap', use: 'Entre secciones de la barra.' },
  { token: 'gap-group', px: 16, kind: 'gap', use: 'Entre bloques del panel.' },
  { token: 'gap-related', px: 8, kind: 'gap', use: 'Entre botones hermanos.' },
];

/** Márgenes sueltos a propósito: ninguno está en la escala. */
const JITTER: CSSProperties[] = [
  { margin: '0 0 3px 6px' },
  { margin: '5px 2px 0 0' },
  { margin: '1px 0 9px 11px' },
  { margin: '7px 0 2px 2px' },
  { margin: '0 0 5px 13px' },
];

type Density = 'compact' | 'comfortable';

const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: 'compact', label: 'Compacta' },
  { value: 'comfortable', label: 'Holgada' },
];

interface Height {
  token: string;
  label: string;
  px: Record<Density, number>;
}

const CONTROL_HEIGHTS: Height[] = [
  { token: 'size-control-sm', label: 'Control pequeño', px: { compact: 28, comfortable: 32 } },
  { token: 'size-control', label: 'Control', px: { compact: 32, comfortable: 36 } },
  { token: 'size-control-lg', label: 'Control grande', px: { compact: 40, comfortable: 40 } },
];

const ROW_HEIGHTS: Height[] = [
  { token: 'size-row', label: 'Fila', px: { compact: 28, comfortable: 32 } },
  { token: 'size-row-comfortable', label: 'Fila amplia', px: { compact: 36, comfortable: 36 } },
];

/* ---------- Piezas locales ---------- */

function Flag({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={ok ? 'spec-uso-mark' : 'spec-uso-mark spec-uso-mark-no'}>
      <Icon name={ok ? 'check' : 'x'} size="sm" />
      {children}
    </span>
  );
}

function Escala() {
  return (
    <ul className="esp-scale" aria-label="Escala de espaciado">
      {SCALE.map(([n, use]) => (
        <li key={n} className="esp-scale-row">
          <TokenName name={`space-${n}`} />
          <span className="esp-scale-track" aria-hidden="true">
            <span className="esp-scale-bar" style={{ width: `var(--ph-space-${n})` }} />
          </span>
          <span className="esp-scale-px">{n} px</span>
          <span className="esp-scale-use">{use}</span>
        </li>
      ))}
    </ul>
  );
}

function Cajas() {
  const [boxes, setBoxes] = useState(false);
  return (
    <>
      <div className="spec-controls">
        <div className="spec-control">
          <span className="spec-control-label">Cajas</span>
          <button type="button" role="switch" aria-checked={boxes} className="esp-switch" onClick={() => setBoxes((v) => !v)}>
            <span className="esp-switch-track" aria-hidden="true">
              <span className="esp-switch-thumb" />
            </span>
            Ver cajas
          </button>
        </div>
      </div>
      <div className="esp-stage" data-boxes={boxes ? 'on' : 'off'}>
        <DemoSidebar className="esp-zones esp-zones-sidebar" aria-label="Barra lateral con cajas" sections={SECTIONS} />
        <DemoPanel plane="flat" title="Nueva sesión" className="esp-zones esp-zones-panel">
          <DemoField label="Nombre de la sesión" placeholder="Rediseño del color" />
          <div className="esp-actions">
            <DemoButton variant="primary">Crear</DemoButton>
            <DemoButton>Cancelar</DemoButton>
          </div>
        </DemoPanel>
      </div>
      <ul className="esp-legend" aria-label="Leyenda de cajas">
        {ZONES.map((z) => (
          <li key={z.token} className="esp-legend-item">
            <span className="esp-swatch" data-kind={z.kind} aria-hidden="true" />
            <span className="esp-legend-body">
              <span className="esp-legend-head">
                <TokenName name={z.token} />
                <span className="esp-scale-px">{z.px} px</span>
              </span>
              <span className="esp-note">
                {z.kind === 'inset' ? 'Relleno' : 'Separación'}: {z.use}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function SidebarSuelta() {
  let n = 0;
  return (
    <nav aria-label="Barra lateral con márgenes sueltos" className="demo-sidebar esp-messy" style={{ padding: '9px 5px 14px 17px' }}>
      {SECTIONS.map((s, si) => (
        <div key={s.title} style={{ margin: si === 0 ? '3px 0 0 0' : '29px 0 0 4px' }}>
          <h3 className="demo-sidebar-title" style={{ padding: '0 0 0 3px', margin: '0 0 9px 0' }}>{s.title}</h3>
          {s.items.map((it) => {
            const jitter = JITTER[n++ % JITTER.length];
            return (
              <DemoRow
                key={it.id}
                icon={it.icon ?? (it.status ? 'bot' : 'folder')}
                meta={it.status ? <DemoStatus status={it.status} /> : it.meta}
                style={{ ...jitter, width: 'auto', padding: '0 5px 0 10px' }}
              >
                {it.label}
              </DemoRow>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function AntesDespues() {
  return (
    <div className="esp-compare">
      <figure className="esp-compare-col">
        <Flag ok={false}>Márgenes sueltos</Flag>
        <SidebarSuelta />
        <figcaption className="esp-note">
          Cada fila con su margen: 3 · 5 · 6 · 7 · 9 · 11 · 13 · 29 px. Los lados no coinciden y el ritmo se rompe.
        </figcaption>
      </figure>
      <figure className="esp-compare-col">
        <Flag ok>Con tokens</Flag>
        <DemoSidebar aria-label="Barra lateral con tokens" sections={SECTIONS} />
        <figcaption className="esp-note">
          <TokenName name="inset-group" /> alrededor, <TokenName name="gap-section" /> entre secciones y{' '}
          <TokenName name="inset-row" /> en cada fila.
        </figcaption>
      </figure>
    </div>
  );
}

function Relacion({ titulo, token, px, nota, children }: { titulo: string; token: string; px: number; nota: string; children: ReactNode }) {
  return (
    <article className="esp-rel">
      <header className="esp-rel-head">
        <h3 className="esp-rel-title">{titulo}</h3>
        <TokenName name={token} />
        <span className="esp-scale-px">{px} px</span>
      </header>
      <div className="esp-rel-demo">{children}</div>
      <p className="esp-note">{nota}</p>
    </article>
  );
}

function Relaciones() {
  return (
    <div className="esp-rels">
      <Relacion titulo="Icono y texto" token="gap-inline" px={6} nota="La pareja se lee como una sola pieza.">
        <div className="esp-inline-demo">
          <DemoButton icon="branch">Rama main</DemoButton>
          <DemoStatus status="working" />
        </div>
      </Relacion>
      <Relacion titulo="Hermanos" token="gap-related" px={8} nota="Piezas del mismo nivel y la misma función.">
        <div className="esp-flow" data-axis="x" data-gap="related">
          <DemoChip dot="working">main</DemoChip>
          <DemoChip>feature/vidrio</DemoChip>
          <DemoChip>docs</DemoChip>
        </div>
      </Relacion>
      <Relacion titulo="Grupos" token="gap-group" px={16} nota="Bloques con su propio rótulo o función.">
        <div className="esp-flow" data-gap="group">
          <div className="esp-flow" data-gap="row">
            <DemoRow icon="folder">phantom-workspace</DemoRow>
            <DemoRow icon="folder">sistema-de-diseno</DemoRow>
          </div>
          <div className="esp-flow" data-gap="row">
            <DemoRow icon="terminal">Terminal</DemoRow>
            <DemoRow icon="branch">Radar Git</DemoRow>
          </div>
        </div>
      </Relacion>
      <Relacion titulo="Secciones" token="gap-section" px={24} nota="Partes de la página con distinto tema.">
        <div className="esp-flow" data-gap="section">
          <DemoPanel plane="well" title="Archivos">
            <DemoStatus status="done" />
          </DemoPanel>
          <DemoPanel plane="well" title="Sesiones">
            <DemoStatus status="working" />
          </DemoPanel>
        </div>
      </Relacion>
    </div>
  );
}

function Alturas() {
  const [density, setDensity] = useState<Density>('compact');
  const item = (h: Height, demo: ReactNode) => (
    <li key={h.token} className="esp-height">
      <span className="esp-height-bar" style={{ height: `var(--ph-${h.token})` }} aria-hidden="true" />
      <div className="esp-height-demo">{demo}</div>
      <div className="esp-height-meta">
        <TokenName name={h.token} />
        <span className="esp-scale-px">{h.px[density]} px</span>
      </div>
    </li>
  );
  const [sm, md, lg] = CONTROL_HEIGHTS;
  const [row, rowWide] = ROW_HEIGHTS;
  return (
    <>
      <div className="spec-controls">
        <Segmented label="Densidad" options={DENSITY_OPTIONS} value={density} onChange={setDensity} />
      </div>
      <div className="esp-density" data-density={density === 'comfortable' ? 'comfortable' : undefined}>
        <ul className="esp-heights" aria-label="Alturas de control y de fila">
          {sm && item(sm, <DemoButton size="sm">Retomar</DemoButton>)}
          {md && item(md, <DemoButton>Retomar</DemoButton>)}
          {lg && item(lg, <DemoButton size="lg">Retomar</DemoButton>)}
          {row && item(row, <DemoRow icon="folder" meta="3">phantom-workspace</DemoRow>)}
          {rowWide && item(rowWide, <DemoRow icon="folder" meta="1" style={{ height: 'var(--ph-size-row-comfortable)' }}>sistema-de-diseno</DemoRow>)}
        </ul>
        <DemoSidebar aria-label="Lista con densidad" sections={[SESIONES]} />
      </div>
    </>
  );
}

export function Espaciado() {
  const [theme, setTheme] = useState<Theme>('dark');
  return (
    <div className="spec spec-root esp" data-theme={theme}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <Section id="esp-escala" title="Escala" lede="Cada barra mide lo que dice su token, sobre un carril de 48 px.">
        <Escala />
      </Section>

      <Section id="esp-cajas" title="Cajas definidas" lede="Activa «Ver cajas»: el relleno (inset) y la separación (gap, rayado) salen en color de selección con su token.">
        <Cajas />
      </Section>

      <Section id="esp-antes-despues" title="Antes y después" lede="La misma barra lateral: a la izquierda con márgenes sueltos, a la derecha con tokens.">
        <AntesDespues />
      </Section>

      <Section id="esp-relaciones" title="Separación por relación" lede="Cuanto más cerca la relación, menos espacio: la distancia dice qué va junto.">
        <Relaciones />
      </Section>

      <Section id="esp-alturas" title="Alturas de control y de fila" lede="Tres alturas de control y dos de fila. La densidad holgada las sube sin tocar el diseño.">
        <Alturas />
      </Section>
    </div>
  );
}

export function EspaciadoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-flow" data-axis="x" data-gap="related">
              <DemoButton size="sm">Retomar</DemoButton>
              <DemoButton size="sm">Pausar</DemoButton>
            </div>
          ),
          texto: 'El contenedor espacia con gap; los botones no llevan margen propio.',
        },
        {
          ejemplo: (
            <DemoPanel plane="flat" title="Nueva sesión">
              <DemoField label="Nombre" placeholder="Rediseño del color" />
            </DemoPanel>
          ),
          texto: 'Solo valores de la escala: relleno inset-panel y separación gap-group.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              <DemoButton size="sm" style={{ marginLeft: 14 }}>Retomar</DemoButton>
              <DemoButton size="sm" style={{ marginLeft: 3 }}>Pausar</DemoButton>
            </div>
          ),
          texto: 'Margen propio en cada componente: al ocultar uno, la separación se descuadra.',
        },
        {
          ejemplo: (
            <DemoPanel plane="flat" title="Nueva sesión" style={{ padding: 13, gap: 11 }}>
              <DemoField label="Nombre" placeholder="Rediseño del color" />
            </DemoPanel>
          ),
          texto: '13 y 11 px no están en la escala: el ritmo se pierde.',
        },
      ]}
    />
  );
}

export function EspaciadoTokens() {
  return (
    <TablaTokens
      label="Tokens de espaciado"
      filas={[
        ['space-2 · space-4 · space-6 · space-8', '2 · 4 · 6 · 8 px', '2 · 4 · 6 · 8 px', 'Escala corta: hilos, relleno de menú, icono y texto, hermanos.'],
        ['space-12 · space-16 · space-20 · space-24', '12 · 16 · 20 · 24 px', '12 · 16 · 20 · 24 px', 'Escala media: grupos, paneles, ventana y secciones.'],
        ['space-32 · space-48', '32 · 48 px', '32 · 48 px', 'Escala larga: respiro de página y composición.'],
        ['inset-control · inset-group', '12 px', '12 px', 'Lados de un control y relleno de grupo o barra lateral.'],
        ['inset-row', '8 px', '8 px', 'Lados de una fila; 12 px en densidad holgada.'],
        ['inset-panel · inset-window · inset-menu', '16 · 20 · 4 px', '16 · 20 · 4 px', 'Relleno de panel, de ventana y de menú.'],
        ['gap-inline · gap-related', '6 · 8 px', '6 · 8 px', 'Icono y texto; hermanos.'],
        ['gap-group · gap-section', '16 · 24 px', '16 · 24 px', 'Entre grupos; entre secciones.'],
        ['size-control-sm · size-control · size-control-lg', '28 · 32 · 40 px', '28 · 32 · 40 px', 'Altura de botones y campos; holgada: 32 · 36 · 40.'],
        ['size-row · size-row-comfortable', '28 · 36 px', '28 · 36 px', 'Altura de fila; size-row sube a 32 en holgada.'],
        ['size-icon-sm · size-icon · size-icon-lg', '14 · 16 · 20 px', '14 · 16 · 20 px', 'Tamaños de icono.'],
      ]}
    />
  );
}
