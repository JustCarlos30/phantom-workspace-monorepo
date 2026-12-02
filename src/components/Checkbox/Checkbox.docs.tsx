import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Switch } from '../Switch/Switch';
import { Checkbox } from './Checkbox';

export function CheckboxSpecimen() {
  return (
    <Specimen>
      <Section id="checkbox-estados" title="Estados" lede="Sin marcar es un hueco con canto; marcada se rellena con el tinte del proyecto y gana relieve. La marca entra con una escala breve.">
        <ThemePair>
          <Rows>
            <Cases label="Estados de la casilla">
              <Case name="sin marcar"><Checkbox aria-label="Sin marcar" /></Case>
              <Case name="defaultSelected"><Checkbox aria-label="Marcada" defaultSelected /></Case>
              <Case name="isIndeterminate"><Checkbox aria-label="Indeterminada" isIndeterminate /></Case>
              <Case name="isInvalid"><Checkbox aria-label="Inválida" isInvalid /></Case>
              <Case name="isDisabled"><Checkbox aria-label="Deshabilitada" isDisabled /></Case>
              <Case name="isDisabled · marcada"><Checkbox aria-label="Deshabilitada y marcada" isDisabled defaultSelected /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="checkbox-etiqueta" title="Etiqueta y descripción" lede="La etiqueta dice qué se elige; la descripción, qué pasa si se elige. La caja se alinea con la primera línea.">
        <ThemePair>
          <Rows>
            <Checkbox defaultSelected>Crear worktree para la sesión</Checkbox>
            <Checkbox description="La sesión trabaja en una copia aislada de la rama y no toca tu checkout.">Aislar en un worktree nuevo</Checkbox>
            <Checkbox isIndeterminate description="3 de 8 sesiones seleccionadas.">Todas las sesiones</Checkbox>
            <Checkbox isInvalid description="Marca la casilla para poder eliminar.">Confirmo que se borra la rama remota</Checkbox>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function CheckboxUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Checkbox defaultSelected>Instalar dependencias al crear el worktree</Checkbox>, texto: 'Una opción de un formulario que vale al confirmar.' },
        { ejemplo: <Checkbox isIndeterminate>Todas las sesiones</Checkbox>, texto: 'Indeterminado para la casilla que resume una lista marcada a medias.' },
      ]}
      no={[
        { ejemplo: <Checkbox defaultSelected>Dictado por voz</Checkbox>, texto: 'Un ajuste que se aplica al momento: eso es un interruptor.' },
        { ejemplo: <><Checkbox defaultSelected>Tema oscuro</Checkbox> <Checkbox>Tema claro</Checkbox></>, texto: 'Opciones que se excluyen entre sí: eso es un grupo de radio.' },
        { ejemplo: <Switch>Acepto borrar la rama</Switch>, texto: 'Un interruptor para confirmar algo que solo vale al enviar.' },
      ]}
    />
  );
}

export function CheckboxTokens() {
  return (
    <TablaTokens
      label="Tokens de Checkbox"
      filas={[
        ['well · well-shadow · border-strong · line', '.975 · sombra interior · negro 20% · 1px', '.145 · sombra interior · blanco 18% · 1px', 'Caja sin marcar: hueco hundido con canto.'],
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Hover y pulsado de la caja sin marcar.'],
        ['control-on · control-on-hover', '= tint · tint 88% + tinta', '= tint al 76% sobre negro · 88% + tinta', 'Caja marcada o indeterminada, en reposo y al pasar.'],
        ['thumb', 'blanco', 'igual', 'La marca: siempre blanca.'],
        ['action-highlight · control-shadow · control-sheen', 'brillo 20% · sombra 14%', 'canto inferior · sombra 45%', 'Relieve de la caja marcada; se aplana al pulsar.'],
        ['danger', '= sys-red-text', 'igual', 'Canto de la caja inválida.'],
        ['radius-mark', '0,375 rem', 'igual', 'Radio de la caja.'],
        ['size-mark', '1,125 rem', 'igual', 'Lado de la caja.'],
        ['size-row · gap-related · gap-stack', '2 · 0,75 · 0,125 rem', '1,75 · 0,5 rem en compacta', 'Alto mínimo, separación con la etiqueta y entre etiqueta y descripción.'],
        ['type-control · type-support · ink-2', '—', '—', 'Etiqueta y descripción.'],
        ['disabled-opacity', '.45', '.45', 'Deshabilitada.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado sobre la caja.'],
        ['duration-float · ease-spring · duration-exit', '280 · 140 ms', 'igual', 'La marca entra con rebote y sale más rápido.'],
      ]}
    />
  );
}
