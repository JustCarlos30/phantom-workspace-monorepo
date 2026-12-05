import { Button } from '../components/Button/Button';
import { Dialog } from '../components/Dialog/Dialog';
import { DialogSurface } from '../components/Dialog/Dialog.specimen';
import { Menu } from '../components/Menu/Menu';
import { Separator } from '../components/Separator/Separator';
import { Skeleton } from '../components/Skeleton/Skeleton';
import { Surface } from '../components/Surface/Surface';
import { Section, TablaTokens, ThemePair, TokenName, Uso } from './ColorKit';
import './specimen.css';

const NEUTRALS: [string, string, string][] = [
  ['canvas', '.955 .004', '.12 .004'],
  ['surface', '1 0', '.185 .005'],
  ['well', '.975 .003', '.145 .004'],
  ['bg-elevated', '1 0', '.23 .006'],
  ['fill', '.925 .004', '.26 .006'],
  ['fill-hover', '.90 .004', '.30 .006'],
  ['fill-press', '.875 .004', '.235 .006'],
  ['border', 'negro / .10', 'blanco / .10'],
  ['border-strong', 'negro / .20', 'blanco / .18'],
  ['ink-disabled', '.72 .006', '.42 .008'],
  ['ink-3', '.56 .008', '.60 .008'],
  ['ink-2', '.45 .008', '.74 .006'],
  ['ink', '.20 .006', '.96 .003'],
];

const LABELS: [string, string, string][] = [
  ['ink', 'Primaria', 'Títulos, nombres de sesión y texto principal.'],
  ['ink-2', 'Secundaria', 'Metadatos, descripciones y rótulos de campo.'],
  ['ink-3', 'Terciaria', 'Marcas de tiempo, números de línea y comentarios.'],
  ['ink-disabled', 'Deshabilitada', 'Solo controles que no aceptan acción.'],
];

function LayerLabel({ token, use }: { token: string; use: string }) {
  return (
    <div className="spec-layer-label">
      <TokenName name={token} />
      <span>{use}</span>
    </div>
  );
}

function Layers() {
  return (
    <div className="spec-stack">
      <div className="spec-layer-canvas">
        <LayerLabel token="canvas" use="El lienzo: fondo de la ventana." />
        <Surface radius="group" inset="group">
          <LayerLabel token="surface" use="Paneles: terminal, sesiones, diff." />
          <Surface plane="well" radius="control" inset="group">
            <LayerLabel token="well" use="Hundido dentro de un panel: terminal, código." />
          </Surface>
        </Surface>
        <Surface plane="raised" radius="group" inset="group" className="spec-layer-elevated">
          <LayerLabel token="bg-elevated" use="Lo elevado; respaldo opaco de menús y popovers." />
          <Menu aria-label="Menú de ejemplo" className="spec-layer-menu">
            <Menu.Item id="renombrar" icon="file">Renombrar sesión</Menu.Item>
            <Menu.Item id="duplicar" icon="copy">Duplicar</Menu.Item>
            <Menu.Item id="cerrar" icon="x">Cerrar</Menu.Item>
          </Menu>
        </Surface>
      </div>

      <div className="spec-scrim-demo">
        <Surface radius="group" inset="group" aria-hidden="true">
          <Skeleton lines={8} />
        </Surface>
        <div className="spec-scrim">
          <DialogSurface size="sm" role="group" aria-label="Diálogo de ejemplo">
            <Dialog.Header title="¿Cerrar la sesión?" description="El velo atenúa lo de detrás; el diálogo va encima." />
            <Dialog.Body>
              <LayerLabel token="bg-scrim" use="Velo tras un diálogo." />
              <LayerLabel token="bg-elevated" use="Respaldo opaco del diálogo, sobre el velo." />
            </Dialog.Body>
            <Dialog.Footer>
              <Button variant="ghost">Cancelar</Button>
              <Button variant="primary">Cerrar sesión</Button>
            </Dialog.Footer>
          </DialogSurface>
        </div>
      </div>
    </div>
  );
}

