import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { DemoButton, DemoField, DemoPanel, DemoRow } from './FoundationKit';
import type { IconName } from './FoundationKit';
import { AMBIENT_OPTIONS, Segmented } from './ColorSpecimen';
import type { Ambient } from './ColorSpecimen';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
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

/* ---------- Foco ---------- */

function Banco() {
  const [marcadas, setMarcadas] = useState<string[]>(['color']);
  return (
    <div className="foco-bench">
      <div className="foco-wrap">
        <DemoButton variant="primary">Nueva sesión</DemoButton>
        <DemoButton>Retomar</DemoButton>
        <DemoButton variant="ghost">Cancelar</DemoButton>
      </div>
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
      <DemoField label="Rama" placeholder="feature/vidrio" />
    </div>
  );
}

function Forzado() {
  return (
    <div className="foco-bench foco-forced">
      <div className="foco-wrap">
        <DemoButton>Retomar</DemoButton>
      </div>
      <DemoRow icon="branch" meta="1 rama">Radar Git</DemoRow>
      <DemoField label="Rama" placeholder="feature/vidrio" />
    </div>
  );
}

export function Foco() {
  const [ambient, setAmbient] = useState<Ambient>('blue');
  return (
    <div className="spec spec-root" data-theme="dark" data-ambient={ambient}>
      <div className="spec-controls">
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
      </div>

      <Section id="spec-foco-banco" title="Prueba con clic y luego con Tab" lede="Con ratón no aparece aro; con teclado sí. El campo marca un borde fino.">
        <ThemePair>
          <Banco />
        </ThemePair>
      </Section>

      <Section id="spec-foco-forzado" title="El aro, sin teclado" lede="El mismo foco fijo en botón, fila y campo, para verlo sin pulsar Tab.">
        <ThemePair>
          <Forzado />
        </ThemePair>
      </Section>
    </div>
  );
}

export function FocoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="foco-demo foco-forced">
              <DemoButton>Retomar</DemoButton>
            </div>
          ),
          texto: 'Foco de teclado: aro de 2 px en el color del proyecto, con separación.',
        },
        {
          ejemplo: (
            <div className="foco-demo foco-forced">
              <DemoField label="Rama" placeholder="feature/vidrio" />
            </div>
          ),
          texto: 'Campo de texto: al enfocar, borde fino en el color del proyecto, sin halo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo foco-mal">
              <DemoButton>Retomar</DemoButton>
            </div>
          ),
          texto: 'Borde de color en cada clic, también con ratón: el aro es solo del teclado.',
        },
        {
          ejemplo: (
            <div className="foco-demo foco-mal">
              <DemoField label="Rama" placeholder="feature/vidrio" />
            </div>
          ),
          texto: 'Aro alrededor del campo: el campo ya marca su borde fino.',
        },
      ]}
    />
  );
}

export function FocoTokens() {
  return (
    <TablaTokens
      label="Tokens de foco"
      filas={[
        ['focus', '= tint', '= tint', 'Color del foco: sigue el color del proyecto.'],
        ['focus-ring', '= focus', '= focus', 'Aro de teclado en botones y filas.'],
        ['focus-ring-width · focus-ring-offset', '2px · 2px', '2px · 2px', 'Grosor y separación del aro.'],
        ['field-focus-border', '= focus', '= focus', 'Borde fino del campo enfocado.'],
      ]}
    />
  );
}

/* ---------- Selección ---------- */

function ListaSimple() {
  const [uno, setUno] = useState<string>('color');
  return (
    <div className="foco-list" role="group" aria-label="Selección simple">
      {ITEMS.map((it) => (
        <DemoRow key={it.id} icon={it.icon} meta={it.meta} isSelected={uno === it.id} onChange={() => setUno(it.id)}>
          {it.label}
        </DemoRow>
      ))}
    </div>
  );
}

function ListaMultiple() {
  const [varios, setVarios] = useState<string[]>(['color', 'docker']);
  return (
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
  );
}

