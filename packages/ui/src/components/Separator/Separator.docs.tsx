import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Status } from '../Status/Status';
import { Separator } from './Separator';

const panel = {
  display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-related)', width: '100%', boxSizing: 'border-box',
  padding: 'var(--ph-inset-group)', border: '1px solid var(--ph-border)', borderRadius: 'var(--ph-radius-group)',
  background: 'var(--ph-surface)', color: 'var(--ph-ink)', font: 'var(--ph-type-control)',
} as const;
const fila = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--ph-gap-related)' } as const;
const barra = {
  display: 'inline-flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', padding: 'var(--ph-inset-menu)',
  borderRadius: 'var(--ph-radius-group)', background: 'var(--ph-bg-elevated)', boxShadow: 'var(--ph-shadow-raised)',
} as const;
const relleno = { ...barra, background: 'var(--ph-fill)', boxShadow: 'none' } as const;

export function SeparatorSpecimen() {
  return (
    <Specimen>
      <Section id="sep-horizontal" title="Horizontal" lede="Entre bloques apilados del mismo panel. La línea no lleva margen: el aire lo pone el gap del contenedor, igual arriba que abajo.">
        <ThemePair>
          <div style={panel}>
            <div style={fila}><span>feature/canvas</span><Status status="working" live /></div>
            <Separator />
            <div style={fila}><span>fix/pty-resize</span><Status status="attention" /></div>
            <Separator />
            <div style={fila}><span>main</span><Status status="done" /></div>
          </div>
        </ThemePair>
      </Section>

      <Section id="sep-vertical" title="Vertical" lede="Entre grupos de una barra. Se estira al alto de la fila y deja ver qué acciones van juntas.">
        <ThemePair>
          <Rows>
            <Cases label="Vertical">
              <Case name="en una barra de acciones">
                <div style={barra}>
                  <IconButton icon="play" size="sm" aria-label="Retomar" />
                  <IconButton icon="pause" size="sm" aria-label="Pausar" />
                  <Separator orientation="vertical" />
                  <IconButton icon="copy" size="sm" aria-label="Copiar salida" />
                  <IconButton icon="download" size="sm" aria-label="Descargar registro" />
                  <Separator orientation="vertical" />
                  <IconButton icon="trash" size="sm" aria-label="Eliminar sesión" />
                </div>
              </Case>
              <Case name="entre datos">
                <div style={{ ...fila, justifyContent: 'flex-start' }}>
                  <Chip icon="branch">main</Chip>
                  <Separator orientation="vertical" />
                  <Chip icon="bot">Fable 5.2</Chip>
                </div>
              </Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="sep-tono" title="Tono" lede="La línea normal usa el borde del sistema. La fuerte es para rellenos y vidrio, donde la normal se pierde.">
        <ThemePair>
          <Cases label="Tonos">
            <Case name="default">
              <div style={barra}>
                <Button variant="ghost" size="sm">Diff</Button>
                <Separator orientation="vertical" />
                <Button variant="ghost" size="sm">Terminal</Button>
              </div>
            </Case>
            <Case name="strong · sobre relleno">
              <div style={relleno}>
                <Button variant="ghost" size="sm">Diff</Button>
                <Separator orientation="vertical" tone="strong" />
                <Button variant="ghost" size="sm">Terminal</Button>
              </div>
            </Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SeparatorUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div style={barra}>
              <IconButton icon="play" size="sm" aria-label="Retomar" />
              <IconButton icon="stop" size="sm" aria-label="Detener" />
              <Separator orientation="vertical" />
              <IconButton icon="settings" size="sm" aria-label="Ajustes de la sesión" />
            </div>
          ),
          texto: 'Entre grupos de una barra: control de la sesión a un lado, ajustes al otro.',
        },
        {
          ejemplo: <div style={panel}><span>Rama: feature/canvas</span><Separator /><span>Worktree: ~/phantom/canvas</span></div>,
          texto: 'Entre secciones de un mismo panel, con el mismo aire a los dos lados.',
        },
      ]}
      no={[
        {
          ejemplo: <div style={panel}><span>main</span><Separator /><span>feature/canvas</span><Separator /><span>fix/pty-resize</span><Separator /><span>docs/adr</span></div>,
          texto: 'Una línea entre cada fila de una lista: las filas ya se separan con su altura y su hover.',
        },
        {
          ejemplo: <div style={panel}><span>Sesiones</span><Separator style={{ background: 'var(--ph-tint)' }} /><span>Worktrees</span></div>,
          texto: 'Línea de color: el separador es neutro; el color señala estado.',
        },
      ]}
    />
  );
}

export function SeparatorTokens() {
  return (
    <TablaTokens
      label="Tokens de Separator"
      filas={[
        ['border', 'negro 10%', 'blanco 10%', 'Línea por defecto.'],
        ['border-strong', 'negro 20%', 'blanco 18%', 'Línea fuerte, sobre rellenos y vidrio.'],
        ['line', '1px', 'igual', 'Grosor de la línea.'],
        ['size-icon', '1 rem', 'igual', 'Alto mínimo de la línea vertical.'],
        ['gap-inline · gap-related', '0,5 · 0,75 rem', 'igual', 'Aire a cada lado: lo pone el contenedor, no la línea.'],
      ]}
    />
  );
}
