import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { ProjectMark, type ProjectMarkTone } from './ProjectMark';

const TONES: ProjectMarkTone[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'cyan'];
const linea = { display: 'inline-flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', color: 'var(--ph-ink)', font: 'var(--ph-type-control)' } as const;

export function ProjectMarkSpecimen() {
  return (
    <Specimen>
      <Section id="marca-carpeta" title="Carpeta del color del proyecto" lede="Un proyecto es una carpeta: la marca lo dice con la forma y lo distingue con el color, siempre junto a su nombre.">
        <ThemePair>
          <Rows>
            <Cases label="Ocho tonos">
              {TONES.map((tone) => (
                <Case key={tone} name={tone}><ProjectMark tone={tone} /></Case>
              ))}
            </Cases>
            <Cases label="Tamaños y contexto">
              <Case name="md"><ProjectMark tone="purple" /></Case>
              <Case name="sm"><ProjectMark tone="purple" size="sm" /></Case>
              <Case name="junto al nombre"><span style={linea}><ProjectMark tone="purple" />phantom_workspace_refactor</span></Case>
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
        { ejemplo: <span style={linea}><ProjectMark tone="blue" />phantom-workspace</span>, texto: 'Junto al nombre del proyecto o repositorio.' },
        { ejemplo: <span style={linea}><ProjectMark tone="green" size="sm" />phantom-mobile</span>, texto: 'sm en filas densas.' },
      ]}
      no={[
        { ejemplo: <span style={linea}><ProjectMark tone="yellow" />Te necesita</span>, texto: 'Como estado: el estado es punto o icono más palabra (Status).' },
        { ejemplo: <ProjectMark tone="red" />, texto: 'Sola sin `label`: el color no basta para saber qué proyecto es.' },
      ]}
    />
  );
}

export function ProjectMarkTokens() {
  return (
    <TablaTokens
      label="Tokens de ProjectMark"
      filas={[
        ['sys-<tono>', 'vivo', 'vivo', 'Trazo de la carpeta.'],
        ['size-icon-lg · size-icon', '1,25 · 1 rem', 'igual', 'md y sm.'],
      ]}
    />
  );
}
