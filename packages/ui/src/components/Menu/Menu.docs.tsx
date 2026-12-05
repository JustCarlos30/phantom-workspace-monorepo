import type { CSSProperties } from 'react';
import { Button } from '../Button/Button';
import { Backdrop, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { PopoverSurface } from '../Popover/Popover.specimen';
import { Menu, type MenuEntry } from './Menu';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--ph-float-offset)' };

/** Acciones de una sesión: el menú de ejemplo de la página. */
export const SESSION_ITEMS: MenuEntry[] = [
  { id: 'resume', label: 'Retomar', icon: 'play', shortcut: '⌘↵' },
  { id: 'terminal', label: 'Abrir terminal', icon: 'terminal', shortcut: '⌘T' },
  { id: 'copy', label: 'Copiar ruta del worktree', icon: 'copy', shortcut: '⇧⌘C' },
  {
    id: 'rama',
    title: 'Rama feat/colas-nats',
    items: [
      { id: 'branch', label: 'Cambiar de rama', icon: 'branch' },
      { id: 'pull', label: 'Traer cambios', icon: 'download' },
      { id: 'push', label: 'Publicar rama', icon: 'external', isDisabled: true },
    ],
  },
  { id: 'sep', separator: true },
  { id: 'delete', label: 'Eliminar worktree', icon: 'trash', shortcut: '⌘⌫', tone: 'danger' },
];

const ORDER_ITEMS: MenuEntry[] = [
  { id: 'recent', label: 'Actividad reciente' },
  { id: 'name', label: 'Nombre' },
  { id: 'branch', label: 'Rama' },
];

export function MenuSpecimen() {
  return (
    <Specimen>
      <Section id="menu-anatomia" title="Anatomía" lede="Icono, verbo y atajo en mono a la derecha. Las secciones llevan título; lo deshabilitado conserva su sitio; lo que destruye va al final, separado, con la palabra en rojo y el fondo neutro.">
        <ThemePair>
          <Backdrop>
            <div style={column}>
              <Button variant="glass" shape="pill" iconEnd="chevron-down">api-gateway</Button>
              <PopoverSurface>
                <Menu aria-label="Acciones de la sesión" items={SESSION_ITEMS} />
              </PopoverSurface>
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="menu-seleccion" title="Selección" lede="Con selección, el elegido lleva un check delante en el tinte del proyecto y todos reservan su hueco para que los textos queden alineados. Puede elegirse uno (single) o varios (multiple).">
        <ThemePair>
          <Backdrop>
            <PopoverSurface>
              <Menu aria-label="Ordenar sesiones" selectionMode="single" defaultSelectedKeys={['recent']}>
                <Menu.Section title="Ordenar por">
                  <Menu.Item id="recent">Actividad reciente</Menu.Item>
                  <Menu.Item id="name">Nombre</Menu.Item>
                  <Menu.Item id="branch">Rama</Menu.Item>
                </Menu.Section>
              </Menu>
            </PopoverSurface>
            <PopoverSurface>
              <Menu aria-label="Qué se muestra" selectionMode="multiple" defaultSelectedKeys={['paused', 'done']}>
                <Menu.Section title="Mostrar">
                  <Menu.Item id="paused">Sesiones en pausa</Menu.Item>
                  <Menu.Item id="done">Tareas terminadas</Menu.Item>
                  <Menu.Item id="cancelled">Tareas canceladas</Menu.Item>
                </Menu.Section>
              </Menu>
            </PopoverSurface>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="menu-vivo" title="Nace de su control" lede="Ábrelos con ratón o teclado: crecen desde el control, las flechas recorren los ítems y escribir salta al que empieza por esa letra.">
        <Backdrop>
          <Menu trigger={<Button variant="glass" shape="pill" iconEnd="chevron-down">api-gateway</Button>} items={SESSION_ITEMS} aria-label="Acciones de la sesión" />
          <Menu
            trigger={<Button variant="glass" shape="pill" iconEnd="chevron-down">Ordenar</Button>}
            items={ORDER_ITEMS}
            aria-label="Ordenar sesiones"
            selectionMode="single"
            defaultSelectedKeys={['recent']}
          />
          <Menu
            placement="bottom end"
            trigger={<IconButton variant="glass" shape="pill" icon="more" aria-label="Más acciones" />}
            aria-label="Más acciones"
          >
            <Menu.Item id="copy" icon="copy">Copiar enlace a la sesión</Menu.Item>
            <Menu.Item id="settings" icon="settings" shortcut="⌘,">Ajustes</Menu.Item>
            <Menu.Separator />
            <Menu.Item id="stop" icon="stop" tone="danger">Detener agente</Menu.Item>
          </Menu>
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function MenuUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <PopoverSurface>
              <Menu aria-label="Acciones" items={[{ id: 'resume', label: 'Retomar', icon: 'play' }, { id: 'sep', separator: true }, { id: 'delete', label: 'Eliminar worktree', icon: 'trash', tone: 'danger' }]} />
            </PopoverSurface>
          ),
          texto: 'Verbos que dicen qué pasa; lo destructivo al final, separado y en rojo solo la palabra.',
        },
        { ejemplo: <IconButton icon="more" aria-label="Más acciones" />, texto: 'Las acciones secundarias de una fila tras un botón «más», no todas a la vista.' },
      ]}
      no={[
        {
          ejemplo: (
            <PopoverSurface>
              <Menu aria-label="Acciones" items={[{ id: 'a', label: 'Eliminar worktree', icon: 'trash', tone: 'danger' }, { id: 'b', label: 'Detener agente', icon: 'stop', tone: 'danger' }, { id: 'c', label: 'Descartar cambios', icon: 'x', tone: 'danger' }]} />
            </PopoverSurface>
          ),
          texto: 'Rojo en casi todo: deja de señalar cuál es la acción que no se puede deshacer.',
        },
        {
          ejemplo: (
            <PopoverSurface>
              <Menu aria-label="Rama" items={[{ id: 'a', label: 'main' }, { id: 'b', label: 'feat/colas-nats' }]} />
            </PopoverSurface>
          ),
          texto: 'Elegir un valor de un campo de formulario: eso es un Select, que enseña lo elegido.',
        },
      ]}
    />
  );
}

