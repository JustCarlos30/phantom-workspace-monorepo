import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Status } from '../Status/Status';
import { Switch } from '../Switch/Switch';
import { Disclosure, DisclosureGroup } from './Disclosure';

const pila = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--ph-gap-related)' } as const;
const chips = { display: 'flex', flexWrap: 'wrap', gap: 'var(--ph-gap-inline)' } as const;
const ancho = { maxWidth: '24rem' } as const;
const estrecho = { width: '17rem' } as const;

export function DisclosureSpecimen() {
  return (
    <Specimen>
      <Section id="disclosure-suelta" title="Sección plegable" lede="La cabecera entera se pulsa; el chevron gira un cuarto de vuelta y el contenido se despliega con la altura animada, alineado con el título. Icono y dato al final son opcionales.">
        <ThemePair>
          <div style={{ ...ancho, display: 'grid', gap: 'var(--ph-gap-related)' }}>
            <Disclosure title="Variables de entorno" meta="8" defaultExpanded>
              <div style={pila}>
                <span>Se inyectan en cada terminal nueva de la sesión.</span>
                <div style={chips}>
                  <Chip variant="outline">PHANTOM_HOME</Chip>
                  <Chip variant="outline">PHANTOM_WORKTREES</Chip>
                  <Chip variant="outline">EDITOR</Chip>
                </div>
              </div>
            </Disclosure>
            <Disclosure icon="branch" title="Worktrees de phantom-workspace" meta={<Badge count={3} />}>
              main, feature/canvas y fix/terminal-resize.
            </Disclosure>
            <Disclosure icon="lock" title="Permisos del agente" isDisabled>
              Solo el dueño del proyecto puede cambiarlos.
            </Disclosure>
          </div>
        </ThemePair>
      </Section>

      <Section id="disclosure-acordeon" title="Acordeón" lede="Varias secciones hermanas en un plano con borde: la cabecera encaja en el radio del grupo. Por defecto solo una abierta; `allowsMultipleExpanded` deja varias. `plain` las apila sin plano; `divided` las separa con una línea fina, para dentro de un panel o instrumento que ya tiene plano. `sidebar` son las secciones de una barra lateral, como en Finder: separadas por aire, cabecera pequeña en gris y el chevron al final, que sale en hover o con la sección cerrada; con `meta` (un conteo), el conteo va al final y cede su sitio al chevron en hover. `inset: none` quita la sangría del contenido cuando es una lista de filas con su propio relleno.">
        <ThemePair>
          <Rows>
            <div style={ancho}>
              <DisclosureGroup defaultExpandedKeys={['agentes']}>
                <Disclosure id="terminal" icon="terminal" title="Terminal" meta="zsh">
                  Fuente, tamaño y shell por defecto de las terminales nuevas.
                </Disclosure>
                <Disclosure id="agentes" icon="bot" title="Agentes" meta={<Status status="attention">2 esperan</Status>}>
                  <div style={pila}>
                    <Switch defaultSelected>Pedir permiso antes de ejecutar comandos</Switch>
                    <Switch>Dictado por voz</Switch>
                    <Button size="sm" icon="plus">Añadir agente</Button>
                  </div>
                </Disclosure>
                <Disclosure id="worktrees" icon="branch" title="Worktrees" meta="3">
                  Carpeta base y limpieza automática al cerrar una sesión.
                </Disclosure>
              </DisclosureGroup>
            </div>
            <div style={ancho}>
              <DisclosureGroup variant="plain" allowsMultipleExpanded defaultExpandedKeys={['cambios']}>
                <Disclosure id="cambios" title="Cambios sin confirmar" meta={<Badge count={14} />}>
                  14 archivos en feature/canvas respecto a main.
                </Disclosure>
                <Disclosure id="guardados" title="Cambios guardados" meta={<Badge count={2} />}>
                  2 entradas en la pila de stash.
                </Disclosure>
              </DisclosureGroup>
            </div>
            <div style={ancho}>
              <DisclosureGroup variant="divided" allowsMultipleExpanded defaultExpandedKeys={['espera']}>
                <Disclosure id="espera" icon="bell" title="Te necesitan" meta={<Badge tone="attention" count={2} />}>
                  Dos sesiones esperan tu respuesta.
                </Disclosure>
                <Disclosure id="trabajando" icon="activity" title="Trabajando" meta="3">
                  Tres sesiones en curso.
                </Disclosure>
              </DisclosureGroup>
            </div>
            <div style={ancho}>
              <DisclosureGroup variant="sidebar" allowsMultipleExpanded defaultExpandedKeys={['necesitan']}>
                <Disclosure id="necesitan" title="Te necesitan" meta={2} inset="none">
                  Dos sesiones esperan tu respuesta.
                </Disclosure>
                <Disclosure id="reposo" title="En reposo" meta={3} inset="none">
                  Tres sesiones en pausa o terminadas.
                </Disclosure>
              </DisclosureGroup>
            </div>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function DisclosureUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={estrecho}><Disclosure title="Opciones avanzadas">Puerto, proxy y certificados.</Disclosure></div>, texto: 'Detalle que casi nadie necesita: cerrado por defecto, con un título que dice qué hay dentro.' },
        { ejemplo: <div style={estrecho}><DisclosureGroup><Disclosure id="a" title="Terminal">Fuente y shell.</Disclosure><Disclosure id="b" title="Agentes">Modelo y permisos.</Disclosure></DisclosureGroup></div>, texto: 'Acordeón para secciones hermanas largas de un mismo panel de ajustes.' },
      ]}
      no={[
        { ejemplo: <div style={estrecho}><Disclosure title="Más">Eliminar worktree, cerrar sesión.</Disclosure></div>, texto: 'Esconder acciones bajo un «Más»: las acciones van en un menú, no en una sección plegable.' },
        { ejemplo: <div style={estrecho}><Disclosure title="Rama actual" defaultExpanded>feature/canvas</Disclosure></div>, texto: 'Plegar un dato de una línea que siempre hace falta: muéstralo directamente.' },
      ]}
    />
  );
}

