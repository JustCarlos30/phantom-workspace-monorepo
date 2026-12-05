import { Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from '../Button/Button';
import { Switch } from './Switch';

export function SwitchSpecimen() {
  return (
    <Specimen>
      <Section id="switch-estados" title="Estados" lede="Apagado es neutro; encendido toma el tinte del proyecto. Pulsa y mantén para ver el pulgar alargarse.">
        <ThemePair>
          <Cases label="Estados del interruptor">
            <Case name="apagado"><Switch aria-label="Apagado" /></Case>
            <Case name="defaultSelected"><Switch aria-label="Encendido" defaultSelected /></Case>
            <Case name="isDisabled"><Switch aria-label="Deshabilitado" isDisabled /></Case>
            <Case name="isDisabled · encendido"><Switch aria-label="Encendido y deshabilitado" isDisabled defaultSelected /></Case>
            <Case name="con etiqueta"><Switch defaultSelected>Dictado por voz</Switch></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SwitchUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Switch defaultSelected>Mostrar tareas canceladas</Switch>, texto: 'Un ajuste que se aplica al momento, con la etiqueta que dice qué enciende.' },
      ]}
      no={[
        { ejemplo: <><Switch>Acepto las condiciones</Switch> <Button variant="primary">Guardar</Button></>, texto: 'Algo que solo vale al guardar un formulario: eso es una casilla.' },
        { ejemplo: <Switch defaultSelected>No ocultar el panel</Switch>, texto: 'Etiqueta en negativo: encendido deja de entenderse.' },
      ]}
    />
  );
}

export function SwitchTokens() {
  return (
    <TablaTokens
      label="Tokens de Switch"
      filas={[
        ['fill-hover · border-strong', '.90 · negro 20%', '.30 · blanco 18%', 'Pista apagada, en reposo y hover.'],
        ['control-on · control-on-hover', '= tint · tint 88% + tinta', '= tint al 76% sobre negro · 88% + tinta', 'Pista encendida, en reposo y al pasar: el color del proyecto con cuerpo para el pulgar blanco.'],
        ['thumb · thumb-shadow', 'blanco + sombra', 'igual', 'Pulgar: siempre blanco, con sombra propia.'],
        ['space-24 · space-20 · space-16 · space-4', '1,5 · 1,25 · 1 · 0,25 rem', 'igual', 'Pista 44×24, pulgar de 20 y su recorrido.'],
        ['disabled-opacity', '.45', '.45', 'Deshabilitado.'],
        ['focus-ring', '= tint', '= tint', 'Aro de teclado sobre la pista.'],
        ['duration-float · ease-spring', '280 ms', 'igual', 'Recorrido del pulgar, con un rebote leve.'],
      ]}
    />
  );
}
