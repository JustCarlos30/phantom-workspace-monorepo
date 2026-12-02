import type { ReactNode } from 'react';
import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Slider } from './Slider';

/** Ancho de ejemplo: el deslizador ocupa el ancho que le da su contenedor. */
function Ancho({ children }: { children: ReactNode }) {
  return <div style={{ width: '100%', maxWidth: 320 }}>{children}</div>;
}

export function SliderSpecimen() {
  return (
    <Specimen>
      <Section id="slider-anatomia" title="Etiqueta y valor" lede="Raíl hundido, tramo lleno en el tinte del proyecto y pulgar blanco. La etiqueta y el valor son opcionales; sin etiqueta visible hace falta un nombre accesible.">
        <ThemePair>
          <Ancho>
            <Rows>
              <Slider label="Tamaño de fuente de la terminal" minValue={10} maxValue={24} defaultValue={14} />
              <Slider label="Opacidad del vidrio" minValue={0} maxValue={1} step={0.05} defaultValue={0.45} formatOptions={{ style: 'percent' }} />
              <Slider label="Agentes en paralelo" minValue={1} maxValue={8} defaultValue={3} showValue={false} />
              <Slider aria-label="Volumen del aviso" defaultValue={70} showValue={false} />
            </Rows>
          </Ancho>
        </ThemePair>
      </Section>

      <Section id="slider-estados" title="Extremos y deshabilitado" lede="En los extremos el pulgar queda dentro del raíl, sin asomar. Arrastra para ver el pulgar crecer; con teclado lleva aro de foco.">
        <ThemePair>
          <Ancho>
            <Rows>
              <Slider label="Mínimo" defaultValue={0} />
              <Slider label="Máximo" defaultValue={100} />
              <Slider label="Líneas de historial · isDisabled" minValue={1000} maxValue={50000} step={1000} defaultValue={10000} isDisabled />
            </Rows>
          </Ancho>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SliderUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Ancho><Slider label="Tamaño de fuente de la terminal" minValue={10} maxValue={24} defaultValue={14} /></Ancho>, texto: 'Un valor dentro de un rango corto, que se ajusta mirando el resultado.' },
      ]}
      no={[
        { ejemplo: <Ancho><Slider label="Puerto del servidor" minValue={1024} maxValue={65535} defaultValue={6006} /></Ancho>, texto: 'Una cifra exacta en un rango enorme: eso es un campo numérico.' },
        { ejemplo: <Ancho><Slider label="Densidad" minValue={0} maxValue={1} defaultValue={1} showValue={false} /></Ancho>, texto: 'Dos posiciones: eso es un interruptor o un control segmentado.' },
      ]}
    />
  );
}

export function SliderTokens() {
  return (
    <TablaTokens
      label="Tokens de Slider"
      filas={[
        ['track · well-shadow · border-strong', '.915 · sombra interior 7% · negro 20%', '.155 · sombra interior 45% · blanco 18%', 'Raíl hundido, en reposo y hover: la misma pista que el segmentado.'],
        ['control-on · control-sheen · action-highlight', '= tint', '= tint al 76% sobre negro', 'Tramo lleno, con su brillo.'],
        ['thumb · thumb-shadow', 'blanco + sombra', 'igual', 'Pulgar: siempre blanco, con sombra propia.'],
        ['space-20 · space-6 · space-24', '1,25 · 0,375 · 1,5 rem', 'igual', 'Pulgar, grosor del raíl y alto de la zona de arrastre.'],
        ['type-control · type-support · ink-2', '—', '—', 'Etiqueta y valor, este en cifras tabulares.'],
        ['gap-stack · gap-related', '0,125 · 0,75 rem', '0,125 · 0,5 rem en compacta', 'Entre cabecera y raíl; entre etiqueta y valor.'],
        ['disabled-opacity', '.45', '.45', 'Deshabilitado.'],
        ['focus-ring(-width · -offset)', '= tint · 2px · 2px', 'igual', 'Aro de teclado sobre el pulgar.'],
        ['scale-grab · duration-float · ease-spring', '1,15 · 280 ms', 'igual', 'El pulgar crece al arrastrar, con un rebote leve.'],
      ]}
    />
  );
}
