import { Button } from '../Button/Button';
import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Icon } from '../Icon/Icon';
import { Badge } from './Badge';

const linea = { display: 'inline-flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', color: 'var(--ph-ink)', font: 'var(--ph-type-control)' } as const;

export function BadgeSpecimen() {
  return (
    <Specimen>
      <Section id="badge-conteo" title="Conteo" lede="Una cifra junto a su dueño: sesiones abiertas, archivos cambiados, avisos sin leer. Neutral por defecto; el tono solo cuando alguien tiene que hacer algo.">
        <ThemePair>
          <Rows>
            <Cases label="Tonos de conteo">
              <Case name="neutral"><Badge count={3} /></Case>
              <Case name="attention"><Badge count={2} tone="attention" /></Case>
              <Case name="danger"><Badge count={1} tone="danger" /></Case>
              <Case name="max 99"><Badge count={128} /></Case>
              <Case name="children"><Badge>+12</Badge></Case>
            </Cases>
            <Cases label="En contexto">
              <Case name="junto a un texto"><span style={linea}><Icon name="terminal" />Sesiones <Badge count={7} /></span></Case>
              <Case name="en un botón"><Button icon="bell">Avisos <Badge count={2} tone="attention" /></Button></Case>
              <Case name="fallo"><span style={linea}><Icon name="bot" />Agentes <Badge count={1} tone="danger" /></span></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="badge-punto" title="Punto" lede="Cuando importa que hay algo, no cuánto. El punto vivo lleva un halo suave de su color; el neutral queda apagado.">
        <ThemePair>
          <Cases label="Puntos">
            <Case name="neutral"><Badge variant="dot" /></Case>
            <Case name="attention"><Badge variant="dot" tone="attention" /></Case>
            <Case name="danger"><Badge variant="dot" tone="danger" /></Case>
            <Case name="junto a un texto"><span style={linea}>feature/canvas <Badge variant="dot" tone="attention" label="Cambios sin confirmar" /></span></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function BadgeUso() {
  return (
    <Uso
      si={[
        { ejemplo: <span style={linea}>Cambios <Badge count={14} /></span>, texto: 'Conteo neutro pegado a lo que cuenta.' },
        { ejemplo: <span style={linea}>Sesiones <Badge count={2} tone="attention" /></span>, texto: 'Tono solo si esas dos sesiones esperan al usuario.' },
      ]}
      no={[
        { ejemplo: <Badge style={{ background: 'var(--ph-sys-red-soft)', color: 'var(--ph-danger)', boxShadow: 'none' }}>Error</Badge>, texto: 'Palabras o fondos lavados: para un estado con palabra usa Status o Chip.' },
        { ejemplo: <span style={linea}>Archivos <Badge count={0} /></span>, texto: 'Un cero: si no hay nada que contar, no se pinta.' },
      ]}
    />
  );
}

export function BadgeTokens() {
  return (
    <TablaTokens
      label="Tokens de Badge"
      filas={[
        ['fill · ink-2', '.925 · .45', '.26 · .74', 'Neutral: relleno y cifra.'],
        ['attention · on-sys', 'amarillo vivo · casi negro', 'igual', 'Attention: relleno fuerte y cifra.'],
        ['danger-fill · on-danger', 'rojo .55 · blanco', 'igual', 'Danger: relleno fuerte y cifra.'],
        ['sys-red · ink-3', 'vivo · .56', 'vivo · .60', 'Punto danger y punto neutral.'],
        ['control-highlight · control-edge · control-shadow', 'brillo · canto · sombra', 'brillo · canto · sombra', 'Relieve fino.'],
        ['type-micro · tracking-micro', '500 12/16 · 0,01em', 'igual', 'Cifra, tabular.'],
        ['space-20 · space-6 · space-8', '1,25 · 0,375 · 0,5 rem', 'igual', 'Alto y ancho mínimo, relleno lateral, punto.'],
        ['radius-pill', '9999px', 'igual', 'Forma.'],
      ]}
    />
  );
}
