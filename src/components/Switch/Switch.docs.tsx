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
        ['border-strong · ink-3', 'negro 20% · .56', 'blanco 18% · .60', 'Pista apagada, en reposo y hover.'],
        ['tint', '= color del proyecto', 'igual', 'Pista encendida.'],
        ['on-tint', '= surface', '= canvas', 'Pulgar.'],
        ['space-24 · space-20 · space-16 · space-4', '1,5 · 1,25 · 1 · 0,25 rem', 'igual', 'Pista 44×24, recorrido, pulgar y margen.'],
        ['disabled-opacity', '.45', '.45', 'Deshabilitado.'],
        ['focus-ring', '= tint', '= tint', 'Aro de teclado sobre la pista.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Recorrido del pulgar.'],
      ]}
    />
  );
}
