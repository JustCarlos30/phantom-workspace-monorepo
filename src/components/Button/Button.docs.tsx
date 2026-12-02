import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from './Button';

export function ButtonSpecimen() {
  return (
    <Specimen>
      <Section id="btn-variantes" title="Variantes" lede="Cuatro, de más a menos peso. Pasa el ratón, pulsa o entra con Tab para ver cada estado.">
        <ThemePair>
          <Cases label="Variantes">
            <Case name="primary"><Button variant="primary">Nueva sesión</Button></Case>
            <Case name="secondary"><Button>Retomar</Button></Case>
            <Case name="ghost"><Button variant="ghost">Cancelar</Button></Case>
            <Case name="danger"><Button variant="danger">Eliminar</Button></Case>
          </Cases>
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
        ['sys-red · on-sys', 'vivo · casi negro', 'vivo · casi negro', 'Danger: relleno y texto.'],
        ['ink-disabled', '.72', '.42', 'Texto deshabilitado, sobre fill.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Altura por tamaño.'],
        ['inset-control · gap-inline', '1 · 0,5 rem', 'igual', 'Relleno lateral y separación con el icono.'],
        ['radius-control', '0,625 rem', 'igual', 'Radio.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición de relleno.'],
      ]}
    />
  );
}