export function DisclosureTokens() {
  return (
    <TablaTokens
      label="Tokens de Disclosure"
      filas={[
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Hover y pulsado de la cabecera.'],
        ['ink · ink-2 · ink-3 · ink-disabled', '.20 · .45 · .56 · .72', '.96 · .74 · .60 · .42', 'Título; contenido; chevron y dato; deshabilitada.'],
        ['surface · border · line', 'blanco · negro 10% · 1px', '.185 · blanco 10% · 1px', 'Plano del acordeón y línea entre secciones.'],
        ['size-row-comfortable · inset-row · gap-inline', '2,5 · 0,75 · 0,5 rem', 'igual (relleno 0,5 en compacta)', 'Altura, relleno y separación de la cabecera.'],
        ['size-row · type-micro · gap-group', '2 rem · 12/16 · 1,25 rem', 'igual', 'Variante sidebar: cabecera de sección, su conteo y aire entre secciones.'],
        ['radius-group · inset-menu · radius-control', '0,875 · 0,25 · 0,625 rem', 'igual', 'Acordeón, su relleno y la cabecera: concéntricos.'],
        ['type-control · type-body · type-support', '500 14/20 · 400 14/20 · 400 13/18', 'igual', 'Título, contenido y dato.'],
        ['duration-float · duration-exit', '280 · 140 ms', 'igual', 'Abrir y cerrar: salir es más rápido.'],
        ['duration-control · ease-out · ease-in-out', '180 ms', 'igual', 'Giro del chevron y curvas.'],
        ['focus-ring(-width)', '= tint · 2px', 'igual', 'Aro de teclado, hacia dentro.'],
      ]}
    />
  );
}
