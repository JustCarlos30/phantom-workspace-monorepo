import { Button } from '../Button/Button';
import { Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { EmptyState } from './EmptyState';

const panel = {
  display: 'flex', boxSizing: 'border-box', width: '100%', minHeight: '18rem',
  border: '1px solid var(--ph-border)', borderRadius: 'var(--ph-radius-panel)', background: 'var(--ph-surface)',
} as const;
const lateral = { ...panel, minHeight: 0, maxWidth: '17rem', borderRadius: 'var(--ph-radius-group)' } as const;
const pozo = { ...panel, minHeight: 0, border: 0, borderRadius: 'var(--ph-radius-group)', background: 'var(--ph-well)' } as const;
const pila = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 'var(--ph-gap-group)' } as const;

export function EmptyStateSpecimen() {
  return (
    <Specimen>
      <Section id="empty-panel" title="Panel" lede="Llena una vista o un panel entero. El icono va en una ficha elevada; el título dice qué falta y la acción principal, en tinta, cómo empezar.">
        <ThemePair>
          <div style={panel}>
            <EmptyState
              icon="terminal"
              title="No hay sesiones abiertas"
              actions={<><Button variant="primary" icon="plus">Nueva sesión</Button><Button variant="ghost">Retomar la última</Button></>}
            >
              Abre una sesión para lanzar un agente o una terminal en este proyecto.
            </EmptyState>
          </div>
        </ThemePair>
      </Section>

      <Section id="empty-compact" title="Compacto" lede="Dentro de una lista, una barra lateral o un hueco hundido. Icono suelto, texto de apoyo y, si hace falta, un botón pequeño.">
        <ThemePair>
          <div style={pila}>
            <div style={lateral}>
              <EmptyState size="compact" icon="branch" title="Sin worktrees" actions={<Button size="sm" icon="plus">Crear worktree</Button>}>
                Trabaja una rama sin tocar la principal.
              </EmptyState>
            </div>
            <div style={{ ...pozo, maxWidth: '17rem' }}>
              <EmptyState size="compact" icon="inbox" title="Sin avisos">
                Los agentes que te necesiten aparecerán aquí.
              </EmptyState>
            </div>
          </div>
        </ThemePair>
      </Section>

      <Section id="empty-variantes" title="Sin icono o sin acción" lede="Una búsqueda sin resultados no necesita botón; un hueco pequeño puede ir sin icono. El título no falta nunca.">
        <ThemePair>
          <div style={pozo}>
            <EmptyState size="compact" icon="search" title="Sin resultados para «pty-resize»">
              Prueba con el nombre de la rama o de la sesión.
            </EmptyState>
          </div>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function EmptyStateUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <EmptyState size="compact" icon="bot" title="Ningún agente en marcha" actions={<Button size="sm" variant="primary" icon="play">Lanzar agente</Button>}>Elige una rama y dale un encargo.</EmptyState>,
          texto: 'Qué falta, una línea de contexto y una sola acción principal.',
        },
        {
          ejemplo: <EmptyState size="compact" icon="search" title="Sin resultados">Ninguna sesión coincide con «canvas».</EmptyState>,
          texto: 'Sin acción cuando no hay nada que hacer salvo cambiar la búsqueda.',
        },
      ]}
      no={[
        {
          ejemplo: <EmptyState size="compact" icon="warning" title="No se pudo leer el worktree">Permiso denegado en ~/phantom/canvas.</EmptyState>,
          texto: 'Un error: el vacío es una pausa neutra; un fallo va en un Notice de tono danger.',
        },
        {
          ejemplo: <EmptyState size="compact" title="Vacío" actions={<><Button size="sm" variant="primary">Nueva sesión</Button><Button size="sm" variant="primary">Nuevo worktree</Button><Button size="sm">Importar</Button></>} />,
          texto: 'Título que no dice qué falta y tres acciones compitiendo.',
        },
      ]}
    />
  );
}

export function EmptyStateTokens() {
  return (
    <TablaTokens
      label="Tokens de EmptyState"
      filas={[
        ['ink · ink-2 · ink-3', '.20 · .45 · .56', '.96 · .74 · .60', 'Título; texto e icono en ficha; icono compacto.'],
        ['bg-elevated · shadow-raised · control-highlight', 'blanco · sombra corta · brillo', '.23 · sombra corta · brillo', 'Ficha del icono: plano elevado.'],
        ['type-headline · type-body', '600 16/22 · 400 14/20', 'igual', 'Título y texto en panel.'],
        ['type-control · type-support', '500 14/20 · 400 13/18', 'igual', 'Título y texto en compacto.'],
        ['space-48 · inset-window', '3 · 1,5 rem', 'igual', 'Ficha del icono; relleno vertical y lateral en panel.'],
        ['inset-panel · inset-group', '1,25 · 1 rem', 'igual', 'Relleno en compacto.'],
        ['measure · measure-narrow', '26 · 18 rem', 'igual', 'Ancho máximo del texto en panel y en compacto.'],
        ['gap-group · gap-related · gap-inline', '1,25 · 0,75 · 0,5 rem', 'igual', 'Entre bloques (panel, compacto) y entre acciones.'],
        ['radius-group', '0,875 rem', 'igual', 'Ficha del icono.'],
      ]}
    />
  );
}
