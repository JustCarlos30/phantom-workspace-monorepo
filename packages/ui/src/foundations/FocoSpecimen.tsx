import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Checkbox } from '../components/Checkbox/Checkbox';
import { Backdrop } from '../components/docs/Specimen';
import type { IconName } from '../components/Icon/icons';
import { IconButton } from '../components/IconButton/IconButton';
import { Menu } from '../components/Menu/Menu';
import { PopoverSurface } from '../components/Popover/Popover.specimen';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { SearchField } from '../components/SearchField/SearchField';
import { SegmentedControl } from '../components/SegmentedControl/SegmentedControl';
import { Select, type SelectOption } from '../components/Select/Select';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { Tab, TabList, Tabs } from '../components/Tabs/Tabs';
import { TextField } from '../components/TextField/TextField';
import { ToggleButton } from '../components/ToggleButton/ToggleButton';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';
import './foco.specimen.css';

/* ---------- Datos ---------- */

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

type Ambient = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'none';

const AMBIENTES: SelectOption[] = [
  { id: 'blue', label: 'Azul' },
  { id: 'purple', label: 'Púrpura' },
  { id: 'pink', label: 'Rosa' },
  { id: 'red', label: 'Rojo' },
  { id: 'orange', label: 'Naranja' },
  { id: 'yellow', label: 'Amarillo' },
  { id: 'green', label: 'Verde' },
  { id: 'cyan', label: 'Cian' },
  { id: 'none', label: 'Ninguno' },
];

const RAMAS: SelectOption[] = [
  { id: 'main', label: 'main', icon: 'branch' },
  { id: 'canvas', label: 'feature/canvas', icon: 'branch' },
  { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
];

const VISTAS = [
  { id: 'unificado', label: 'Unificado' },
  { id: 'dividido', label: 'Dividido' },
] as const;

function Grupo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="foco-grupo">
      <span className="foco-rotulo">{rotulo}</span>
      {children}
    </div>
  );
}

/* ---------- Foco ---------- */

function Banco() {
  return (
    <div className="foco-bench">
      <Grupo rotulo="Botones">
        <div className="foco-wrap">
          <Button variant="primary">Nueva sesión</Button>
          <Button>Retomar</Button>
          <Button variant="ghost">Cancelar</Button>
          <IconButton icon="settings" aria-label="Ajustes" />
          <IconButton icon="more" aria-label="Más acciones" />
        </div>
      </Grupo>
      <Grupo rotulo="Interruptor y casilla">
        <div className="foco-wrap" data-holgado="">
          <Switch defaultSelected>Worktree aislado</Switch>
          <Checkbox defaultSelected>Recordar la rama</Checkbox>
        </div>
      </Grupo>
      <Grupo rotulo="Filas: el aro va hacia dentro para no pisar a la vecina">
        <div className="foco-pila">
          {ITEMS.map((it, i) => (
            <Row key={it.id} icon={it.icon} meta={it.meta} defaultSelected={i === 0}>{it.label}</Row>
          ))}
        </div>
      </Grupo>
      <Grupo rotulo="Pestañas: Tab entra, las flechas cambian">
        <Tabs defaultSelectedKey="cambios">
          <TabList aria-label="Ejemplo: secciones de una sesión">
            <Tab id="terminal" icon="terminal">Terminal</Tab>
            <Tab id="cambios" count={14}>Cambios</Tab>
            <Tab id="agentes">Agentes</Tab>
          </TabList>
        </Tabs>
      </Grupo>
    </div>
  );
}

function Campos() {
  return (
    <div className="foco-campos">
      <TextField label="Nombre" placeholder="Rediseño del color" />
      <SearchField label="Buscar" placeholder="Buscar sesiones" />
      <Select label="Rama base" options={RAMAS} defaultSelectedKey="main" />
    </div>
  );
}

