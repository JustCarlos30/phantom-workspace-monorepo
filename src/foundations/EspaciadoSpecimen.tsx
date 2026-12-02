import { useState, type CSSProperties, type ReactNode } from 'react';
import { DemoButton, DemoField, DemoPanel, DemoRow, DemoStatus, Icon } from './FoundationKit';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { Segmented } from './ColorSpecimen';
import './specimen.css';
import './espaciado.specimen.css';

/* ---------- Datos ---------- */

const SCALE: [number, string][] = [
  [2, 'Hilo entre filas'],
  [4, 'Relleno de menú'],
  [6, 'Icono y texto'],
  [8, 'Entre hermanos'],
  [12, 'Lados de control'],
  [16, 'Entre grupos'],
  [20, 'Relleno de ventana'],
  [24, 'Entre secciones'],
  [32, 'Respiro de página'],
  [48, 'Margen mayor'],
];

type Density = 'compact' | 'comfortable';

const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: 'compact', label: 'Compacta' },
  { value: 'comfortable', label: 'Holgada' },
];

/* ---------- Piezas locales ---------- */

function Gap({ axis, step }: { axis: 'x' | 'y'; step: number }) {
  return <span className="esp-gap" data-axis={axis} style={{ '--esp-size': `var(--ph-space-${step})` } as CSSProperties} aria-hidden="true" />;
}

function Pieza({ titulo, px, children }: { titulo: string; px: number; children: ReactNode }) {
  return (
    <li className="esp-item">
      <div className="esp-demo">{children}</div>
      <span className="esp-measure">
        {titulo}
        <span className="esp-px">{px} px</span>
      </span>
    </li>
  );
}

/* ---------- Escala ---------- */

export function EspaciadoEscala() {
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <Section id="esp-escala" title="Diez pasos" lede="Cada barra mide lo que dice su número.">
        <ThemePair>
          <ul className="esp-scale" aria-label="Escala de espaciado">
            {SCALE.map(([n, use]) => (
              <li key={n} className="esp-scale-row">
                <span className="esp-px">{n} px</span>
                <span className="esp-scale-track" aria-hidden="true">
                  <span className="esp-scale-bar" style={{ width: `var(--ph-space-${n})` }} />
                </span>
                <span className="esp-scale-use">{use}</span>
              </li>
            ))}
          </ul>
        </ThemePair>
      </Section>
    </div>
  );
}

export function EscalaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-actions">
              <DemoButton size="sm">Retomar</DemoButton>
              <DemoButton size="sm">Pausar</DemoButton>
            </div>
          ),
          texto: 'El contenedor separa con gap: los botones no llevan margen propio.',
        },
        {
          ejemplo: (
            <DemoPanel plane="flat" title="Nueva sesión">
              <DemoField label="Nombre" placeholder="Rediseño del color" />
            </DemoPanel>
          ),
          texto: 'Solo valores de la escala: el ritmo se reconoce de una pantalla a otra.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="esp-actions" style={{ gap: 0 }}>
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

export function EscalaTokens() {
  return (
    <TablaTokens
      label="Tokens de la escala"
      filas={[
        ['space-2 · space-4 · space-6 · space-8', '2 · 4 · 6 · 8 px', '2 · 4 · 6 · 8 px', 'Escala corta: hilos, menú, icono y texto, hermanos.'],
        ['space-12 · space-16 · space-20 · space-24', '12 · 16 · 20 · 24 px', '12 · 16 · 20 · 24 px', 'Escala media: controles, grupos, ventana y secciones.'],
        ['space-32 · space-48', '32 · 48 px', '32 · 48 px', 'Escala larga: respiro de página y composición.'],
      ]}
    />
  );
}

/* ---------- Separación ---------- */

export function EspaciadoSeparacion() {
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <Section id="esp-separacion" title="Según la relación" lede="La separación va en color de selección: cuanto más cerca la relación, menos espacio.">
        <ThemePair>
          <ul className="esp-list" aria-label="Separación por relación">
            <Pieza titulo="Icono y texto" px={6}>
              <div className="esp-flow" data-axis="x">
                <Icon name="folder" />
                <Gap axis="x" step={6} />
                <span>phantom-workspace</span>
              </div>
            </Pieza>
            <Pieza titulo="Hermanos" px={8}>
              <div className="esp-flow" data-axis="x">
                <DemoButton size="sm">Retomar</DemoButton>
                <Gap axis="x" step={8} />
                <DemoButton size="sm">Pausar</DemoButton>
              </div>
            </Pieza>
            <Pieza titulo="Grupos" px={16}>
              <div className="esp-flow">
                <DemoRow icon="folder">phantom-workspace</DemoRow>
                <Gap axis="y" step={16} />
                <DemoRow icon="terminal">Terminal</DemoRow>
              </div>
            </Pieza>
            <Pieza titulo="Secciones" px={24}>
              <div className="esp-flow">
                <DemoPanel plane="well" title="Archivos">
                  <DemoStatus status="done" />
                </DemoPanel>
                <Gap axis="y" step={24} />
                <DemoPanel plane="well" title="Sesiones">
                  <DemoStatus status="working" />
                </DemoPanel>
              </div>
            </Pieza>
          </ul>
        </ThemePair>
      </Section>
    </div>
  );
}

