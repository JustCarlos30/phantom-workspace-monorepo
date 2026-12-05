import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from '../Button/Button';
import { ToggleButton } from './ToggleButton';

export function ToggleButtonSpecimen() {
  return (
    <Specimen>
      <Section id="toggle-variantes" title="Variantes y selección" lede="Sin seleccionar es un botón secundario o sin relleno. Seleccionado queda pulsado: toma el tinte del proyecto y pierde el brillo superior.">
        <ThemePair>
          <Rows>
            <Cases label="Secondary">
              <Case name="secondary"><ToggleButton icon="bot">Con agente</ToggleButton></Case>
              <Case name="secondary · seleccionado"><ToggleButton icon="bot" defaultSelected>Con agente</ToggleButton></Case>
            </Cases>
            <Cases label="Ghost">
              <Case name="ghost"><ToggleButton variant="ghost" icon="eye">Vista previa</ToggleButton></Case>
              <Case name="ghost · seleccionado"><ToggleButton variant="ghost" icon="eye" defaultSelected>Vista previa</ToggleButton></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="toggle-tamanos" title="Tamaños y solo icono" lede="Las tres alturas de control. Solo icono es cuadrado y lleva siempre nombre accesible: es la forma habitual en barras de herramientas.">
        <ThemePair>
          <Rows>
            <Cases label="Tamaños">
              <Case name="sm"><ToggleButton size="sm" defaultSelected>Solo activas</ToggleButton></Case>
              <Case name="md"><ToggleButton defaultSelected>Solo activas</ToggleButton></Case>
              <Case name="lg"><ToggleButton size="lg" defaultSelected>Solo activas</ToggleButton></Case>
            </Cases>
            <Cases label="Solo icono">
              <Case name="sm"><ToggleButton variant="ghost" size="sm" icon="sidebar" aria-label="Barra lateral" defaultSelected /></Case>
              <Case name="md"><ToggleButton variant="ghost" icon="terminal" aria-label="Terminal" defaultSelected /></Case>
              <Case name="md · apagado"><ToggleButton variant="ghost" icon="bell" aria-label="Avisos" /></Case>
              <Case name="lg"><ToggleButton size="lg" icon="lock" aria-label="Bloquear worktree" /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="toggle-estados" title="Estados" lede="Deshabilitado pierde relleno y tinta; si estaba seleccionado conserva el tinte, atenuado, para que el estado siga leyéndose.">
        <ThemePair>
          <Cases label="Estados">
            <Case name="isDisabled"><ToggleButton isDisabled>Solo activas</ToggleButton></Case>
            <Case name="isDisabled · seleccionado"><ToggleButton isDisabled defaultSelected>Solo activas</ToggleButton></Case>
            <Case name="isDisabled · ghost"><ToggleButton variant="ghost" icon="eye" isDisabled>Vista previa</ToggleButton></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function ToggleButtonUso() {
  return (
    <Uso
      si={[
        { ejemplo: <><ToggleButton size="sm" icon="bot" defaultSelected>Con agente</ToggleButton> <ToggleButton size="sm" icon="branch">Mi rama</ToggleButton> <ToggleButton size="sm" icon="warning">Con errores</ToggleButton></>, texto: 'Filtros independientes: cada uno se enciende o apaga sin afectar a los demás.' },
        { ejemplo: <><ToggleButton variant="ghost" icon="sidebar" aria-label="Barra lateral" defaultSelected /> <ToggleButton variant="ghost" icon="terminal" aria-label="Terminal" /></>, texto: 'Paneles que se muestran u ocultan desde una barra, con solo icono y nombre accesible.' },
      ]}
      no={[
        { ejemplo: <><ToggleButton defaultSelected>Lista</ToggleButton> <ToggleButton>Tablero</ToggleButton></>, texto: 'Opciones que se excluyen: eso es un control segmentado.' },
        { ejemplo: <ToggleButton icon="play">Retomar sesión</ToggleButton>, texto: 'Una acción que ocurre una vez y no deja estado: eso es un botón.' },
        { ejemplo: <><ToggleButton defaultSelected>Guardar al salir</ToggleButton> <Button variant="primary">Aceptar</Button></>, texto: 'Un ajuste de formulario: eso es una casilla o un interruptor, con su etiqueta.' },
      ]}
    />
  );
}

export function ToggleButtonTokens() {
  return (
    <TablaTokens
      label="Tokens de ToggleButton"
      filas={[
        ['fill · fill-hover · fill-press', '.925 · .90 · .875', '.26 · .30 · .235', 'Sin seleccionar: relleno de secondary; hover y pulsado de ghost.'],
        ['selection · tint', '= tint-soft · color del proyecto', 'igual', 'Seleccionado: relleno y texto.'],
        ['ink · ink-2', '.20 · .45', '.96 · .74', 'Texto de secondary y de ghost en reposo.'],
        ['control-highlight · control-edge', 'brillo 60% · canto 6%', 'brillo 9% · canto 5%', 'Relieve en reposo; seleccionado y pulsado se quedan solo con el canto.'],
        ['ink-disabled · disabled-opacity', '.72 · .45', '.42 · .45', 'Deshabilitado: tinta apagada; si además está seleccionado, conserva el tinte con opacidad.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', '2 · 1,75 · 2,75 rem en compacta', 'Altura por tamaño; también el ancho en solo icono.'],
        ['inset-control · gap-inline', '1 · 0,5 rem', 'igual', 'Relleno lateral y separación con el icono.'],
        ['radius-control', '0,625 rem', 'igual', 'Radio.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición de relleno y color.'],
      ]}
    />
  );
}
