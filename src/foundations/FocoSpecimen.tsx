import { useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { DemoButton, DemoField, DemoPanel, DemoRow } from './FoundationKit';
import type { IconName } from './FoundationKit';
import { AMBIENT_OPTIONS, Segmented, THEME_OPTIONS } from './ColorSpecimen';
import type { Ambient, Theme } from './ColorSpecimen';
import { Section, TablaTokens, TokenName, Uso } from './ColorKit';
import './specimen.css';
import './foco.specimen.css';

interface Item {
  id: string;
  label: string;
  icon: IconName;
  meta: string;
}

const ITEMS: Item[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder', meta: '3 archivos' },
  { id: 'git', label: 'Radar Git', icon: 'branch', meta: '1 rama' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal', meta: '2 activos' },
];

/* ---------- (a) Banco de prueba ---------- */

type Foco = 'idle' | 'raton' | 'teclado' | 'campo';

const FOCO_TEXT: Record<Foco, string> = {
  idle: 'Sin foco todavía.',
  raton: 'Foco con ratón: no aparece aro.',
  teclado: 'Foco con teclado: aparece el aro.',
  campo: 'Foco en un campo: borde fino, sin aro ni halo.',
};

function Banco() {
  const [foco, setFoco] = useState<Foco>('idle');
  const [marcadas, setMarcadas] = useState<string[]>(['color']);

  const onFocus = (e: FocusEvent<HTMLElement>) => {
    const t = e.target;
    if (t instanceof HTMLInputElement) setFoco('campo');
    else setFoco(t.matches(':focus-visible') ? 'teclado' : 'raton');
  };
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setFoco('idle');
  };

  return (
    <div onFocus={onFocus} onBlur={onBlur}>
      <p className="foco-hint">Prueba con clic y luego con Tab.</p>
      <div className="foco-grid">
        <div className="foco-card">
          <h3 className="foco-card-title">Botones</h3>
          <div className="foco-wrap">
            <DemoButton variant="primary">Nueva sesión</DemoButton>
            <DemoButton>Retomar</DemoButton>
            <DemoButton variant="ghost">Cancelar</DemoButton>
          </div>
        </div>
        <div className="foco-card">
          <h3 className="foco-card-title">Filas</h3>
          <div className="foco-list" role="group" aria-label="Filas de prueba">
            {ITEMS.map((it) => (
              <DemoRow
                key={it.id}
                icon={it.icon}
                meta={it.meta}
                isSelected={marcadas.includes(it.id)}
                onChange={(on) => setMarcadas((m) => (on ? [...m, it.id] : m.filter((x) => x !== it.id)))}
              >
                {it.label}
              </DemoRow>
            ))}
          </div>
        </div>
        <div className="foco-card">
          <h3 className="foco-card-title">Campos</h3>
          <DemoField label="Nombre de sesión" placeholder="Rediseño del color" />
          <DemoField label="Rama" placeholder="feature/vidrio" />
        </div>
      </div>
      <p className="foco-readout" role="status">{FOCO_TEXT[foco]}</p>
    </div>
  );
}

/* ---------- (b) Matriz de estados ---------- */

type Estado = 'reposo' | 'hover' | 'pulsado' | 'seleccionado' | 'foco' | 'deshabilitado';

const ESTADOS: [Estado, string][] = [
  ['reposo', 'Reposo'],
  ['hover', 'Hover'],
  ['pulsado', 'Pulsado'],
  ['seleccionado', 'Seleccionado'],
  ['foco', 'Foco de teclado'],
  ['deshabilitado', 'Deshabilitado'],
];

interface Pieza {
  titulo: string;
  tokens: Partial<Record<Estado, string>>;
  render: (e: Estado) => ReactNode;
}

const PIEZAS: Pieza[] = [
  {
    titulo: 'Botón',
    tokens: { hover: 'fill-hover', pulsado: 'fill-press', foco: 'focus-ring', deshabilitado: 'ink-disabled' },
    render: (e) =>
      e === 'seleccionado' ? null : <DemoButton isDisabled={e === 'deshabilitado'}>Retomar</DemoButton>,
  },
  {
    titulo: 'Fila',
    tokens: { hover: 'fill', pulsado: 'fill-hover', seleccionado: 'selection', foco: 'focus-ring', deshabilitado: 'ink-disabled' },
    render: (e) => (
      <DemoRow icon="folder" isSelected={e === 'seleccionado'} isDisabled={e === 'deshabilitado'}>
        Radar Git
      </DemoRow>
    ),
  },
  {
    titulo: 'Campo',
    tokens: { hover: 'border-strong', foco: 'field-focus-border', deshabilitado: 'ink-disabled' },
    render: (e) =>
      e === 'pulsado' || e === 'seleccionado' ? null : (
        <DemoField label="Rama" placeholder="feature/vidrio" isDisabled={e === 'deshabilitado'} />
      ),
  },
];

function Matriz() {
  return (
    <div>
      {PIEZAS.map((p) => (
        <div key={p.titulo} className="foco-piece">
          <h3 className="foco-piece-title">{p.titulo}</h3>
          <div className="foco-matrix">
            {ESTADOS.map(([estado, nombre]) => {
              const pieza = p.render(estado);
              const token = p.tokens[estado];
              return (
                <div key={estado} className="foco-cell" data-force={estado}>
                  <div className="foco-cell-demo">
                    {pieza ?? <span className="foco-na">No aplica</span>}
                  </div>
                  <div className="foco-cell-state">
                    <span>{nombre}</span>
                    {token && <TokenName name={token} />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- (c) Selección simple y múltiple ---------- */

function Listas() {
  const [uno, setUno] = useState<string>('color');
  const [varios, setVarios] = useState<string[]>(['color', 'docker']);
  return (
    <div className="foco-grid">
      <div className="foco-card">
        <h3 className="foco-card-title">Selección simple</h3>
        <div className="foco-list" role="group" aria-label="Selección simple">
          {ITEMS.map((it) => (
            <DemoRow key={it.id} icon={it.icon} meta={it.meta} isSelected={uno === it.id} onChange={() => setUno(it.id)}>
              {it.label}
            </DemoRow>
          ))}
        </div>
      </div>
      <div className="foco-card">
        <h3 className="foco-card-title">Selección múltiple</h3>
        <div className="foco-list" role="group" aria-label="Selección múltiple">
          {ITEMS.map((it) => (
            <DemoRow
              key={it.id}
              icon={it.icon}
              meta={it.meta}
              isSelected={varios.includes(it.id)}
              onChange={(on) => setVarios((v) => (on ? [...v, it.id] : v.filter((x) => x !== it.id)))}
            >
              {it.label}
            </DemoRow>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- (d) Panel activo ---------- */

type PanelId = 'terminal' | 'diff';

const PANELES: [PanelId, string, string][] = [
  ['terminal', 'Terminal', 'zsh · 120×32. Los comandos de la sesión salen aquí.'],
  ['diff', 'Diff', 'tokens.css +2 −2. Los cambios pendientes de revisar.'],
];

function Paneles() {
  const [activo, setActivo] = useState<PanelId>('terminal');
  const onKey = (e: KeyboardEvent<HTMLElement>, id: PanelId) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActivo(id);
    }
  };
  return (
    <div className="foco-grid">
      {PANELES.map(([id, titulo, texto]) => (
        <DemoPanel
          key={id}
          className="foco-panel"
          title={titulo}
          tabIndex={0}
          aria-current={activo === id ? 'true' : undefined}
          data-active={activo === id ? '' : undefined}
          onClick={() => setActivo(id)}
          onKeyDown={(e) => onKey(e, id)}
        >
          <p className="foco-panel-body">{texto}</p>
        </DemoPanel>
      ))}
    </div>
  );
}

/* ---------- (e) Campo de texto ---------- */

function Campos() {
  return (
    <div className="foco-grid">
      <div className="foco-card">
        <DemoField label="Nombre de sesión" placeholder="Rediseño del color" />
      </div>
      <div className="foco-card">
        <DemoField label="Rama" placeholder="feature/vidrio" />
      </div>
    </div>
  );
}

/* ---------- Página ---------- */

export function Foco() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [ambient, setAmbient] = useState<Ambient>('blue');

  return (
    <div className="spec spec-root" data-theme={theme} data-ambient={ambient}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
      </div>

      <Section id="spec-foco-banco" title="Banco de prueba" lede="Con ratón no aparece aro; con teclado sí. Los campos usan borde fino en ambos casos.">
        <Banco />
      </Section>

      <Section id="spec-foco-matriz" title="Matriz de estados" lede="Seis estados por pieza, todos visibles a la vez. Cada celda sigue respondiendo.">
        <Matriz />
      </Section>

      <Section id="spec-foco-seleccion" title="Selección" lede="Relleno selection sin borde, con una o varias filas marcadas.">
        <Listas />
      </Section>

      <Section id="spec-foco-activo" title="Panel activo" lede="Haz clic en un panel: su título pasa a tinta plena y el otro se atenúa, sin color.">
        <Paneles />
      </Section>

      <Section id="spec-foco-campo" title="Campo de texto" lede="Al enfocar, borde fino en el color del proyecto, sin halo.">
        <Campos />
      </Section>
    </div>
  );
}

/* ---------- Uso ---------- */

function AntesBoton() {
  const [on, setOn] = useState(false);
  return (
    <span
      className="foco-antes"
      data-on={on ? '' : undefined}
      onPointerDown={() => setOn(true)}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
    >
      <DemoButton>Retomar</DemoButton>
    </span>
  );
}

export function FocoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="foco-demo">
              <DemoRow icon="folder" isSelected meta="3 archivos">Rediseño del color</DemoRow>
            </div>
          ),
          texto: 'Seleccionado es un relleno suave del color del proyecto, sin borde.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <DemoField label="Rama" placeholder="feature/vidrio" />
            </div>
          ),
          texto: 'Campo de texto: al enfocar, borde fino en el color del proyecto, sin halo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo">
              <AntesBoton />
            </div>
          ),
          texto: 'Antes: cada clic pintaba un borde de color, también con ratón. Pulsa el botón.',
        },
        {
          ejemplo: (
            <div className="foco-demo foco-antes-row">
              <DemoRow icon="folder" isSelected meta="3 archivos">Rediseño del color</DemoRow>
            </div>
          ),
          texto: 'Selección con relleno y además un borde de color: el borde sobra.',
        },
      ]}
    />
  );
}

export function FocoTokens() {
  return (
    <TablaTokens
      label="Tokens de foco y selección"
      filas={[
        ['focus', '= tint', '= tint', 'Color del foco: sigue el color del proyecto.'],
        ['focus-ring', '= focus', '= focus', 'Aro de teclado en botones y filas.'],
        ['focus-ring-width · focus-ring-offset', '2px · 2px', '2px · 2px', 'Grosor y separación del aro.'],
        ['field-focus-border', '= focus', '= focus', 'Borde fino del campo enfocado.'],
        ['selection', '= tint-soft', '= tint-soft', 'Relleno de lo seleccionado, sin borde.'],
        ['active-border', '= border-strong', '= border-strong', 'Borde del panel activo, sin color.'],
        ['press-scale', '.97', '.97', 'Escala al pulsar; 1 con movimiento reducido.'],
      ]}
    />
  );
}
