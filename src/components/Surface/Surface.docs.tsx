import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { Backdrop, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Status } from '../Status/Status';
import { Surface } from './Surface';

const rejilla = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--ph-gap-related)' } as const;
const nota = { color: 'var(--ph-ink-2)', font: 'var(--ph-type-support)' } as const;
const rotulo = { font: 'var(--ph-type-headline)', letterSpacing: 'var(--ph-tracking-headline)' } as const;
const codigo = { margin: 0, color: 'var(--ph-terminal-ink)', font: 'var(--ph-type-code)', whiteSpace: 'pre-wrap' } as const;

function Plano({ plane, titulo, children }: { plane: 'well' | 'flat' | 'raised'; titulo: string; children: ReactNode }) {
  return (
    <Surface plane={plane} radius="group" inset="group">
      <span style={rotulo}>{titulo}</span>
      <span style={nota}>{children}</span>
    </Surface>
  );
}

export function SurfaceSpecimen() {
  return (
    <Specimen>
      <Section id="surface-planos" title="Cuatro planos" lede="Hundido para lo que se lee, plano para el panel normal, elevado para lo que se separa del panel y flotante, en vidrio, solo para lo que queda encima de contenido.">
        <ThemePair>
          <Rows>
            <div style={rejilla}>
              <Plano plane="well" titulo="well">Terminal, código, diff. Sin borde, con canto interior.</Plano>
              <Plano plane="flat" titulo="flat">El panel normal: superficie más borde fino.</Plano>
              <Plano plane="raised" titulo="raised">Tarjeta sobre un panel: sombra corta de contacto.</Plano>
              <Backdrop>
                <Surface plane="float" radius="group" inset="group" style={{ flex: 1 }}>
                  <span style={rotulo}>float</span>
                  <span style={{ font: 'var(--ph-type-support)' }}>Vidrio y sombra larga: menús, barras, avisos.</span>
                </Surface>
              </Backdrop>
            </div>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="surface-composicion" title="Cabecera y cuerpo" lede="La cabecera lleva título, un dato y las acciones al final. El cuerpo separa lo suyo con el hueco de lo relacionado. Un plano dentro de otro baja un nivel de radio.">
        <ThemePair>
          <Surface as="section" aria-label="Sesión de ejemplo">
            <Surface.Header
              title="Arranque en frío"
              meta={<Chip icon="branch">fix/cold-start</Chip>}
              actions={<><Button size="sm" icon="play">Retomar</Button><IconButton size="sm" icon="more" aria-label="Más acciones" /></>}
            />
            <Surface.Body>
              <Status status="attention">Espera tu respuesta</Status>
              <Surface plane="well" radius="group" inset="group">
                <pre style={codigo}>{'$ phantom session resume 8a588e2d\n¿Aplico el parche en src/boot/cache.ts? (s/n)'}</pre>
              </Surface>
            </Surface.Body>
          </Surface>
        </ThemePair>
      </Section>

      <Section id="surface-medidas" title="Radio y relleno" lede="Los dos siguen el nivel de la caja: control, grupo, panel y ventana. Regla concéntrica: el radio de dentro es el de fuera menos el relleno.">
        <ThemePair>
          <div style={rejilla}>
            {(['control', 'group', 'panel', 'window'] as const).map((radius) => (
              <Surface key={radius} plane="raised" radius={radius} inset={radius === 'control' ? 'group' : radius}>
                <span style={{ font: 'var(--ph-type-control)' }}>{radius}</span>
                <span style={nota}>inset {radius === 'control' ? 'group' : radius}</span>
              </Surface>
            ))}
          </div>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SurfaceUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Surface plane="flat" radius="group" inset="group" style={{ width: '100%' }}>
              <Surface.Header title="Terminal 2" />
              <Surface plane="well" radius="control" inset="group"><pre style={codigo}>$ npm run verify</pre></Surface>
            </Surface>
          ),
          texto: 'Hundido dentro de plano: el contenido que se lee queda por debajo del panel.',
        },
        {
          ejemplo: <Backdrop><Surface plane="float" radius="group" inset="group">Sobre el lienzo</Surface></Backdrop>,
          texto: 'Flotante solo encima de contenido, donde el vidrio tiene algo que recoger.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface plane="raised" radius="group" inset="group" style={{ width: '100%' }}>
              <Surface plane="raised" radius="control" inset="group">Elevado dentro de elevado</Surface>
            </Surface>
          ),
          texto: 'El mismo plano anidado: si todo se eleva, nada se eleva.',
        },
        {
          ejemplo: <Surface plane="float" radius="group" inset="group" style={{ width: '100%' }}>Vidrio en un panel opaco</Surface>,
          texto: 'Flotante como panel de página: sin nada detrás es un gris con sombra de más.',
        },
      ]}
    />
  );
}

export function SurfaceTokens() {
  return (
    <TablaTokens
      label="Tokens de Surface"
      filas={[
        ['well · well-shadow', '.975 · sombra interior 7%', '.145 · sombra interior 45%', 'Hundido: fondo y sombra del hueco.'],
        ['surface · border · line', 'blanco · negro 10% · 1px', '.185 · blanco 10% · 1px', 'Plano: fondo y borde fino.'],
        ['bg-elevated · shadow-raised · control-highlight', 'blanco · sombra corta', '.23 · sombra corta', 'Elevado: fondo, sombra de contacto y brillo superior.'],
        ['glass-bg · glass-blur · glass-saturate', 'blanco 46% · 32px · 1,7', 'gris 34% · 32px · 1,7', 'Flotante: material de vidrio.'],
        ['glass-highlight · shadow-float', 'brillo 70% · sombra larga', 'brillo 14% · sombra larga', 'Flotante: brillo y sombra. Respaldo opaco en bg-elevated.'],
        ['radius-control · -group · -panel · -window', '0,625 · 0,875 · 1,125 · 1,375 rem', 'igual', 'Radio por nivel.'],
        ['inset-group · -panel · -window', '1 · 1,25 · 1,5 rem', 'igual', 'Relleno por nivel.'],
        ['gap-group · gap-related · gap-inline', '1,25 · 0,75 · 0,5 rem', 'igual', 'Cabecera–cuerpo, dentro del cuerpo, título–dato.'],
        ['type-headline · tracking-headline', '600 16/22 · −0,01em', 'igual', 'Título de la cabecera.'],
        ['ink · ink-3', '.20 · .56', '.96 · .60', 'Texto y dato secundario.'],
      ]}
    />
  );
}
