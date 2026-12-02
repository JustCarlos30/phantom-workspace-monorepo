import { Backdrop, Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from './Button';

export function ButtonSpecimen() {
  return (
    <Specimen>
      <Section id="btn-variantes" title="Variantes" lede="De más a menos peso. Lo que tiene peso lleva relieve: brillo arriba y sombra de contacto, que se aplana al pulsar.">
        <ThemePair>
          <Cases label="Variantes">
            <Case name="primary"><Button variant="primary">Nueva sesión</Button></Case>
            <Case name="secondary"><Button>Retomar</Button></Case>
            <Case name="tinted"><Button variant="tinted">Abrir en lienzo</Button></Case>
            <Case name="ghost"><Button variant="ghost">Cancelar</Button></Case>
            <Case name="danger"><Button variant="danger" icon="trash">Eliminar</Button></Case>
          </Cases>
        </ThemePair>
      </Section>

      <Section id="btn-vidrio" title="Vidrio y cápsula" lede="El vidrio es para lo que flota sobre contenido: barras, dock, controles encima del lienzo. La cápsula es su forma habitual.">
        <ThemePair>
          <Backdrop>
            <Button variant="glass" shape="pill" icon="play">Retomar</Button>
            <Button variant="glass" shape="pill" iconEnd="chevron-down">main</Button>
            <Button variant="glass">Rectangular</Button>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="btn-tamanos" title="Tamaños e iconos" lede="Tres alturas de control. El icono va antes del texto; después, solo para indicar que abre algo.">
        <ThemePair>
          <Rows>
            <Cases label="Tamaños">
              <Case name="sm"><Button size="sm">Retomar</Button></Case>
              <Case name="md"><Button>Retomar</Button></Case>
              <Case name="lg"><Button size="lg">Retomar</Button></Case>
            </Cases>
            <Cases label="Iconos">
              <Case name="icon"><Button variant="primary" icon="plus">Nueva sesión</Button></Case>
              <Case name="iconEnd"><Button iconEnd="chevron-down">main</Button></Case>
              <Case name="shape pill"><Button variant="primary" shape="pill" icon="sparkles">Preguntar</Button></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="btn-estados" title="Estados" lede="Deshabilitado pierde el relleno propio y la tinta. Pendiente cambia el icono por un giro y no deja pulsar dos veces.">
        <ThemePair>
          <Cases label="Estados">
            <Case name="isDisabled"><Button variant="primary" isDisabled>Nueva sesión</Button></Case>
            <Case name="isDisabled · ghost"><Button variant="ghost" isDisabled>Cancelar</Button></Case>
            <Case name="isPending"><Button variant="primary" isPending>Creando</Button></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function ButtonUso() {
  return (
    <Uso
      si={[
        { ejemplo: <><Button variant="ghost">Cancelar</Button> <Button variant="primary">Crear</Button></>, texto: 'Un solo primario por vista; lo demás, secundario o sin relleno.' },
        { ejemplo: <Button variant="danger" icon="trash">Eliminar worktree</Button>, texto: 'Rojo solo cuando la acción destruye algo, y con el verbo que lo dice.' },
      ]}
      no={[
        { ejemplo: <><Button variant="primary">Guardar</Button> <Button variant="primary">Publicar</Button></>, texto: 'Dos primarios juntos: ninguno es el principal.' },
        { ejemplo: <Button variant="danger">Aceptar</Button>, texto: 'Rojo para llamar la atención sobre una acción que no destruye nada.' },
        { ejemplo: <Button variant="glass">Guardar</Button>, texto: 'Vidrio dentro de un panel opaco: sin nada detrás no es vidrio, es un gris.' },
      ]}
    />
  );
}

export function ButtonTokens() {
  return (
    <TablaTokens
      label="Tokens de Button"
      filas={[
        ['action · action-hover · on-action', '= ink · ink-2 · surface', '= ink · ink-2 · canvas', 'Primario: relleno, hover y texto.'],
        ['fill · fill-hover · fill-press', '.925 · .90 · .875', '.26 · .30 · .235', 'Secundario; hover y pulsado del ghost.'],
        ['danger-fill(-hover) · on-danger', 'rojo .55 · blanco', 'igual', 'Danger: rojo profundo con texto blanco, 4,5:1.'],
        ['tint-soft · tint', '= color del proyecto', 'igual', 'Tinted: relleno y texto.'],
        ['glass-bg · glass-blur · glass-highlight', 'blanco 46% · 32px', 'gris 34% · 32px', 'Glass: material de lo que flota.'],
        ['control-highlight · control-edge · control-shadow', 'brillo 60% · canto 6% · sombra 14%', 'brillo 9% · canto 5% · sombra 45%', 'Relieve: brillo superior, canto y sombra de contacto.'],
        ['control-sheen', 'degradado blanco 10% → 0', 'igual', 'Brillo vertical de primario y danger.'],
        ['ink-disabled', '.72', '.42', 'Texto deshabilitado, sobre fill.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Altura por tamaño.'],
        ['inset-control · gap-inline', '1 · 0,5 rem', 'igual', 'Relleno lateral y separación con el icono.'],
        ['radius-control · radius-pill', '0,625 rem · cápsula', 'igual', 'Radio según `shape`.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición de relleno.'],
      ]}
    />
  );
}