export function SeparacionUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-flow" data-axis="x">
              <Icon name="branch" />
              <Gap axis="x" step={6} />
              <span>Rama main</span>
            </div>
          ),
          texto: 'Icono y texto casi pegados: se leen como una sola pieza.',
        },
        {
          ejemplo: (
            <div className="esp-flow">
              <DemoRow icon="folder">phantom-workspace</DemoRow>
              <Gap axis="y" step={16} />
              <DemoRow icon="terminal">Terminal</DemoRow>
            </div>
          ),
          texto: 'Más distancia entre grupos que entre hermanos: la distancia dice qué va junto.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="esp-flow" data-axis="x">
              <Icon name="branch" />
              <Gap axis="x" step={24} />
              <span>Rama main</span>
            </div>
          ),
          texto: 'Icono lejos de su texto: parecen dos piezas sin relación.',
        },
        {
          ejemplo: (
            <div className="esp-actions" style={{ gap: 24 }}>
              <DemoButton size="sm">Retomar</DemoButton>
              <DemoButton size="sm">Pausar</DemoButton>
            </div>
          ),
          texto: 'Hermanos separados como secciones: se pierde que son del mismo nivel.',
        },
      ]}
    />
  );
}

export function SeparacionTokens() {
  return (
    <TablaTokens
      label="Tokens de separación"
      filas={[
        ['gap-inline', '6 px', '6 px', 'Icono y texto.'],
        ['gap-related', '8 px', '8 px', 'Hermanos del mismo nivel.'],
        ['gap-group', '16 px', '16 px', 'Entre grupos con su propio rótulo.'],
        ['gap-section', '24 px', '24 px', 'Entre secciones de la página.'],
        ['inset-control · inset-group', '12 px', '12 px', 'Lados de un control; relleno de grupo.'],
        ['inset-row', '8 px', '12 px en holgada', 'Lados de una fila.'],
        ['inset-panel · inset-window · inset-menu', '16 · 20 · 4 px', '16 · 20 · 4 px', 'Relleno de panel, ventana y menú.'],
      ]}
    />
  );
}

/* ---------- Alturas ---------- */

export function EspaciadoAlturas() {
  const [density, setDensity] = useState<Density>('compact');
  const holgada = density === 'comfortable';
  const dens = holgada ? 'comfortable' : undefined;
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <div className="spec-controls">
        <Segmented label="Densidad" options={DENSITY_OPTIONS} value={density} onChange={setDensity} />
      </div>

      <Section id="esp-control" title="Control" lede="Botones y campos en tres alturas.">
        <ThemePair>
          <div data-density={dens}>
            <ul className="esp-list" aria-label="Alturas de control">
              <Pieza titulo="Pequeño" px={holgada ? 32 : 28}>
                <DemoButton size="sm">Retomar</DemoButton>
              </Pieza>
              <Pieza titulo="Medio" px={holgada ? 36 : 32}>
                <DemoButton>Retomar</DemoButton>
              </Pieza>
              <Pieza titulo="Grande" px={40}>
                <DemoButton size="lg">Retomar</DemoButton>
              </Pieza>
            </ul>
          </div>
        </ThemePair>
      </Section>

      <Section id="esp-fila" title="Fila" lede="Dos alturas para listas.">
        <ThemePair>
          <div data-density={dens}>
            <ul className="esp-list" aria-label="Alturas de fila">
              <Pieza titulo="Fila" px={holgada ? 32 : 28}>
                <DemoRow icon="folder" meta="3">phantom-workspace</DemoRow>
              </Pieza>
              <Pieza titulo="Fila amplia" px={36}>
                <DemoRow icon="folder" meta="1" style={{ height: 'var(--ph-size-row-comfortable)' }}>sistema-de-diseno</DemoRow>
              </Pieza>
            </ul>
          </div>
        </ThemePair>
      </Section>
    </div>
  );
}

export function AlturasUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-actions">
              <DemoButton>Crear</DemoButton>
              <DemoButton>Cancelar</DemoButton>
            </div>
          ),
          texto: 'Piezas vecinas con la misma altura: la línea queda limpia.',
        },
        {
          ejemplo: <DemoRow icon="folder" meta="3">phantom-workspace</DemoRow>,
          texto: 'La fila toma su altura de la densidad, sin fijarla a mano.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="esp-actions">
              <DemoButton size="sm">Crear</DemoButton>
              <DemoButton size="lg">Cancelar</DemoButton>
            </div>
          ),
          texto: 'Alturas distintas en una misma línea: los bordes no alinean.',
        },
        {
          ejemplo: <DemoButton style={{ height: 30 }}>Retomar</DemoButton>,
          texto: '30 px no es una altura del sistema: se descuadra con el resto.',
        },
      ]}
    />
  );
}

export function AlturasTokens() {
  return (
    <TablaTokens
      label="Tokens de alturas"
      filas={[
        ['size-control-sm', '28 px', '32 px en holgada', 'Botón o campo pequeño.'],
        ['size-control', '32 px', '36 px en holgada', 'Botón o campo estándar.'],
        ['size-control-lg', '40 px', '40 px', 'Botón o campo grande.'],
        ['size-row', '28 px', '32 px en holgada', 'Fila de lista.'],
        ['size-row-comfortable', '36 px', '36 px', 'Fila amplia.'],
        ['size-icon-sm · size-icon · size-icon-lg', '14 · 16 · 20 px', '14 · 16 · 20 px', 'Tamaños de icono.'],
      ]}
    />
  );
}

