import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Dialog } from '../components/Dialog/Dialog';
import { DialogSurface } from '../components/Dialog/Dialog.specimen';
import { Icon } from '../components/Icon/Icon';
import { IconButton } from '../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../components/Menu/Menu';
import { Popover } from '../components/Popover/Popover';
import { PopoverSurface } from '../components/Popover/Popover.specimen';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { Select, type SelectOption } from '../components/Select/Select';
import { SelectList } from '../components/Select/Select.specimen';
import { Status } from '../components/Status/Status';
import { Surface, type SurfacePlane } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { Toast } from '../components/Toast/Toast';
import { Tooltip } from '../components/Tooltip/Tooltip';
import { TooltipBubble } from '../components/Tooltip/Tooltip.specimen';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './elevacion.specimen.css';

const BRANCHES: SelectOption[] = [
  { id: 'main', label: 'main', icon: 'branch' },
  { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
  { id: 'foco', label: 'fix/foco', icon: 'branch' },
];

const ACCIONES: MenuEntry[] = [
  { id: 'resume', label: 'Retomar', icon: 'play', shortcut: '⌘↵' },
  { id: 'terminal', label: 'Abrir terminal', icon: 'terminal', shortcut: '⌘T' },
  { id: 'copy', label: 'Copiar ruta', icon: 'copy' },
  { id: 'sep', separator: true },
  { id: 'delete', label: 'Eliminar worktree', icon: 'trash', tone: 'danger' },
];

const noop = () => {};

function Canvas({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className ? `elev-canvas ${className}` : 'elev-canvas'}>{children}</div>;
}

function Stage({ children }: { children: ReactNode }) {
  return <div className="elev-uso-stage">{children}</div>;
}

/* ---------- Planos ---------- */

function Plane({ name, lives, children }: { name: string; lives: string; children: ReactNode }) {
  return (
    <div className="elev-plane">
      {children}
      <h4 className="elev-plane-name">{name}</h4>
      <p className="elev-plane-lives">{lives}</p>
    </div>
  );
}

function FourPlanes() {
  return (
    <Canvas>
      <div className="elev-planes">
        <Plane name="Hundido" lives="Terminal y código">
          <Surface plane="well" radius="group" inset="group" className="elev-tile" aria-label="Plano hundido" role="group">
            <pre className="elev-code">$ npm test</pre>
          </Surface>
        </Plane>
        <Plane name="Plano" lives="Paneles y filas">
          <Surface plane="flat" radius="group" inset="group" className="elev-tile" aria-label="Plano plano" role="group">
            <Row icon="bot">Radar Git</Row>
          </Surface>
        </Plane>
        <Plane name="Elevado" lives="Tarjetas">
          <Surface plane="raised" radius="group" inset="group" className="elev-tile" aria-label="Plano elevado" role="group">
            <Status status="working" live />
          </Surface>
        </Plane>
        <Plane name="Flotante" lives="Menús y avisos">
          <Surface plane="float" radius="group" inset="group" className="elev-tile" aria-label="Plano flotante" role="group">
            <Row icon="file">Renombrar</Row>
          </Surface>
        </Plane>
      </div>
    </Canvas>
  );
}

const LAYERS: [SurfacePlane, string][] = [
  ['well', 'Hundido'],
  ['flat', 'Plano'],
  ['raised', 'Elevado'],
  ['float', 'Flotante'],
];

function Stacked() {
  return (
    <Canvas>
      <div className="elev-stack" role="list" aria-label="Los cuatro planos apilados">
        {LAYERS.map(([plane, name], i) => (
          <Surface
            key={plane}
            plane={plane}
            radius="group"
            inset="group"
            role="listitem"
            className="elev-layer"
            style={{ '--i': i } as CSSProperties}
          >
            <Chip variant={plane === 'float' ? 'glass' : 'fill'}>{name}</Chip>
          </Surface>
        ))}
      </div>
    </Canvas>
  );
}

export function ElevacionPlanos() {
  return (
    <div className="spec spec-root elev" data-theme="dark" data-ambient="blue">
      <Section id="elev-planos" title="Cuatro planos" lede="Hundido, plano, elevado y flotante, lado a lado sobre el lienzo.">
        <ThemePair>
          <FourPlanes />
        </ThemePair>
      </Section>

      <Section id="elev-apilados" title="Apilados" lede="Cada plano se lee contra el que tiene debajo.">
        <ThemePair>
          <Stacked />
        </ThemePair>
      </Section>
    </div>
  );
}

export function PlanosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Stage>
              <Surface plane="raised" radius="group" inset="group">
                <Surface.Header headingLevel={4} title="Resumen" />
                <Status status="working" live />
              </Surface>
            </Stage>
          ),
          texto: 'Sombra corta en lo elevado: la tarjeta se despega un palmo.',
        },
        {
          ejemplo: (
            <Stage>
              <Toast tone="info" title="Sesión guardada">Se retoma donde la dejaste.</Toast>
            </Stage>
          ),
          texto: 'Vidrio y sombra larga solo en lo flotante: un aviso sobre el lienzo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Stage>
              <Surface plane="flat" radius="group" inset="group" className="elev-bad-shadow">
                <Surface.Header headingLevel={4} title="Sesiones" />
                <Row icon="bot">Radar Git</Row>
              </Surface>
            </Stage>
          ),
          texto: 'Sombra flotante en un panel plano: parece flotar sin motivo.',
        },
        {
          ejemplo: (
            <Stage>
              <Surface plane="flat" radius="group" inset="group" className="elev-bad-glass">
                <Surface.Header headingLevel={4} title="Sesiones" />
                <Row icon="bot">Radar Git</Row>
              </Surface>
            </Stage>
          ),
          texto: 'Vidrio en un panel plano: el vidrio es solo de lo flotante.',
        },
      ]}
    />
  );
}

