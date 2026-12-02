import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Radio, RadioGroup } from './RadioGroup';

export function RadioGroupSpecimen() {
  return (
    <Specimen>
      <Section id="radio-orientacion" title="Orientación" lede="Vertical por defecto: una opción por fila, fácil de recorrer. Horizontal solo para dos o tres opciones cortas.">
        <ThemePair>
          <Rows>
            <RadioGroup label="Dónde trabaja la sesión" defaultValue="worktree">
              <Radio value="worktree">Worktree nuevo</Radio>
              <Radio value="rama">Rama actual</Radio>
              <Radio value="contenedor">Contenedor aislado</Radio>
            </RadioGroup>
            <RadioGroup label="Densidad" orientation="horizontal" defaultValue="holgada">
              <Radio value="holgada">Holgada</Radio>
              <Radio value="compacta">Compacta</Radio>
            </RadioGroup>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="radio-descripcion" title="Descripción por opción" lede="Cuando la etiqueta no basta, cada opción explica su consecuencia. El círculo se alinea con la primera línea.">
        <ThemePair>
          <RadioGroup label="Permisos del agente" description="Se aplica a esta sesión; el proyecto conserva su valor." defaultValue="preguntar">
            <Radio value="preguntar" description="Pide confirmación antes de editar archivos o lanzar comandos.">Preguntar siempre</Radio>
            <Radio value="editar" description="Edita sin preguntar; los comandos siguen pidiendo permiso.">Aceptar ediciones</Radio>
            <Radio value="plan" description="Solo lee y propone; no cambia nada.">Solo plan</Radio>
          </RadioGroup>
        </ThemePair>
      </Section>

      <Section id="radio-estados" title="Estados" lede="Inválido marca el canto en rojo hasta que se elige. Se deshabilita el grupo entero o una sola opción.">
        <ThemePair>
          <Rows>
            <RadioGroup label="Modelo · isInvalid" isInvalid description="Elige un modelo para lanzar el agente.">
              <Radio value="opus">Opus</Radio>
              <Radio value="sonnet">Sonnet</Radio>
            </RadioGroup>
            <RadioGroup label="Modelo · isDisabled" isDisabled defaultValue="opus" orientation="horizontal">
              <Radio value="opus">Opus</Radio>
              <Radio value="sonnet">Sonnet</Radio>
            </RadioGroup>
            <RadioGroup label="Terminal · una opción deshabilitada" defaultValue="zsh" orientation="horizontal">
              <Radio value="zsh">zsh</Radio>
              <Radio value="bash">bash</Radio>
              <Radio value="fish" isDisabled>fish</Radio>
            </RadioGroup>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function RadioGroupUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <RadioGroup label="Al cerrar la sesión" defaultValue="conservar">
              <Radio value="conservar">Conservar el worktree</Radio>
              <Radio value="borrar">Borrar el worktree</Radio>
            </RadioGroup>
          ),
          texto: 'De dos a cinco opciones que se excluyen y conviene comparar a la vista.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <RadioGroup aria-label="Dictado" defaultValue="si" orientation="horizontal">
              <Radio value="si">Dictado activado</Radio>
              <Radio value="no">Dictado desactivado</Radio>
            </RadioGroup>
          ),
          texto: 'Un sí o no: eso es un interruptor o una casilla.',
        },
        {
          ejemplo: (
            <RadioGroup aria-label="Vista" defaultValue="lista" orientation="horizontal">
              <Radio value="lista">Lista</Radio>
              <Radio value="tablero">Tablero</Radio>
              <Radio value="lienzo">Lienzo</Radio>
            </RadioGroup>
          ),
          texto: 'Cambiar de vista en una barra: eso es un control segmentado.',
        },
      ]}
    />
  );
}

export function RadioGroupTokens() {
  return (
    <TablaTokens
      label="Tokens de RadioGroup"
      filas={[
        ['well · well-shadow · border-strong · line', '.975 · sombra interior · negro 20% · 1px', '.145 · sombra interior · blanco 18% · 1px', 'Círculo sin elegir: hueco hundido con canto.'],
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Hover y pulsado del círculo sin elegir.'],
        ['control-on · control-on-hover', '= tint · tint 88% + tinta', '= tint al 76% sobre negro · 88% + tinta', 'Círculo elegido, en reposo y al pasar.'],
        ['thumb · thumb-shadow', 'blanco + sombra', 'igual', 'El punto: siempre blanco.'],
        ['action-highlight · control-shadow · control-sheen', 'brillo 20% · sombra 14%', 'canto inferior · sombra 45%', 'Relieve del círculo elegido.'],
        ['danger', '= sys-red-text', 'igual', 'Canto del círculo inválido.'],
        ['size-mark · space-8', '1,125 · 0,5 rem', 'igual', 'Diámetro del círculo y del punto.'],
        ['size-row · gap-related · gap-stack · gap-group', '2 · 0,75 · 0,125 · 1,25 rem', '1,75 · 0,5 rem en compacta', 'Alto de opción, separación con la etiqueta, entre filas y entre opciones en horizontal.'],
        ['type-micro · type-control · type-support · ink-2', '—', '—', 'Etiqueta de grupo, de opción y descripción.'],
        ['disabled-opacity', '.45', '.45', 'Grupo u opción deshabilitados.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado sobre el círculo.'],
        ['duration-float · ease-spring · duration-exit', '280 · 140 ms', 'igual', 'El punto entra con rebote y sale más rápido.'],
      ]}
    />
  );
}
