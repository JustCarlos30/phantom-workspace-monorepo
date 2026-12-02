import type { CSSProperties, ReactNode } from 'react';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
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

const MENU: DemoMenuItem[] = BRANCHES.map((b, i) => ({ ...b, selected: i === 0 }));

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
      <h3 className="elev-plane-name">{name}</h3>
      <p className="elev-plane-lives">{lives}</p>
    </div>
  );
}

function FourPlanes() {
  return (
    <Canvas>
      <div className="elev-planes">
        <Plane name="Hundido" lives="Terminal y código">
          <DemoPanel plane="well" className="elev-tile" aria-label="Plano hundido">
            <span className="elev-code">$ npm test</span>
          </DemoPanel>
        </Plane>
        <Plane name="Plano" lives="Paneles y filas">
          <DemoPanel plane="flat" className="elev-tile" aria-label="Plano plano">
            <DemoRow icon="bot">Radar Git</DemoRow>
          </DemoPanel>
        </Plane>
        <Plane name="Elevado" lives="Tarjetas">
          <DemoPanel plane="raised" className="elev-tile" aria-label="Plano elevado">
            <DemoChip dot="working">Trabajando</DemoChip>
          </DemoPanel>
        </Plane>
        <Plane name="Flotante" lives="Menús y avisos">
          <DemoPanel plane="float" className="elev-tile" aria-label="Plano flotante">
            <DemoRow icon="file">Renombrar</DemoRow>
          </DemoPanel>
        </Plane>
      </div>
    </Canvas>
  );
}

const LAYERS = [
  ['well', 'Hundido'],
  ['flat', 'Plano'],
  ['raised', 'Elevado'],
  ['float', 'Flotante'],
] as const;

function Stacked() {
  return (
    <Canvas>
      <div className="elev-stack" role="list" aria-label="Los cuatro planos apilados">
        {LAYERS.map(([plane, name], i) => (
          <DemoPanel
            key={plane}
            plane={plane}
            role="listitem"
            className="elev-layer"
            style={{ '--i': i } as CSSProperties}
          >
            <DemoChip>{name}</DemoChip>
          </DemoPanel>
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
              <DemoPanel plane="raised" title="Resumen">
                <DemoChip dot="working">Trabajando</DemoChip>
              </DemoPanel>
            </Stage>
          ),
          texto: 'Sombra corta en lo elevado: la tarjeta se despega un palmo.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoToast tone="info" title="Sesión guardada">Se retoma donde la dejaste.</DemoToast>
            </Stage>
          ),
          texto: 'Vidrio y sombra larga solo en lo flotante: un aviso sobre el lienzo.',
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
          texto: 'Sombra flotante en un panel plano: parece flotar sin motivo.',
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

function OriginYes() {
  return (
    <div className="elev-origin-col">
      <Verdict ok />
      <div className="elev-origin-stage">
        <DemoButton className="elev-wide" icon="branch">main<Icon name="chevron-down" /></DemoButton>
        <DemoMenu className="elev-near" items={MENU} aria-label="Menú pegado al control" />
      </div>
    </div>
  );
}

function OriginNo() {
  return (
    <div className="elev-origin-col">
      <Verdict ok={false} />
      <div className="elev-origin-stage">
        <DemoButton className="elev-wide" icon="branch">main<Icon name="chevron-down" /></DemoButton>
        <DemoMenu className="elev-alien" items={MENU} aria-label="Menú desfasado" />
      </div>
    </div>
  );
}

export function ElevacionFlotantes() {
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

      <Section id="elev-prueba" title="Pruébalo" lede="El menú real: ábrelo con clic, Enter o la flecha abajo.">
        <ThemePair>
          <Canvas className="elev-try">
            <DemoSelect label="Rama" options={BRANCHES} defaultSelectedKey="main" />
          </Canvas>
        </ThemePair>
      </Section>
    </div>
  );
}

export function FlotantesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Stage><OriginYes /></Stage>,
          texto: 'El menú se abre justo debajo del control y con su mismo ancho.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoSelect label="Rama" options={BRANCHES} defaultSelectedKey="main" />
            </Stage>
          ),
          texto: 'El selector real hereda distancia, radio y sombra: se lee como parte del control.',
        },
      ]}
      no={[
        {
          ejemplo: <Stage><OriginNo /></Stage>,
          texto: 'Menú desfasado, estrecho y con otra sombra: parece una ventana ajena.',
        },
        {
          ejemplo: (
            <Stage>
              <DemoButton className="elev-wide" icon="branch">main<Icon name="chevron-down" /></DemoButton>
              <DemoMenu className="elev-far" items={MENU} aria-label="Menú lejano" />
            </Stage>
          ),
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