export function PlanosTokens() {
  return (
    <TablaTokens
      label="Tokens de los planos"
      filas={[
        ['well', '.975 .003 265', '.145 .004 265', 'Plano hundido: terminal, diff y código.'],
        ['surface · border', '1 0 · negro / .10', '.185 .005 265 · blanco / .10', 'Plano: paneles y filas.'],
        ['bg-elevated', '1 0', '.23 .006 265', 'Elevado, y respaldo opaco del vidrio.'],
        ['shadow-raised', '0 1px 2px negro / .10 + aro negro / .04', '0 1px 2px negro / .50 + aro blanco / .04', 'Sombra corta de contacto del plano elevado.'],
        ['glass-bg', 'blanco / .46', '.24 .006 265 / .34', 'Vidrio del plano flotante.'],
        ['glass-blur · glass-saturate', '32px · 1.7', '32px · 1.7', 'Desenfoque y saturación tras el vidrio.'],
        ['shadow-float', '0 18px 44px negro / .16 + 0 2px 6px / .10', '0 18px 44px negro / .50 + 0 2px 6px / .40', 'Sombra larga y suave más contacto del flotante.'],
        ['canvas-ambient', 'dos radiales del ambiente', 'dos radiales del ambiente', 'Lienzo con ambiente bajo los planos.'],
      ]}
    />
  );
}

/* ---------- Flotantes ---------- */

function Verdict({ ok }: { ok: boolean }) {
  return (
    <span className="elev-verdict" data-ok={String(ok)}>
      <Icon name={ok ? 'check' : 'x'} />
      {ok ? 'Sí' : 'No'}
    </span>
  );
}

/** El selector real, cerrado, y debajo su lista real, fija: `className` coloca la lista. */
function Origin({ label, className }: { label: string; className: string }) {
  return (
    <div className="elev-origin-stage">
      <Select aria-label={`Rama: ${label}`} options={BRANCHES} defaultSelectedKey="main" />
      <PopoverSurface className={className}>
        <SelectList aria-label={`Ramas: ${label}`} options={BRANCHES} selectedKey="main" />
      </PopoverSurface>
    </div>
  );
}

