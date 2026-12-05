import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Meter, ProgressBar } from './ProgressBar';

const columna = { display: 'grid', gap: 'var(--ph-gap-group)', maxWidth: '22rem' } as const;
const estrecha = { width: '15rem' } as const;

export function ProgressBarSpecimen() {
  return (
    <Specimen>
      <Section id="progress-avance" title="Avance" lede="Pista hundida y tramo en el «encendido» del proyecto. La etiqueta dice qué pasa; el valor, cuánto falta. Si no se sabe cuánto, el tramo barre la pista despacio.">
        <ThemePair>
          <div style={columna}>
            <ProgressBar label="Clonando phantom-workspace" value={18} showValue />
            <ProgressBar label="Instalando dependencias" value={64} showValue />
            <ProgressBar label="Preparando worktree" isIndeterminate />
            <ProgressBar label="Descargando modelo de dictado" value={412} maxValue={640} showValue formatOptions={{ style: 'unit', unit: 'megabyte' }} />
          </div>
        </ThemePair>
      </Section>

      <Section id="progress-tamanos" title="Tamaños y sin etiqueta" lede="Dos grosores. En una fila o una barra de estado va sola, con `aria-label`.">
        <ThemePair>
          <div style={columna}>
            <ProgressBar aria-label="Instalando dependencias" value={64} />
            <ProgressBar aria-label="Instalando dependencias" value={64} size="sm" />
            <ProgressBar aria-label="Preparando worktree" isIndeterminate size="sm" />
          </div>
        </ThemePair>
      </Section>

      <Section id="progress-meter" title="Meter de uso" lede="Cuánto de un recurso con tope está ocupado: contexto de un agente, disco, cuota. Al pasar el 75 % el tramo, el icono y la cifra pasan a atención; al 90 %, a peligro. El fondo no cambia.">
        <ThemePair>
          <Rows>
            <div style={columna}>
              <Meter label="Contexto de Fable 5.2" value={48} />
              <Meter label="Contexto de Fable 5.2" value={82} />
              <Meter label="Contexto de Fable 5.2" value={96} />
              <Meter label="Disco de worktrees" value={38.2} maxValue={50} formatOptions={{ style: 'unit', unit: 'gigabyte', maximumFractionDigits: 1 }} />
            </div>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function ProgressBarUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={estrecha}><ProgressBar label="Instalando dependencias" value={64} showValue /></div>, texto: 'Operación larga con avance conocido: etiqueta con lo que pasa y valor.' },
        { ejemplo: <div style={estrecha}><Meter label="Contexto" value={82} /></div>, texto: 'Meter para un recurso con tope; el tono avisa antes de que se agote.' },
      ]}
      no={[
        { ejemplo: <div style={estrecha}><ProgressBar label="Guardando" isIndeterminate /></div>, texto: 'Barra para algo que dura menos de un segundo: usa Spinner, o nada.' },
        { ejemplo: <div style={estrecha}><Meter label="Pruebas pasadas" value={96} /></div>, texto: 'Meter para algo donde «más» es bueno: el rojo diría lo contrario.' },
      ]}
    />
  );
}

export function ProgressBarTokens() {
  return (
    <TablaTokens
      label="Tokens de ProgressBar"
      filas={[
        ['track · well-shadow', '.915 · sombra interior 7%', '.155 · sombra interior 45%', 'Pista hundida.'],
        ['control-on · control-sheen', 'tinte 100% · brillo', 'tinte 76% · brillo', 'Tramo de avance.'],
        ['attention · sys-red', 'amarillo · rojo vivos', 'igual', 'Tramo del Meter al pasar los umbrales.'],
        ['sys-yellow-text · danger', 'texto ≥ 4,5:1', 'igual', 'Icono y cifra del Meter con tono.'],
        ['ink · ink-2', '.20 · .45', '.96 · .74', 'Etiqueta y valor.'],
        ['type-support', '400 13/18', 'igual', 'Etiqueta y valor, cifras tabulares.'],
        ['space-6 · space-4', '0,375 · 0,25 rem', 'igual', 'Grosor md y sm.'],
        ['gap-inline · gap-related', '0,5 · 0,75 rem', 'igual', 'Entre cabecera y pista; entre etiqueta y valor.'],
        ['radius-pill', '9999px', 'igual', 'Pista y tramo.'],
        ['duration-float · ease-out', '280 ms', 'igual', 'Cambio de valor.'],
        ['duration-sweep · ease-in-out', '1960 ms', 'igual', 'Barrido indeterminado; quieto con movimiento reducido.'],
      ]}
    />
  );
}