export function Foco() {
  const [ambient, setAmbient] = useState<Ambient>('blue');
  return (
    <div className="spec spec-root" data-theme="dark" data-ambient={ambient}>
      <div className="foco-controles">
        <Select
          label="Ambiente"
          options={AMBIENTES}
          selectedKey={ambient}
          onSelectionChange={(key) => key != null && setAmbient(key as Ambient)}
        />
      </div>

      <Section id="spec-foco-banco" title="Prueba con clic y luego con Tab" lede="Haz clic en una pieza: no aparece aro. Entra con Tab: aro de 2 px en el color del proyecto, separado 2 px de la pieza.">
        <ThemePair>
          <Banco />
        </ThemePair>
      </Section>

      <Section id="spec-foco-campo" title="El campo marca su borde" lede="Haz clic o entra con Tab en un campo: el borde fino toma el color del proyecto, sin aro ni halo.">
        <ThemePair>
          <Campos />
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
          ejemplo: <Button>Retomar</Button>,
          texto: 'Foco de teclado: aro de 2 px en el color del proyecto, con separación. Entra con Tab para verlo; con clic no aparece.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <TextField label="Rama" mono placeholder="feature/vidrio" />
            </div>
          ),
          texto: 'Campo de texto: al enfocar, borde fino en el color del proyecto, sin halo. Haz clic dentro para verlo.',
        },
      ]}
      no={[
        {
          ejemplo: <Button className="foco-mal-aro">Retomar</Button>,
          texto: 'Borde de color en cada clic, también con ratón: el aro es solo del teclado.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <TextField label="Rama" mono placeholder="feature/vidrio" className="foco-mal-halo" />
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

function Lista({ label, modo, seleccion, clase }: { label: string; modo: 'single' | 'multiple'; seleccion: string[]; clase?: string }) {
  return (
    <div className="foco-lista">
      <RowList aria-label={label} inset="menu" selectionMode={modo} defaultSelectedKeys={seleccion}>
        {ITEMS.map((it) => (
          <RowItem key={it.id} id={it.id} icon={it.icon} meta={it.meta} className={seleccion.includes(it.id) ? clase : undefined}>
            {it.label}
          </RowItem>
        ))}
      </RowList>
    </div>
  );
}

function OtrosControles() {
  return (
    <div className="foco-bench">
      <Grupo rotulo="Menú con selección: check delante">
        <Backdrop>
          <PopoverSurface>
            <Menu aria-label="Ordenar sesiones" selectionMode="single" defaultSelectedKeys={['recent']}>
              <Menu.Section title="Ordenar por">
                <Menu.Item id="recent">Actividad reciente</Menu.Item>
                <Menu.Item id="name">Nombre</Menu.Item>
                <Menu.Item id="branch">Rama</Menu.Item>
              </Menu.Section>
            </Menu>
          </PopoverSurface>
        </Backdrop>
      </Grupo>
      <Grupo rotulo="Pestañas: indicador en el tinte">
        <Tabs defaultSelectedKey="cambios">
          <TabList aria-label="Ejemplo: secciones de una sesión">
            <Tab id="terminal" icon="terminal">Terminal</Tab>
            <Tab id="cambios" count={14}>Cambios</Tab>
            <Tab id="agentes">Agentes</Tab>
          </TabList>
        </Tabs>
      </Grupo>
      <Grupo rotulo="Control segmentado y botón conmutador">
        <div className="foco-wrap">
          <SegmentedControl aria-label="Vista del diff" options={VISTAS} defaultValue="dividido" />
          <ToggleButton icon="eye" defaultSelected>Solo cambios</ToggleButton>
          <ToggleButton icon="sidebar">Barra lateral</ToggleButton>
        </div>
      </Grupo>
    </div>
  );
}

export function Seleccion() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-sel-simple" title="Selección simple" lede="Una fila marcada a la vez, con relleno suave y sin borde. Pulsa otra fila o muévete con las flechas.">
        <ThemePair>
          <Lista label="Selección simple" modo="single" seleccion={['color']} />
        </ThemePair>
      </Section>

      <Section id="spec-sel-multiple" title="Selección múltiple" lede="Varias filas marcadas, todas con el mismo relleno.">
        <ThemePair>
          <Lista label="Selección múltiple" modo="multiple" seleccion={['color', 'docker']} />
        </ThemePair>
      </Section>

      <Section id="spec-sel-controles" title="En otros controles" lede="Fuera de las listas, lo elegido sigue el color del proyecto con lo propio de cada control: check en el menú, indicador en las pestañas, pulgar en el segmentado y tinte en el botón conmutador.">
        <ThemePair>
          <OtrosControles />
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
              <Row icon="folder" meta="3 archivos" defaultSelected>Rediseño del color</Row>
            </div>
          ),
          texto: 'Seleccionado es un relleno suave del color del proyecto, sin borde.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <Lista label="Ejemplo: selección múltiple" modo="multiple" seleccion={['color', 'docker']} />
            </div>
          ),
          texto: 'En selección múltiple, cada fila marcada lleva el mismo relleno.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo">
              <Row icon="folder" meta="3 archivos" defaultSelected className="foco-mal-borde">Rediseño del color</Row>
            </div>
          ),
          texto: 'Relleno y además un borde de color: el borde sobra.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <Row icon="folder" meta="3 archivos" defaultSelected className="foco-mal-solido">Rediseño del color</Row>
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

/** Surface real; el borde de activo y la tinta atenuada se le añaden por `className`. */
function PanelDemo({ id, activo, mal, onActivar }: { id: PanelId; activo: boolean; mal?: boolean; onActivar?: () => void }) {
  const terminal = id === 'terminal';
  return (
    <Surface
      as="section"
      inset="group"
      radius="group"
      className={mal ? 'foco-panel foco-panel-mal' : 'foco-panel'}
      aria-label={terminal ? 'Terminal' : 'Diff'}
      aria-current={activo ? 'true' : undefined}
      data-active={activo ? '' : undefined}
      onPointerDown={onActivar}
      onFocus={onActivar}
    >
      <Surface.Header
        headingLevel={4}
        title={terminal ? 'Terminal' : 'Diff'}
        actions={<IconButton icon="more" size="sm" aria-label={terminal ? 'Acciones de la terminal' : 'Acciones del diff'} />}
      />
      <p className="foco-panel-texto">{terminal ? 'zsh · 120×32' : '2 cambios'}</p>
      {terminal ? <Status status="working" live /> : <Status status="done" />}
    </Surface>
  );
}

function Paneles() {
  const [activo, setActivo] = useState<PanelId>('terminal');
  return (
    <div className="foco-grid">
      {(['terminal', 'diff'] as const).map((id) => (
        <PanelDemo key={id} id={id} activo={activo === id} onActivar={() => setActivo(id)} />
      ))}
    </div>
  );
}

export function Panel() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-panel-activo" title="Pulsa un panel" lede="El panel pulsado, o al que llegas con Tab, pasa a activo y el otro se atenúa, sin color.">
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
              <PanelDemo id="terminal" activo />
            </div>
          ),
          texto: 'Panel activo: título en tinta plena y borde un punto más fuerte.',
        },
        {
          ejemplo: (
            <div className="foco-demo">
              <PanelDemo id="terminal" activo={false} />
            </div>
          ),
          texto: 'El panel inactivo se atenúa: título y texto en tinta suave.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="foco-demo">
              <PanelDemo id="terminal" activo mal />
            </div>
          ),
          texto: 'Borde del panel activo en el color del proyecto: el activo se distingue sin color.',
        },
        {
          ejemplo: (
            <div className="foco-grid">
              <PanelDemo id="terminal" activo />
              <PanelDemo id="diff" activo />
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