function OriginYes() {
  return (
    <div className="elev-origin-col">
      <Verdict ok />
      <Origin label="lista pegada al control" className="elev-near" />
    </div>
  );
}

function OriginNo() {
  return (
    <div className="elev-origin-col">
      <Verdict ok={false} />
      <Origin label="lista desfasada" className="elev-alien" />
    </div>
  );
}

/**
 * Panel real de sesiones. Con `floats`, de sus controles nacen fijos el menú, la etiqueta y el aviso;
 * sin ellos es el fondo inerte del diálogo.
 */
function Panel({ floats = false }: { floats?: boolean }) {
  return (
    <Surface as="section" radius="group" inset="group" className="elev-panel" aria-label="Panel de sesiones" inert={!floats}>
      <Surface.Header
        meta={<Chip icon="branch">feature/vidrio</Chip>}
        actions={(
          <div className="elev-anchor">
            <IconButton variant="glass" shape="pill" size="sm" icon="search" aria-label="Buscar en el proyecto" />
            {floats && <TooltipBubble className="elev-drop elev-drop-end" content="Buscar en el proyecto" shortcut="⌘K" />}
          </div>
        )}
      >
        <div className="elev-anchor">
          <Button variant="glass" shape="pill" size="sm" iconEnd="chevron-down">api-gateway</Button>
          {floats && (
            <PopoverSurface className="elev-drop">
              <Menu aria-label="Acciones de la sesión" items={ACCIONES} />
            </PopoverSurface>
          )}
        </div>
      </Surface.Header>
      <RowList aria-label="Sesiones" defaultSelectedKeys={['color']}>
        <RowItem id="color" status="working" live meta="12 min">Rediseño del color</RowItem>
        <RowItem id="radar" status="attention" meta="2 min">Radar Git</RowItem>
        <RowItem id="voz" status="done" meta="1 h">Dictado por voz</RowItem>
        <RowItem id="foco" status="paused" meta="lun">Foco de teclado</RowItem>
        <RowItem id="sql" status="error" meta="mar">Migrar sesiones a SQLite</RowItem>
      </RowList>
      <Surface plane="well" radius="control" inset="group">
        <pre className="elev-code">{'$ npm test\n 42 pruebas, 0 fallos\n$ git push origin feature/vidrio'}</pre>
      </Surface>
      {floats && (
        <Toast className="elev-toast" tone="success" title="Rama publicada" onDismiss={noop}>feature/vidrio ya está en origin.</Toast>
      )}
    </Surface>
  );
}

/** Menú, etiqueta y aviso, fijos sobre el panel: cada uno junto al control del que nace. */
function Floats() {
  return (
    <Canvas>
      <Panel floats />
    </Canvas>
  );
}

/** El diálogo flota sobre un velo que atenúa todo lo de detrás. */
function Modal() {
  return (
    <Canvas className="elev-scene">
      <Panel />
      <div className="elev-veil">
        <DialogSurface size="sm" role="alertdialog" aria-label="Eliminar el worktree api-gateway">
          <Dialog.Header
            title="¿Eliminar el worktree api-gateway?"
            description="Se borran la carpeta y los cambios sin confirmar. La rama se conserva."
          />
          <Dialog.Footer>
            <Button variant="ghost">Cancelar</Button>
            <Button variant="danger">Eliminar worktree</Button>
          </Dialog.Footer>
        </DialogSurface>
      </div>
    </Canvas>
  );
}

/**
 * Lo flotante real se pinta fuera de la página, con el tema del documento.
 * El lienzo de la prueba toma ese mismo tema para que origen y flotante coincidan.
 */
