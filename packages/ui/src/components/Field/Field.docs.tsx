import type { CSSProperties, ReactNode } from 'react';
import { Input, TextField as AriaTextField } from 'react-aria-components';
import { Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Field, FieldFrame, FieldIcon, fieldStyles } from './Field';

const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(13rem, 1fr))', gap: '1.25rem', alignItems: 'start' };

/** Rejilla de campos de la página: cada campo ocupa su columna. */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div style={grid}>{children}</div>;
}

export function FieldSpecimen() {
  return (
    <Specimen>
      <Section id="field-anatomia" title="Anatomía" lede="Etiqueta, marco, ayuda y error, siempre en ese orden. El marco es un plano hundido con borde fino; dentro van el icono, el control y lo que acompañe al final.">
        <ThemePair>
          <FieldGrid>
            <AriaTextField className={fieldStyles.root} defaultValue="~/proyectos/phantom">
              <Field label="Directorio de trabajo" description="Ruta absoluta donde arranca la terminal.">
                <FieldFrame mono>
                  <FieldIcon name="folder" />
                  <Input className={fieldStyles.input} />
                </FieldFrame>
              </Field>
            </AriaTextField>
            <AriaTextField className={fieldStyles.root} defaultValue="~/proyectos/fantom" isInvalid>
              <Field label="Directorio de trabajo" errorMessage="La ruta no existe en este equipo.">
                <FieldFrame mono>
                  <FieldIcon name="folder" />
                  <Input className={fieldStyles.input} />
                </FieldFrame>
              </Field>
            </AriaTextField>
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="field-marco" title="Marco" lede="FieldFrame da tres alturas de control, dos formas y dos materiales. El borde se refuerza al pasar y toma el tinte al enfocar; nunca hay halo.">
        <ThemePair>
          <FieldGrid>
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <AriaTextField key={size} className={fieldStyles.root} defaultValue="main">
                <Field label={`size ${size}`}>
                  <FieldFrame size={size} mono>
                    <FieldIcon name="branch" />
                    <Input className={fieldStyles.input} />
                  </FieldFrame>
                </Field>
              </AriaTextField>
            ))}
            <AriaTextField className={fieldStyles.root}>
              <Field label="shape pill">
                <FieldFrame shape="pill">
                  <FieldIcon name="user" />
                  <Input className={fieldStyles.input} placeholder="Asignar a…" />
                </FieldFrame>
              </Field>
            </AriaTextField>
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="field-estados" title="Estados" lede="Deshabilitado pierde la tinta, también en etiqueta y ayuda. Solo lectura deja de ser un hueco: pierde el fondo hundido y conserva el borde.">
        <ThemePair>
          <FieldGrid>
            <AriaTextField className={fieldStyles.root} defaultValue="Sesión archivada" isDisabled>
              <Field label="isDisabled" description="Las sesiones archivadas no se renombran.">
                <FieldFrame isDisabled>
                  <Input className={fieldStyles.input} />
                </FieldFrame>
              </Field>
            </AriaTextField>
            <AriaTextField className={fieldStyles.root} defaultValue="phantom/terminal-8a588e2d" isReadOnly>
              <Field label="isReadOnly" description="La rama la crea Phantom.">
                <FieldFrame mono>
                  <FieldIcon name="lock" />
                  <Input className={fieldStyles.input} />
                </FieldFrame>
              </Field>
            </AriaTextField>
          </FieldGrid>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

function Mini({ label, description, errorMessage, value }: { label?: string; description?: string; errorMessage?: string; value?: string }) {
  return (
    <AriaTextField className={fieldStyles.root} style={{ width: '14rem' }} defaultValue={value} isInvalid={errorMessage != null} aria-label={label ? undefined : 'Rama'}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <FieldFrame mono>
          <Input className={fieldStyles.input} placeholder={label ? undefined : 'Rama'} />
        </FieldFrame>
      </Field>
    </AriaTextField>
  );
}

export function FieldUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Mini label="Rama base" description="De aquí sale el worktree." value="main" />, texto: 'Etiqueta corta arriba; la ayuda explica la consecuencia, no repite la etiqueta.' },
        { ejemplo: <Mini label="Rama nueva" value="feature/" errorMessage="El nombre no puede acabar en «/»." />, texto: 'El error dice qué falla y cómo arreglarlo, con icono y frase.' },
      ]}
      no={[
        { ejemplo: <Mini />, texto: 'El placeholder como única etiqueta: desaparece al escribir.' },
        { ejemplo: <Mini label="Rama nueva" value="feature/" errorMessage="Valor inválido." />, texto: 'Un error que no dice nada: el usuario tiene que adivinar.' },
      ]}
    />
  );
}

export function FieldTokens() {
  return (
    <TablaTokens
      label="Tokens de Field"
      filas={[
        ['well', '.975', '.145', 'Fondo del marco: plano hundido.'],
        ['well-shadow', 'sombra interior 7% + canto 8%', 'sombra interior 45% + canto', 'Sombra del hueco: lo que hunde el plano.'],
        ['border · border-strong · line', 'negro 10% · 20% · 1px', 'blanco 10% · 18% · 1px', 'Borde en reposo y al pasar, y su grosor.'],
        ['field-focus-border', '= tint', 'igual', 'Borde con foco, sin halo.'],
        ['danger', '= rojo de texto .50', '= rojo de texto .80', 'Borde inválido, icono y mensaje de error.'],
        ['ink · ink-2 · ink-3', '.20 · .45 · .56', '.96 · .74 · .60', 'Valor; etiqueta; ayuda, icono y placeholder.'],
        ['ink-disabled', '.72', '.42', 'Todo el campo deshabilitado.'],
        ['glass-bg · glass-blur · glass-highlight', 'blanco 46% · 32px', 'gris 34% · 32px', 'Marco `glass`, solo sobre lo que flota.'],
        ['fill', 'tinta 7% en hoja', 'tinta 7% en hoja', 'Marco `fill`, para barras laterales: relleno suave sin hueco ni borde en reposo.'],
        ['selection', '= tint-soft', 'igual', 'Texto seleccionado dentro del control.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Altura del marco por tamaño.'],
        ['inset-control · gap-related · gap-inline', '1 · 0,75 · 0,5 rem', 'igual', 'Relleno lateral, separación con el icono y entre etiqueta, marco y ayuda.'],
        ['radius-control · radius-pill', '0,625 rem · cápsula', 'igual', 'Radio según `shape`.'],
        ['type-support · type-body · type-code · type-micro', '13 · 14 · 13 mono · 12', 'igual', 'Etiqueta; valor; valor mono; ayuda y error.'],
        ['duration-control · ease-out', '180 ms', 'igual', 'Transición del borde.'],
      ]}
    />
  );
}
