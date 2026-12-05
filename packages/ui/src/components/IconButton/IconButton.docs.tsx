import { Backdrop, Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Button } from '../Button/Button';
import { IconButton } from './IconButton';

export function IconButtonSpecimen() {
  return (
    <Specimen>
      <Section id="ibtn-variantes" title="Variantes y tamaños" lede="Las mismas del botón. Sin relleno es la habitual en barras y cabeceras.">
        <ThemePair>
          <Rows>
            <Cases label="Variantes">
              <Case name="ghost"><IconButton icon="more" aria-label="Más opciones" /></Case>
              <Case name="secondary"><IconButton variant="secondary" icon="copy" aria-label="Copiar" /></Case>
              <Case name="primary"><IconButton variant="primary" icon="plus" aria-label="Nueva sesión" /></Case>
              <Case name="danger"><IconButton variant="danger" icon="trash" aria-label="Eliminar" /></Case>
            </Cases>
            <Cases label="Tamaños">
              <Case name="sm"><IconButton size="sm" variant="secondary" icon="x" aria-label="Cerrar" /></Case>
              <Case name="md"><IconButton variant="secondary" icon="x" aria-label="Cerrar" /></Case>
              <Case name="lg"><IconButton size="lg" variant="secondary" icon="x" aria-label="Cerrar" /></Case>
              <Case name="isDisabled"><IconButton variant="secondary" icon="x" aria-label="Cerrar" isDisabled /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="ibtn-vidrio" title="Vidrio y círculo" lede="Sobre el lienzo o en una barra flotante, el botón de icono es un círculo de vidrio.">
        <ThemePair>
          <Backdrop>
            <IconButton variant="glass" shape="pill" icon="sidebar" aria-label="Mostrar barra lateral" />
            <IconButton variant="glass" shape="pill" icon="search" aria-label="Buscar" />
            <IconButton variant="glass" shape="pill" size="lg" icon="plus" aria-label="Nueva sesión" />
            <IconButton variant="tinted" shape="pill" icon="sparkles" aria-label="Preguntar" />
          </Backdrop>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function IconButtonUso() {
  return (
    <Uso
      si={[
        { ejemplo: <><IconButton icon="sidebar" aria-label="Mostrar barra lateral" /><IconButton icon="search" aria-label="Buscar" /><IconButton icon="more" aria-label="Más opciones" /></>, texto: 'Acciones frecuentes y reconocibles en una barra, sin relleno.' },
      ]}
      no={[
        { ejemplo: <IconButton variant="secondary" icon="sparkles" aria-label="Resumir sesión" />, texto: 'Un icono ambiguo como única pista de una acción poco común: usa un botón con texto.' },
        { ejemplo: <Button icon="x">{''}</Button>, texto: 'Un Button sin texto para simular uno de icono: queda rectangular y sin nombre.' },
      ]}
    />
  );
}

export function IconButtonTokens() {
  return (
    <TablaTokens
      label="Tokens de IconButton"
      filas={[
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Lado del cuadrado.'],
        ['size-icon · size-icon-lg', '1 · 1,25 rem', 'igual', 'Icono; el grande, solo en lg.'],
        ['fill · fill-hover', '.925 · .90', '.26 · .30', 'Hover y pulsado del ghost.'],
        ['radius-control', '0,625 rem', 'igual', 'Radio.'],
        ['focus-ring', '= tint', '= tint', 'Aro de teclado.'],
      ]}
    />
  );
}