function Labels() {
  return (
    <div className="spec-stack">
      {(['surface', 'canvas'] as const).map((bg) => (
        <div key={bg} className="spec-label-block" style={{ background: `var(--ph-${bg})` }}>
          <span className="spec-pair-label">Sobre {bg}</span>
          {LABELS.map(([token, name, use]) => (
            <div key={token} className="spec-label-row">
              <span style={{ color: `var(--ph-${token})` }}>
                {name}: {use}
              </span>
              <TokenName name={token} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const FILLS: [string, string][] = [
  ['fill', 'Reposo'],
  ['fill-hover', 'Hover'],
  ['fill-press', 'Pulsado'],
];

function Fills() {
  return (
    <div className="spec-fills">
      <div className="spec-fill-sample">
        <Button>Retomar</Button>
        <span className="spec-note">Pasa el cursor y pulsa.</span>
      </div>
      {FILLS.map(([token, estado]) => (
        <div key={token} className="spec-fill-sample">
          <span className="spec-fill-chip" style={{ background: `var(--ph-${token})` }} aria-hidden="true" />
          <span className="spec-note">{estado}</span>
          <TokenName name={token} />
        </div>
      ))}
    </div>
  );
}

const SEPARADAS: [string, string | null, 'default' | 'strong' | null][] = [
  ['Rediseño del color', 'border', 'default'],
  ['Radar Git', 'border', 'default'],
  ['Servicios Docker', 'border-strong', 'strong'],
  ['Dictado por voz', null, null],
];

function Separators() {
  return (
    <Surface inset="none" radius="group" role="list" aria-label="Filas separadas">
      {SEPARADAS.map(([nombre, token, tono]) => (
        <div key={nombre} role="listitem">
          <div className="spec-sep-row">
            <span>{nombre}</span>
            {token && <TokenName name={token} />}
          </div>
          {tono && <Separator tone={tono} />}
        </div>
      ))}
    </Surface>
  );
}

export function ColorFondos() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-f-capas" title="Fondos" lede="Cuatro capas reales: cada una se apoya sobre la anterior.">
        <ThemePair>
          <Layers />
        </ThemePair>
      </Section>

      <Section id="spec-f-etiquetas" title="Etiquetas" lede="Cuatro niveles de texto; la jerarquía sale del contraste, no del color.">
        <ThemePair>
          <Labels />
        </ThemePair>
      </Section>

      <Section id="spec-f-rellenos" title="Rellenos" lede="Fondo de controles secundarios en reposo, hover y pulsado.">
        <ThemePair>
          <Fills />
        </ThemePair>
      </Section>

      <Section id="spec-f-separadores" title="Separadores" lede="border entre filas; border-strong separa grupos.">
        <ThemePair>
          <Separators />
        </ThemePair>
      </Section>

      <Section id="spec-f-neutros" title="Rampa de neutros" lede="Casi acromáticos, H 265 con un sesgo frío mínimo. Los nombres omiten el prefijo --ph-.">
        <ThemePair>
          {(theme) => (
            <div className="spec-ramp" tabIndex={0} role="region" aria-label={`Rampa de neutros, tema ${theme === 'light' ? 'claro' : 'oscuro'}`}>
              {NEUTRALS.map(([name, light, dark]) => (
                <div key={name} className="spec-ramp-step">
                  <div className="spec-ramp-cell" style={{ background: `var(--ph-${name})` }} />
                  <div className="spec-ramp-label">{name}</div>
                  <div className="spec-ramp-label spec-ramp-value">{theme === 'light' ? light : dark}</div>
                </div>
              ))}
            </div>
          )}
        </ThemePair>
      </Section>
    </div>
  );
}

const nota = { color: 'var(--ph-ink-2)' } as const;

export function FondosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Surface radius="group" inset="group" className="spec-grow spec-tight">
              <span className="spec-ink-sample">Rediseño del color</span>
              <span style={nota}>feature/vidrio · 3 archivos</span>
            </Surface>
          ),
          texto: 'Nombre de sesión en ink y metadatos en ink-2: la jerarquía sale del contraste.',
        },
        {
          ejemplo: (
            <Surface radius="group" inset="group" className="spec-grow">
              <Surface plane="well" radius="control" inset="group">
                <span className="spec-mono">$ git status</span>
              </Surface>
            </Surface>
          ),
          texto: 'well hunde la terminal dentro de su panel surface.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface radius="group" inset="group" className="spec-grow">
              <span style={{ color: 'var(--ph-ink-3)' }}>Rediseño del color</span>
            </Surface>
          ),
          texto: 'ink-3 para contenido principal: se queda en marcas de tiempo y números de línea.',
        },
        {
          ejemplo: (
            <Surface plane="well" radius="group" inset="panel" className="spec-grow">
              <span style={nota}>Página entera sobre well</span>
            </Surface>
          ),
          texto: 'well como fondo de página: pierde el efecto de hundido; la página va en canvas.',
        },
      ]}
    />
  );
}

export function FondosTokens() {
  return (
    <TablaTokens
      label="Tokens de neutros"
      filas={[
        ['canvas', '.955 .004 265', '.12 .004 265', 'Lienzo: fondo de la ventana.'],
        ['surface', '1 0', '.185 .005 265', 'Paneles de contenido.'],
        ['well', '.975 .003 265', '.145 .004 265', 'Hundido dentro de un panel: terminal, código.'],
        ['bg-elevated', '1 0', '.23 .006 265', 'Menús, diálogos y respaldo opaco del vidrio.'],
        ['fill · fill-hover · fill-press', '.925 · .90 · .875', '.26 · .30 · .235', 'Controles secundarios por estado.'],
        ['border · border-strong', 'negro / .10 · .20', 'blanco / .10 · .18', 'Separadores entre filas y entre grupos.'],
        ['ink · ink-2 · ink-3', '.20 · .45 · .56', '.96 · .74 · .60', 'Texto primario, secundario y terciario.'],
        ['ink-disabled', '.72 .006 265', '.42 .008 265', 'Solo controles deshabilitados.'],
        ['bg-scrim', 'ink / .32', 'negro / .56', 'Velo tras un diálogo.'],
      ]}
    />
  );
}
