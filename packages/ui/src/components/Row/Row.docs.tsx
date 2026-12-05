import { Badge } from '../Badge/Badge';
import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Row, RowItem, RowList, RowSection } from './Row';

const pila = { display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-stack)' } as const;
const etiqueta = { color: 'var(--ph-ink-2)', font: 'var(--ph-type-micro)', letterSpacing: 'var(--ph-tracking-micro)' } as const;
const barra = {
  boxSizing: 'border-box',
  padding: 'var(--ph-inset-menu)',
  border: '1px solid var(--ph-border)',
  borderRadius: 'var(--ph-radius-group)',
  background: 'var(--ph-surface)',
} as const;

const acciones = (
  <>
    <IconButton icon="copy" size="sm" aria-label="Duplicar sesión" />
    <IconButton icon="more" size="sm" aria-label="Más acciones" />
  </>
);

export function RowSpecimen() {
  return (
    <Specimen>
      <Section id="row-barra" title="Barra lateral" lede="RowList: una lista con flechas y una sola fila seleccionada. El estado va en el punto, el dato a la derecha y la selección es un relleno en el color del proyecto, sin borde.">
        <ThemePair>
          <div style={barra}>
            <RowList aria-label="Sesiones del proyecto" defaultSelectedKeys={['tabs']} disabledKeys={['old']}>
              <RowSection title="Hoy">
                <RowItem id="cold" status="attention" meta="2 min" actions={acciones}>Arreglar el arranque en frío</RowItem>
                <RowItem id="tabs" status="working" live meta="12 min" actions={acciones}>Primitivas de estructura y apoyo</RowItem>
                <RowItem id="docs" status="done" meta="1 h" actions={acciones}>Rehacer la página de Foundations</RowItem>
                <RowItem id="err" status="error" meta="3 h" actions={acciones}>Build de Docker en CI</RowItem>
              </RowSection>
              <RowSection title="Esta semana">
                <RowItem id="sql" status="paused" meta="lun">Migrar el almacenamiento de sesiones a SQLite</RowItem>
                <RowItem id="old" icon="lock" meta="archivada">Prototipo de lienzo</RowItem>
              </RowSection>
            </RowList>
          </div>
        </ThemePair>
      </Section>

      <Section id="row-partes" title="Partes y estados" lede="Icono o punto, texto que se corta con elipsis, dato a la derecha y acciones que ocupan el sitio del dato al pasar el puntero o llegar con el teclado.">
        <ThemePair>
          <Rows>
            <div style={pila}>
              <span style={etiqueta}>Reposo · seleccionada · deshabilitada</span>
              <Row icon="terminal" meta="⌘1">zsh — phantom-workspace</Row>
              <Row icon="terminal" meta="⌘2" defaultSelected>npm run storybook</Row>
              <Row icon="terminal" meta="⌘3" isDisabled>Terminal cerrada</Row>
            </div>
            <div style={pila}>
              <span style={etiqueta}>Partes</span>
              <Row icon="branch" meta={<Badge count={14} />}>feature/canvas</Row>
              <Row icon="bot" meta="Fable 5.2" actions={acciones}>Agente de revisión</Row>
              <Row icon="folder" meta="ayer">worktrees/04711ac8-e278-4640-8a16-9ba9883a1df2/8a588e2d</Row>
            </div>
            <div style={pila}>
              <span style={etiqueta}>size comfortable</span>
              <Row size="comfortable" status="working" live meta="12 min">Primitivas de estructura y apoyo</Row>
              <Row size="comfortable" status="attention" meta="2 min" defaultSelected>Arreglar el arranque en frío</Row>
            </div>
            <div style={pila}>
              <span style={etiqueta}>Estado en el icono</span>
              <Row size="comfortable" icon="claude" status="working" live>Barra lateral con primitivas</Row>
              <Row size="comfortable" icon="claude" status="attention">Migrar tokens de V3</Row>
              <Row size="comfortable" icon="codex" status="error" defaultSelected>PTY resize en Wayland</Row>
              <Row size="comfortable" icon="terminal" status="paused">Servidor de desarrollo</Row>
            </div>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="row-multiple" title="Selección múltiple" lede="Con selectionMode multiple cada fila se marca por separado; las flechas mueven el foco y Espacio selecciona.">
        <ThemePair>
          <div style={barra}>
            <RowList aria-label="Worktrees que limpiar" selectionMode="multiple" defaultSelectedKeys={['a', 'c']}>
              <RowItem id="a" icon="branch" meta="14 archivos">feature/canvas</RowItem>
              <RowItem id="b" icon="branch" meta="2 archivos">fix/cold-start</RowItem>
              <RowItem id="c" icon="branch" meta="sin cambios">chore/tokens</RowItem>
            </RowList>
          </div>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function RowUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={{ width: '100%' }}><Row status="attention" meta="2 min">Arreglar el arranque en frío</Row></div>, texto: 'El estado en el punto y el dato en gris a la derecha; la fila sigue neutra.' },
        { ejemplo: <div style={{ width: '100%' }}><Row icon="branch" defaultSelected meta={<Badge count={14} />}>feature/canvas</Row></div>, texto: 'Seleccionada: relleno de selección, sin borde ni barra lateral.' },
      ]}
      no={[
        { ejemplo: <div style={{ width: '100%' }}><Row icon="warning" style={{ background: 'var(--ph-sys-red-soft)' }}>Build de Docker en CI</Row></div>, texto: 'Pintar la fila entera del color del estado.' },
        { ejemplo: <div style={{ width: '100%' }}><Row icon="terminal" meta="creada el 2 de diciembre a las 14:32 por el agente">zsh</Row></div>, texto: 'Un dato largo a la derecha: se come el texto, que es lo que identifica la fila.' },
      ]}
    />
  );
}

export function RowTokens() {
  return (
    <TablaTokens
      label="Tokens de Row"
      filas={[
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Hover y pulsado.'],
        ['selection', '= tint-soft', 'igual', 'Seleccionada, sin borde.'],
        ['tint', '= color del proyecto', 'igual', 'Icono de la fila seleccionada.'],
        ['attention · sys-red · space-6', 'amarillo · rojo · 0,375 rem', 'igual', 'Marca de estado en la esquina del icono.'],
        ['duration-pulse', '2240 ms', 'igual', 'Respiro del icono (o pulso del punto) mientras trabaja.'],
        ['ink · ink-2 · ink-3 · ink-disabled', '.20 · .45 · .56 · .72', '.96 · .74 · .60 · .42', 'Texto, icono, dato y deshabilitada.'],
        ['size-row · size-row-comfortable', '2 · 2,5 rem (compacta 1,75)', 'igual', 'Altura por tamaño y densidad.'],
        ['inset-row · gap-inline', '0,75 · 0,5 rem', 'igual', 'Relleno lateral y separación entre partes.'],
        ['gap-stack · inset-menu', '0,125 · 0,25 rem', 'igual', 'Entre filas; relleno de la lista con `inset="menu"`.'],
        ['radius-control · radius-mark', '0,625 · 0,375 rem', 'igual', 'Fila y botones de acción.'],
        ['type-control · type-support · type-micro', '500 14/20 · 400 13/18 · 500 12/16', 'igual', 'Texto, dato y título de grupo.'],
        ['focus-ring(-width)', '= tint · 2px', 'igual', 'Aro de teclado, hacia dentro.'],
        ['press-opacity · press-transform', '1 · none', 'igual', 'Lo que añade `data-press` al pulsar.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición de relleno.'],
      ]}
    />
  );
}
