import { FieldGrid } from '../Field/Field.docs';
import { Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { TextArea } from './TextArea';

const ENCARGO = 'Revisa los tests que fallan en la rama y propón el arreglo más pequeño. No toques la configuración de CI.';

export function TextAreaSpecimen() {
  return (
    <Specimen>
      <Section id="ta-campo" title="Campo" lede="El mismo hueco que TextField, con alto para varias líneas. rows fija el alto de partida; el tirador permite cambiarlo.">
        <ThemePair>
          <FieldGrid>
            <TextArea label="Instrucción para el agente" placeholder="Describe el encargo…" description="El agente lo recibe tal cual al abrir la sesión." />
            <TextArea label="Comando de arranque" mono rows={3} defaultValue={'npm install\nnpm run dev -- --port 6006'} />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="ta-auto" title="Autoajuste" lede="Con autoResize el campo crece con lo escrito y no muestra scroll ni tirador; rows pasa a ser el mínimo. Para cajas de mensaje y notas cortas.">
        <ThemePair>
          <FieldGrid>
            <TextArea label="autoResize · rows 1" autoResize rows={1} placeholder="Responder al agente…" />
            <TextArea label="autoResize con texto" autoResize rows={1} defaultValue={ENCARGO} />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="ta-estados" title="Estados" lede="Las mismas reglas de campo: inválido con borde, icono y frase; deshabilitado sin tinta; solo lectura sin hueco.">
        <ThemePair>
          <FieldGrid>
            <TextArea label="isInvalid" rows={2} defaultValue="Arréglalo" isInvalid errorMessage="Demasiado corta: di qué hay que arreglar y dónde." />
            <TextArea label="isDisabled" rows={2} defaultValue={ENCARGO} isDisabled />
            <TextArea label="isReadOnly" rows={2} defaultValue={ENCARGO} isReadOnly />
          </FieldGrid>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

const ancho = { width: '16rem' };

export function TextAreaUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={ancho}><TextArea label="Mensaje del commit" rows={4} defaultValue={'Relieve en las primitivas\n\nBrillo superior y sombra de contacto.'} /></div>, texto: 'Texto que tiene párrafos o saltos de línea con significado.' },
        { ejemplo: <div style={ancho}><TextArea aria-label="Responder al agente" autoResize rows={1} placeholder="Responder al agente…" /></div>, texto: 'Autoajuste en cajas de mensaje: empiezan en una línea y crecen.' },
      ]}
      no={[
        { ejemplo: <div style={ancho}><TextArea label="Rama" rows={3} defaultValue="main" /></div>, texto: 'Un dato de una línea en un área: promete más texto del que cabe esperar.' },
        { ejemplo: <div style={ancho}><TextArea label="Registro de la sesión" rows={2} isReadOnly defaultValue={'$ npm run verify\n✓ stylelint\n✓ typecheck'} mono /></div>, texto: 'Mostrar salida de terminal o logs: eso es contenido, no un campo.' },
      ]}
    />
  );
}

export function TextAreaTokens() {
  return (
    <TablaTokens
      label="Tokens de TextArea"
      filas={[
        ['well', '.975', '.145', 'Fondo: plano hundido.'],
        ['well-shadow', 'sombra interior 7% + canto 8%', 'sombra interior 45% + canto', 'Sombra del hueco: lo que hunde el plano.'],
        ['border · border-strong · line', 'negro 10% · 20% · 1px', 'blanco 10% · 18% · 1px', 'Borde en reposo y al pasar, y su grosor.'],
        ['field-focus-border', '= tint', 'igual', 'Borde con foco, sin halo.'],
        ['danger', '= rojo de texto .50', '= rojo de texto .80', 'Borde inválido, icono y mensaje.'],
        ['ink · ink-2 · ink-3 · ink-disabled', '.20 · .45 · .56 · .72', '.96 · .74 · .60 · .42', 'Valor; etiqueta; ayuda y placeholder; deshabilitado.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Alto mínimo y relleno vertical: una línea mide lo mismo que un TextField.'],
        ['inset-control', '1 rem', 'igual', 'Relleno lateral.'],
        ['radius-control', '0,625 rem', 'igual', 'Radio del marco.'],
        ['type-body · type-code', '14 · 13 mono', 'igual', 'Valor normal y `mono`.'],
        ['selection', '= tint-soft', 'igual', 'Texto seleccionado.'],
      ]}
    />
  );
}
