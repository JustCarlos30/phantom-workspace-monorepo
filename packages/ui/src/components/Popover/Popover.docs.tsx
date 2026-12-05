import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { Backdrop, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Status } from '../Status/Status';
import { Switch } from '../Switch/Switch';
import { Popover } from './Popover';
import { PopoverSurface } from './Popover.specimen';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--ph-float-offset)' };
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--ph-gap-inline)' };
const heading: CSSProperties = { font: 'var(--ph-type-control)', color: 'var(--ph-ink)' };
const support: CSSProperties = { margin: 0, font: 'var(--ph-type-support)', color: 'var(--ph-ink-2)' };

/** Detalle de una sesión: el contenido de ejemplo de la página. */
export function SessionDetail({ footer }: { footer?: ReactNode }) {
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-stack)' }}>
        <span style={heading}>Migrar colas a NATS</span>
        <p style={support}>Sesión de Claude en el worktree api-gateway. Lleva 14 min y ha tocado 6 archivos.</p>
      </div>
      <div style={row}>
        <Status status="working" live />
        <Chip icon="branch">feat/colas-nats</Chip>
        <Chip icon="bot">Opus</Chip>
      </div>
      <Switch defaultSelected>Avisarme al terminar</Switch>
      {footer}
    </>
  );
}

export function PopoverSpecimen() {
  return (
    <Specimen>
      <Section id="popover-material" title="Material" lede="Vidrio con borde fino, brillo arriba y sombra larga. Recoge el color de lo que tiene detrás; por eso solo va en lo que flota. Aquí abierto y fijo, a 6 px del control del que nace.">
        <ThemePair>
          <Backdrop>
            <div style={column}>
              <Button variant="glass" shape="pill" icon="info">Detalle de la sesión</Button>
              <PopoverSurface padded>
                <SessionDetail
                  footer={(
                    <div style={{ ...row, justifyContent: 'flex-end' }}>
                      <Button size="sm" variant="ghost">Detener</Button>
                      <Button size="sm" variant="primary">Abrir terminal</Button>
                    </div>
                  )}
                />
              </PopoverSurface>
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="popover-origen" title="Nace de su origen" lede="Ábrelos: cada uno crece desde el control que lo abre, en el lado que se le pide, y se recoloca si no cabe. Sale más rápido de lo que entra.">
        <Backdrop>
          <Popover trigger={<Button variant="glass" shape="pill" icon="info">Abajo, al inicio</Button>} aria-label="Detalle de la sesión">
            <SessionDetail />
          </Popover>
          <Popover placement="top" trigger={<Button variant="glass" shape="pill">Arriba</Button>} aria-label="Detalle de la sesión">
            <SessionDetail />
          </Popover>
          <Popover placement="right top" trigger={<IconButton variant="glass" shape="pill" icon="settings" aria-label="Ajustes de la sesión" />} aria-label="Ajustes de la sesión">
            {(close) => (
              <>
                <span style={heading}>Ajustes de la sesión</span>
                <Switch defaultSelected>Avisarme al terminar</Switch>
                <Switch>Permitir comandos sin preguntar</Switch>
                <div style={{ ...row, justifyContent: 'flex-end' }}>
                  <Button size="sm" variant="primary" onPress={close}>Listo</Button>
                </div>
              </>
            )}
          </Popover>
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function PopoverUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Button iconEnd="chevron-down" icon="info">Detalle</Button>, texto: 'Detalle o ajustes breves del objeto que tienes delante, sin cambiar de vista.' },
        { ejemplo: <PopoverSurface padded><span style={heading}>Ajustes de la sesión</span><Switch defaultSelected>Avisarme al terminar</Switch></PopoverSurface>, texto: 'Poco contenido: un título, dos o tres controles y, como mucho, una acción.' },
      ]}
      no={[
        { ejemplo: <PopoverSurface padded><span style={heading}>¿Eliminar el worktree?</span><Button size="sm" variant="danger">Eliminar</Button></PopoverSurface>, texto: 'Una confirmación destructiva: se cierra con un clic fuera. Eso es un diálogo.' },
        { ejemplo: <PopoverSurface padded><span style={heading}>Retomar</span><span style={heading}>Duplicar</span><span style={heading}>Archivar</span></PopoverSurface>, texto: 'Una lista de acciones montada a mano: para eso está Menu, con su teclado.' },
      ]}
    />
  );
}

export function PopoverTokens() {
  return (
    <TablaTokens
      label="Tokens de Popover"
      filas={[
        ['glass-bg', 'blanco 46%', 'gris .24 al 34%', 'Material de la superficie.'],
        ['glass-blur · glass-saturate', '32px · 1,7', 'igual', 'Desenfoque y saturación de lo de detrás.'],
        ['glass-highlight', 'brillo 70%', 'brillo 14%', 'Línea de luz en el canto superior.'],
        ['shadow-float', 'larga 16% + contacto 10%', 'larga 50% + contacto 40%', 'Sombra del plano flotante.'],
        ['border · line', 'negro 10% · 1px', 'blanco 10% · 1px', 'Borde fino del vidrio.'],
        ['bg-elevated', '1', '.23', 'Respaldo opaco si no hay backdrop-filter.'],
        ['radius-group', '0,875 rem', 'igual', 'Radio de la superficie.'],
        ['inset-group · gap-related', '1 · 0,75 rem', 'igual', 'Relleno y separación del contenido.'],
        ['width-popover', '21 rem', 'igual', 'Ancho máximo del contenido.'],
        ['float-offset', '6px', 'igual', 'Distancia al control del que nace.'],
        ['duration-float · ease-spring · scale-in', '280 ms · un rebote · .92', 'igual', 'Entrada desde el origen.'],
        ['duration-exit · ease-in-out · scale-out', '140 ms · .96', 'igual', 'Salida, más rápida.'],
      ]}
    />
  );
}
