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
      <div className="spec-layer spec-layer-canvas">
        <LayerLabel token="canvas" use="El lienzo: fondo de la ventana." />
        <div className="spec-layer spec-layer-surface">
          <LayerLabel token="surface" use="Paneles: terminal, sesiones, diff." />
          <div className="spec-layer spec-layer-well">
            <LayerLabel token="well" use="Hundido dentro de un panel: terminal, código." />
          </div>
        </div>
        <div className="spec-layer spec-layer-elevated">
          <LayerLabel token="bg-elevated" use="Menús y popovers, encima de todo." />
          <ul className="spec-menu" aria-label="Menú de ejemplo">
            <li>Renombrar sesión</li>
            <li>Duplicar</li>
            <li>Cerrar</li>
          </ul>
        </div>
      </div>

      <div className="spec-scrim-demo">
        <div className="spec-scrim-content" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="spec-scrim">
          <div className="spec-dialog" role="group" aria-label="Diálogo de ejemplo">
            <LayerLabel token="bg-scrim" use="Velo tras un diálogo." />
            <LayerLabel token="bg-elevated" use="El diálogo, sobre el velo." />
          </div>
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

function Fills() {
  return (
    <div className="spec-row">
      {(['fill', 'fill-hover', 'fill-press'] as const).map((f) => (
        <div key={f} className="spec-fill-sample">
          <button type="button" className="spec-btn spec-btn-secondary" style={{ background: `var(--ph-${f})` }}>
            Retomar
          </button>
          <TokenName name={f} />
        </div>
      ))}
    </div>
  );
}

function Separators() {
  return (
    <ul className="spec-sep-list" aria-label="Filas separadas">
      <li>
        <span>Rediseño del color</span>
        <TokenName name="border" />
      </li>
      <li>
        <span>Radar Git</span>
        <TokenName name="border" />
      </li>
      <li className="spec-sep-strong">
        <span>Servicios Docker</span>
        <TokenName name="border-strong" />
      </li>
      <li>
        <span>Dictado por voz</span>
      </li>
    </ul>
  );
}

export function ColorFondos() {
  return (
    <div className="spec spec-root">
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

const box = (bg: string) => ({ flex: '1 1 200px', padding: 12, background: `var(--ph-${bg})`, border: '1px solid var(--ph-border)', borderRadius: 6 });

export function FondosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div style={box('surface')}>
              <div className="spec-session-name">Rediseño del color</div>
              <div style={{ color: 'var(--ph-ink-2)' }}>feature/vidrio · 3 archivos</div>
            </div>
          ),
          texto: 'Nombre de sesión en ink y metadatos en ink-2: la jerarquía sale del contraste.',
        },
        {
          ejemplo: (
            <div style={box('surface')}>
              <div className="spec-mono-block spec-term" style={{ borderRadius: 4 }}>$ git status</div>
            </div>
          ),
          texto: 'well hunde la terminal dentro de su panel surface.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div style={box('surface')}>
              <div style={{ color: 'var(--ph-ink-3)' }}>Rediseño del color</div>
            </div>
          ),
          texto: 'ink-3 para contenido principal: se queda en marcas de tiempo y números de línea.',
        },
        {
          ejemplo: (
            <div style={{ ...box('well'), minHeight: 56 }}>
              <span style={{ color: 'var(--ph-ink-2)' }}>Página entera sobre well</span>
            </div>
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
