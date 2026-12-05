import { Backdrop, Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Chip } from './Chip';

export function ChipSpecimen() {
  return (
    <Specimen>
      <Section id="chip-formas" title="Formas" lede="Texto solo, con icono, con punto de estado o con botón de quitar. El fondo es siempre el mismo relleno neutro.">
        <ThemePair>
          <Cases label="Formas de chip">
            <Case name="texto"><Chip>main</Chip></Case>
            <Case name="icon"><Chip icon="branch">feature/canvas</Chip></Case>
            <Case name="status"><Chip status="working">3 sesiones</Chip></Case>
            <Case name="status"><Chip status="attention">Espera respuesta</Chip></Case>
            <Case name="onDismiss"><Chip icon="folder" onDismiss={() => {}}>phantom-workspace</Chip></Case>
          </Cases>
        </ThemePair>
      </Section>

      <Section id="chip-variantes" title="Variantes" lede="Relleno por defecto; contorno para un dato secundario; teñido para un filtro activo; vidrio solo encima de contenido.">
        <ThemePair>
          <Cases label="Variantes de chip">
            <Case name="fill"><Chip icon="branch">main</Chip></Case>
            <Case name="outline"><Chip variant="outline">v0.5.0</Chip></Case>
            <Case name="tinted"><Chip variant="tinted" icon="check">Solo activas</Chip></Case>
            <Case name="glass"><Backdrop><Chip variant="glass" status="working">3 sesiones</Chip></Backdrop></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function ChipUso() {
  return (
    <Uso
      si={[
        { ejemplo: <><Chip icon="branch">main</Chip> <Chip icon="bot">Fable 5.2</Chip></>, texto: 'Datos cortos que acompañan a un título: rama, modelo, carpeta.' },
        { ejemplo: <Chip status="attention">Espera respuesta</Chip>, texto: 'Estado en un sitio estrecho: el punto lleva el color; el fondo sigue neutro.' },
      ]}
      no={[
        { ejemplo: <Chip style={{ background: 'var(--ph-sys-red-soft)', color: 'var(--ph-danger)' }}>Error</Chip>, texto: 'Fondo de color lavado para marcar estado.' },
        { ejemplo: <Chip>Crear nueva sesión en este proyecto</Chip>, texto: 'Una frase o una acción: el chip no es un botón ni un párrafo.' },
      ]}
    />
  );
}

export function ChipTokens() {
  return (
    <TablaTokens
      label="Tokens de Chip"
      filas={[
        ['fill', '.925', '.26', 'Fondo por defecto, neutro.'],
        ['tint-soft · tint', '= color del proyecto', 'igual', 'Teñido: filtro activo.'],
        ['control-highlight · control-edge', 'brillo · canto', 'brillo · canto', 'Relieve fino.'],
        ['ink · ink-2', '.20 · .45', '.96 · .74', 'Texto; icono de quitar.'],
        ['type-micro · tracking-micro', '500 12/16 · 0,01em', 'igual', 'Texto.'],
        ['space-24 · inset-row', '1,5 · 0,75 rem', 'igual', 'Altura y relleno lateral.'],
        ['radius-pill', '9999px', 'igual', 'Forma.'],
        ['working · attention · sys-red', 'vivos', 'vivos', 'Punto de estado.'],
      ]}
    />
  );
}
