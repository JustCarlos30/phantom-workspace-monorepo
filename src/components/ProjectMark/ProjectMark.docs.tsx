import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { ProjectMark, type ProjectMarkTone } from './ProjectMark';

const TONES: ProjectMarkTone[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'cyan'];
const linea = { display: 'inline-flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', color: 'var(--ph-ink)', font: 'var(--ph-type-control)' } as const;
const AVATAR = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#2b3a8f"/><path d="M12 30V16a8 8 0 0 1 16 0v14l-4-3-4 3-4-3z" fill="#fff"/></svg>',
)}`;

export function ProjectMarkSpecimen() {
  return (
    <Specimen>
      <Section id="marca-variantes" title="Tres maneras de marcar un proyecto" lede="El monograma es la marca por defecto. La carpeta y el avatar quedan como alternativas para comparar en la mesa.">
        <ThemePair>
          <Rows>
            <Cases label="Variantes">
              <Case name="monogram"><ProjectMark name="phantom-workspace" tone="blue" /></Case>
              <Case name="folder"><ProjectMark name="phantom-workspace" tone="blue" variant="folder" /></Case>
              <Case name="avatar"><ProjectMark name="phantom-workspace" tone="blue" variant="avatar" src={AVATAR} /></Case>
              <Case name="avatar sin imagen"><ProjectMark name="phantom-mobile" tone="green" variant="avatar" /></Case>
              <Case name="sm"><ProjectMark name="pixel empires" tone="orange" size="sm" /></Case>
            </Cases>
            <Cases label="Ocho tonos">
              {TONES.map((tone) => (
                <Case key={tone} name={tone}><ProjectMark name={`${tone} repo`} tone={tone} /></Case>
              ))}
            </Cases>
            <Cases label="En contexto">
              <Case name="junto al nombre"><span style={linea}><ProjectMark name="phantom_workspace_refactor" tone="purple" />phantom_workspace_refactor</span></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function ProjectMarkUso() {
  return (
    <Uso
      si={[
        { ejemplo: <span style={linea}><ProjectMark name="phantom-workspace" tone="blue" />phantom-workspace</span>, texto: 'Junto al nombre del proyecto: identidad que se lee sin color.' },
        { ejemplo: <span style={linea}><ProjectMark name="phantom-mobile" tone="green" variant="avatar" />phantom-mobile</span>, texto: 'Avatar si el repositorio tiene imagen; si no, monograma.' },
      ]}
      no={[
        { ejemplo: <span style={linea}><ProjectMark name="x" tone="yellow" />Te necesita</span>, texto: 'Como estado: el estado es punto o icono más palabra (Status).' },
        { ejemplo: <span style={linea}><ProjectMark name="a b" tone="red" initials="ABC" />Repo</span>, texto: 'Más de dos letras: se recortan a dos (una en sm).' },
      ]}
    />
  );
}

export function ProjectMarkTokens() {
  return (
    <TablaTokens
      label="Tokens de ProjectMark"
      filas={[
        ['sys-<tono>', 'vivo', 'vivo', 'Fondo del monograma y trazo de la carpeta.'],
        ['on-sys', 'casi negro', 'igual', 'Letras del monograma.'],
        ['control-highlight', 'brillo', 'brillo', 'Relieve del monograma.'],
        ['type-mark · tracking-micro', '650 11 · 0,01em', 'igual', 'Letras.'],
        ['size-icon-lg · size-icon', '1,25 · 1 rem', 'igual', 'md y sm.'],
        ['radius-mark', '0,375 rem', 'igual', 'Forma: cuadro, nunca punto.'],
        ['line · border', '1 px · borde', 'igual', 'Canto del avatar.'],
      ]}
    />
  );
}