function usePageTheme(): 'dark' | 'light' {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

export function ElevacionFlotantes() {
  const pageTheme = usePageTheme();
  return (
    <div className="spec spec-root elev" data-theme="dark" data-ambient="blue">
      <Section id="elev-origen" title="Nace de su origen" lede="Lo flotante se abre pegado al control que lo llama, con su mismo ancho.">
        <ThemePair>
          <Canvas className="elev-origin">
            <OriginYes />
            <OriginNo />
          </Canvas>
        </ThemePair>
      </Section>

      <Section id="elev-familia" title="Lo que flota" lede="Menú, etiqueta y aviso comparten vidrio y sombra larga, y cada uno queda junto a su origen. El diálogo es el único que atenúa lo de detrás con un velo.">
        <ThemePair>
          <div className="elev-scenes">
            <Floats />
            <Modal />
          </div>
        </ThemePair>
      </Section>

      <Section id="elev-prueba" title="Pruébalo" lede="Los reales: ábrelos con clic, Enter o la flecha abajo. Cada uno crece desde su control y sale más rápido de lo que entra; la etiqueta aparece al pasar el cursor o al enfocar la lupa.">
        <div className="elev-try-theme" data-theme={pageTheme}>
        <Canvas className="elev-try">
          <div className="elev-try-field">
            <Select aria-label="Rama" options={BRANCHES} defaultSelectedKey="main" />
          </div>
          <Menu
            aria-label="Acciones de la sesión"
            items={ACCIONES}
            trigger={<Button variant="glass" shape="pill" iconEnd="chevron-down">Sesión</Button>}
          />
          <Popover trigger={<Button variant="glass" shape="pill" icon="info">Detalle</Button>} aria-label="Detalle de la sesión">
            <Status status="working" live />
            <Switch defaultSelected>Avisarme al terminar</Switch>
          </Popover>
          <Tooltip content="Buscar en el proyecto" shortcut="⌘K">
            <IconButton variant="glass" shape="pill" icon="search" aria-label="Buscar en el proyecto" />
          </Tooltip>
        </Canvas>
        </div>
      </Section>
    </div>
  );
}

export function FlotantesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Stage><Origin label="lista pegada, en uso" className="elev-near" /></Stage>,
          texto: 'El menú se abre justo debajo del control y con su mismo ancho.',
        },
        {
          ejemplo: (
            <Stage>
              <Select label="Rama" options={BRANCHES} defaultSelectedKey="main" />
            </Stage>
          ),
          texto: 'El selector real hereda distancia, radio y sombra: se lee como parte del control.',
        },
      ]}
      no={[
        {
          ejemplo: <Stage><Origin label="lista desfasada, en uso" className="elev-alien" /></Stage>,
          texto: 'Menú desfasado, estrecho y con otra sombra: parece una ventana ajena.',
        },
        {
          ejemplo: <Stage><Origin label="lista lejana" className="elev-far" /></Stage>,
          texto: 'Menú lejos de su origen: se pierde la relación con el control.',
        },
      ]}
    />
  );
}

export function FlotantesTokens() {
  return (
    <TablaTokens
      label="Tokens de lo flotante"
      filas={[
        ['float-offset', '6px', '6px', 'Distancia entre lo flotante y su origen.'],
        ['radius-group', 'radio de grupo', 'radio de grupo', 'Radio del menú que nace del control.'],
        ['glass-bg', 'blanco / .46', '.24 .006 265 / .34', 'Vidrio del menú.'],
        ['shadow-float', '0 18px 44px negro / .16 + 0 2px 6px / .10', '0 18px 44px negro / .50 + 0 2px 6px / .40', 'Sombra larga y suave del flotante.'],
        ['shadow-raised', '0 1px 2px negro / .10 + aro negro / .04', '0 1px 2px negro / .50 + aro blanco / .04', 'Sombra corta: no corresponde a un menú.'],
      ]}
    />
  );
}