export function MenuTokens() {
  return (
    <TablaTokens
      label="Tokens de Menu"
      filas={[
        ['glass-bg · glass-blur · shadow-float', 'blanco 46% · 32px', 'gris 34% · 32px', 'La superficie es la de Popover.'],
        ['radius-group · inset-menu', '0,875 · 0,25 rem', 'igual', 'Radio y relleno del menú; el ítem sale de restarlos (0,625 rem).'],
        ['width-menu', '12 rem', 'igual', 'Ancho mínimo del menú.'],
        ['size-row', '2 rem (compacta 1,75)', 'igual', 'Altura de ítem y de título de sección.'],
        ['inset-row · gap-inline', '0,75 · 0,5 rem', 'igual', 'Relleno lateral del ítem y separación con el icono.'],
        ['gap-stack', '0,125 rem', 'igual', 'Separación entre ítems.'],
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Ítem bajo el cursor o con foco; pulsado.'],
        ['ink · ink-3 · ink-disabled', '.2 · .56 · .72', '.96 · .6 · .42', 'Texto, atajo (un `Kbd` sin relieve) y título de sección, deshabilitado.'],
        ['danger', '= sys-red-text', 'igual', 'Palabra e icono del ítem destructivo.'],
        ['tint', '= color del proyecto', 'igual', 'Check del ítem elegido.'],
        ['border · line', 'negro 10% · 1px', 'blanco 10% · 1px', 'Separador.'],
        ['type-control · type-code · type-micro', '14/500 · mono 13 · 12/500', 'igual', 'Ítem, atajo y título de sección.'],
        ['float-offset · duration-float · duration-exit', '6px · 280 · 140 ms', 'igual', 'Distancia al control, entrada y salida.'],
      ]}
    />
  );
}
