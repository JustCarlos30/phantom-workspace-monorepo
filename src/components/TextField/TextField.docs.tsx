import { FieldGrid } from '../Field/Field.docs';
import { Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { TextField } from './TextField';

export function TextFieldSpecimen() {
  return (
    <Specimen>
      <Section id="tf-campo" title="Campo" lede="Un hueco en la superficie: plano hundido y borde fino. Con icono inicial cuando ayuda a reconocer el dato; en mono para rutas, ramas y comandos.">
        <ThemePair>
          <FieldGrid>
            <TextField label="Nombre de la sesión" placeholder="Refactor del panel de agentes" description="Se ve en la barra lateral." />
            <TextField label="Directorio de trabajo" icon="folder" mono defaultValue="~/proyectos/phantom" />
            <TextField label="Rama" icon="branch" mono defaultValue="phantom/terminal-8a588e2d" />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="tf-tamanos" title="Tamaños" lede="Las mismas tres alturas que el resto de controles, para alinearse con un botón en la misma fila.">
        <ThemePair>
          <FieldGrid>
            <TextField label="sm" size="sm" defaultValue="Migrar tokens de color" />
            <TextField label="md" defaultValue="Migrar tokens de color" />
            <TextField label="lg" size="lg" defaultValue="Migrar tokens de color" />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="tf-estados" title="Estados" lede="Inválido: borde, icono y frase en rojo; el fondo no cambia. Deshabilitado pierde la tinta. Solo lectura pierde el hueco y se puede copiar.">
        <ThemePair>
          <FieldGrid>
            <TextField label="isInvalid" icon="branch" mono defaultValue="feature/" isInvalid errorMessage="El nombre no puede acabar en «/»." />
            <TextField label="isDisabled" defaultValue="Sesión archivada" isDisabled description="Las sesiones archivadas no se renombran." />
            <TextField label="isReadOnly" icon="lock" mono defaultValue="worktrees/8a588e2d" isReadOnly />
          </FieldGrid>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

const ancho = { width: '14rem' };

export function TextFieldUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={ancho}><TextField label="Rama base" icon="branch" mono defaultValue="main" /></div>, texto: 'Mono para lo que se copia tal cual: ramas, rutas, comandos.' },
        { ejemplo: <div style={ancho}><TextField label="Puerto" mono defaultValue="80" isInvalid errorMessage="Ocupado por otra sesión. Prueba 6006." /></div>, texto: 'El error propone la salida.' },
      ]}
      no={[
        { ejemplo: <div style={ancho}><TextField aria-label="Nombre" placeholder="Nombre de la sesión" /></div>, texto: 'Placeholder en lugar de etiqueta.' },
        { ejemplo: <div style={ancho}><TextField label="Nombre de la sesión" icon="sparkles" defaultValue="Migrar tokens" /></div>, texto: 'Icono de adorno: si no dice qué dato es, sobra.' },
        { ejemplo: <div style={ancho}><TextField label="Instrucción" defaultValue="Revisa los tests que fallan en la rama y propón…" /></div>, texto: 'Texto largo en una línea: para eso está TextArea.' },
      ]}
    />
  );
}

export function TextFieldTokens() {
  return (
    <TablaTokens
      label="Tokens de TextField"
      filas={[
        ['well', '.975', '.145', 'Fondo: plano hundido.'],
        ['well-shadow', 'sombra interior 7% + canto 8%', 'sombra interior 45% + canto', 'Sombra del hueco: lo que hunde el plano.'],
        ['border · border-strong · line', 'negro 10% · 20% · 1px', 'blanco 10% · 18% · 1px', 'Borde en reposo y al pasar, y su grosor.'],
        ['field-focus-border', '= tint', 'igual', 'Borde con foco, sin halo.'],
        ['danger', '= rojo de texto .50', '= rojo de texto .80', 'Borde inválido, icono y mensaje.'],
        ['ink · ink-2 · ink-3 · ink-disabled', '.20 · .45 · .56 · .72', '.96 · .74 · .60 · .42', 'Valor; etiqueta; ayuda, icono y placeholder; deshabilitado.'],
        ['selection', '= tint-soft', 'igual', 'Texto seleccionado.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Altura por tamaño.'],
        ['inset-control · gap-related', '1 · 0,75 rem', 'igual', 'Relleno lateral y separación con el icono.'],
        ['radius-control', '0,625 rem', 'igual', 'Radio del marco.'],
        ['type-body · type-code', '14 · 13 mono', 'igual', 'Valor normal y `mono`.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición del borde.'],
      ]}
    />
  );
}