export function Seleccion() {
  return (
    <div className="spec spec-root">
      <Section id="spec-sel-simple" title="Selección simple" lede="Una fila marcada a la vez, con relleno suave y sin borde.">
        <ThemePair>
          <ListaSimple />
        </ThemePair>
      </Section>

      <Section id="spec-sel-multiple" title="Selección múltiple" lede="Varias filas marcadas, todas con el mismo relleno.">
        <ThemePair>
          <ListaMultiple />
        </ThemePair>
      </Section>
    </div>
  );
}

export function SeleccionUso() {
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
              <DemoRow icon="folder" isSelected meta="3 archivos">Rediseño del color</DemoRow>
              <DemoRow icon="branch" meta="1 rama">Radar Git</DemoRow>
              <DemoRow icon="terminal" isSelected meta="2 activos">Servicios Docker</DemoRow>
            </div>
          ),
          texto: 'En selección múltiple, cada fila marcada lleva el mismo relleno.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo foco-mal-borde">
              <DemoRow icon="folder" isSelected meta="3 archivos">Rediseño del color</DemoRow>
            </div>
          ),
          texto: 'Relleno y además un borde de color: el borde sobra.',
        },
        {
          ejemplo: (
            <div className="foco-demo foco-mal-solido">
              <DemoRow icon="folder" isSelected meta="3 archivos">Rediseño del color</DemoRow>
            </div>
          ),
          texto: 'Relleno pleno del color del proyecto: compite con la acción.',
        },
      ]}
    />
  );
}

export function SeleccionTokens() {
  return (
    <TablaTokens
      label="Tokens de selección"
      filas={[
        ['selection', '= tint-soft', '= tint-soft', 'Relleno de lo seleccionado, sin borde.'],
        ['tint-soft', '= sys-<tono>-soft', '= sys-<tono>-soft', 'Versión suave del color del proyecto.'],
      ]}
    />
  );
}

/* ---------- Panel activo ---------- */

type PanelId = 'terminal' | 'diff';

const PANELES: [PanelId, string, string][] = [
  ['terminal', 'Terminal', 'zsh · 120×32'],
  ['diff', 'Diff', '2 cambios'],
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

function PanelFijo({ activo, mal }: { activo: boolean; mal?: boolean }) {
  return (
    <DemoPanel
      className={mal ? 'foco-panel foco-panel-mal' : 'foco-panel'}
      title="Terminal"
      data-active={activo ? '' : undefined}
    >
      <p className="foco-panel-body">zsh · 120×32</p>
    </DemoPanel>
  );
}

export function Panel() {
  return (
    <div className="spec spec-root">
      <Section id="spec-panel-activo" title="Pulsa un panel" lede="El panel pulsado pasa a activo y el otro se atenúa, sin color.">
        <ThemePair>
          <Paneles />
        </ThemePair>
      </Section>
    </div>
  );
}

export function PanelUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="foco-demo">
              <PanelFijo activo />
            </div>
          ),
          texto: 'Panel activo: título en tinta plena y borde un punto más fuerte.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <PanelFijo activo={false} />
            </div>
          ),
          texto: 'El panel inactivo se atenúa: título y texto en tinta suave.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo">
              <PanelFijo activo mal />
            </div>
          ),
          texto: 'Borde del panel activo en el color del proyecto: el activo se distingue sin color.',
        },
        {
          ejemplo: (
            <div className="foco-demo foco-grid">
              <PanelFijo activo />
              <PanelFijo activo />
            </div>
          ),
          texto: 'Dos paneles activos a la vez: solo uno recibe la atención.',
        },
      ]}
    />
  );
}

export function PanelTokens() {
  return (
    <TablaTokens
      label="Tokens de panel activo"
      filas={[
        ['active-border', '= border-strong', '= border-strong', 'Borde del panel activo, sin color.'],
        ['ink', 'tinta plena', 'tinta plena', 'Título del panel activo.'],
        ['ink-3', 'tinta suave', 'tinta suave', 'Título y texto del panel inactivo.'],
      ]}
    />
  );
}
