import { Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from '../Button/Button';
import { Spinner } from './Spinner';

export function SpinnerSpecimen() {
  return (
    <Specimen>
      <Section id="spinner-tamanos" title="Tamaños" lede="Los mismos del icono, porque ocupa su sitio. Hereda el color del texto.">
        <ThemePair>
          <Cases label="Tamaños">
            <Case name="sm"><Spinner size="sm" /></Case>
            <Case name="md"><Spinner /></Case>
            <Case name="lg"><Spinner size="lg" /></Case>
            <Case name="en un botón"><Button isPending>Creando</Button></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SpinnerUso() {
  return (
    <Uso
      si={[
        { ejemplo: <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Spinner /> Clonando repositorio</span>, texto: 'Con la palabra que dice qué está en curso.' },
      ]}
      no={[
        { ejemplo: <span style={{ color: 'var(--ph-sys-green)' }}><Spinner size="lg" /></span>, texto: 'Solo y en color: sin palabra no se sabe qué espera.' },
      ]}
    />
  );
}

export function SpinnerTokens() {
  return (
    <TablaTokens
      label="Tokens de Spinner"
      filas={[
        ['size-icon(-sm · -lg)', '1 · 0,875 · 1,25 rem', 'igual', 'Tamaño.'],
        ['duration-float', '280 ms', 'igual', 'Una vuelta dura tres veces este valor; con movimiento reducido no gira.'],
      ]}
    />
  );
}
