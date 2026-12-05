import { Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from '../Button/Button';
import { Icon } from './Icon';
import { ICON_NAMES } from './iconNames';

export function IconSpecimen() {
  return (
    <Specimen>
      <Section id="icon-registro" title="Registro" lede="Todos los iconos disponibles, con el nombre que se pasa a `name`.">
        <ThemePair>
          <Cases label="Iconos del registro">
            {ICON_NAMES.map((name) => <Case key={name} name={name}><Icon name={name} size="lg" /></Case>)}
          </Cases>
        </ThemePair>
      </Section>

      <Section id="icon-tamanos" title="Tamaños" lede="14 px junto a texto de apoyo, 16 px en controles y 20 px cuando el icono va solo.">
        <ThemePair>
          <Cases label="Tamaños">
            <Case name="sm · 14"><Icon name="terminal" size="sm" /></Case>
            <Case name="md · 16"><Icon name="terminal" /></Case>
            <Case name="lg · 20"><Icon name="terminal" size="lg" /></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function IconUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Button icon="play">Retomar</Button>, texto: 'Junto a su palabra, heredando el color del texto.' },
        { ejemplo: <Icon name="lock" label="Solo lectura" />, texto: 'Solo, con `label` para que tenga nombre.' },
      ]}
      no={[
        { ejemplo: <span style={{ color: 'var(--ph-sys-purple)' }}><Icon name="folder" size="lg" /></span>, texto: 'Color decorativo en un icono: el color solo señala estado.' },
        { ejemplo: <span style={{ display: 'inline-flex', transform: 'scale(1.6)' }}><Icon name="terminal" /></span>, texto: 'Tamaños fuera de la escala: el trazo deja de medir 1,5.' },
      ]}
    />
  );
}

export function IconTokens() {
  return (
    <TablaTokens
      label="Tokens de Icon"
      filas={[
        ['size-icon-sm', '0,875 rem', 'igual', '14 px: junto a texto de apoyo y dentro de chips.'],
        ['size-icon', '1 rem', 'igual', '16 px: controles y filas.'],
        ['size-icon-lg', '1,25 rem', 'igual', '20 px: icono solo.'],
      ]}
    />
  );
}
