import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { SegmentedControl, type SegmentedOption } from './SegmentedControl';

const VISTAS: SegmentedOption[] = [
  { id: 'sesiones', label: 'Sesiones', icon: 'bot' },
  { id: 'terminales', label: 'Terminales', icon: 'terminal' },
  { id: 'archivos', label: 'Archivos', icon: 'folder' },
];

const TEXTO: SegmentedOption[] = VISTAS.map(({ id, label }) => ({ id, label }));

const DIFF: SegmentedOption[] = [
  { id: 'unificado', label: 'Unificado' },
  { id: 'dividido', label: 'Dividido' },
];

const TEMA: SegmentedOption[] = [
  { id: 'claro', label: 'Claro' },
  { id: 'oscuro', label: 'Oscuro' },
  { id: 'sistema', label: 'Sistema' },
];

export function SegmentedControlSpecimen() {
  return (
    <Specimen>
      <Section id="seg-pulgar" title="Pista y pulgar" lede="La pista está hundida y el pulgar, elevado: brillo arriba y sombra corta. Elige otro segmento y el pulgar se desliza hasta él con un rebote leve.">
        <ThemePair>
          <Rows>
            <SegmentedControl aria-label="Vista del panel" options={TEXTO} defaultValue="sesiones" />
            <SegmentedControl aria-label="Vista del diff" options={DIFF} defaultValue="dividido" />
          </Rows>
        </ThemePair>
      </Section>

      <Section id="seg-tamanos" title="Tamaños e iconos" lede="Dos alturas. El icono acompaña al texto; en solo iconos, la etiqueta pasa a ser el nombre accesible del segmento.">
        <ThemePair>
          <Rows>
            <Cases label="Tamaños">
              <Case name="sm"><SegmentedControl aria-label="Tema" size="sm" options={TEMA} defaultValue="oscuro" /></Case>
              <Case name="md"><SegmentedControl aria-label="Tema" options={TEMA} defaultValue="oscuro" /></Case>
            </Cases>
            <Cases label="Con iconos">
              <Case name="icon"><SegmentedControl aria-label="Vista del panel" options={VISTAS} defaultValue="terminales" /></Case>
            </Cases>
            <Cases label="Solo iconos">
              <Case name="iconOnly · sm"><SegmentedControl aria-label="Vista del panel" size="sm" options={VISTAS} iconOnly defaultValue="sesiones" /></Case>
              <Case name="iconOnly · md"><SegmentedControl aria-label="Vista del panel" options={VISTAS} iconOnly defaultValue="archivos" /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="seg-estados" title="Estados" lede="Se deshabilita el control entero o un solo segmento; el elegido sigue marcado por el pulgar.">
        <ThemePair>
          <Cases label="Estados">
            <Case name="isDisabled"><SegmentedControl aria-label="Vista del panel" options={TEXTO} defaultValue="terminales" isDisabled /></Case>
            <Case name="opción con isDisabled">
              <SegmentedControl
                aria-label="Vista del panel"
                options={[...TEXTO.slice(0, 2), { id: 'archivos', label: 'Archivos', isDisabled: true }]}
                defaultValue="sesiones"
              />
            </Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SegmentedControlUso() {
  return (
    <Uso
      si={[
        { ejemplo: <SegmentedControl aria-label="Vista del diff" options={DIFF} defaultValue="unificado" />, texto: 'De dos a cinco vistas o modos del mismo contenido, con etiquetas de una palabra.' },
        { ejemplo: <SegmentedControl aria-label="Vista del panel" size="sm" options={VISTAS} iconOnly defaultValue="sesiones" />, texto: 'Solo iconos en barras estrechas, cuando el icono se reconoce sin texto.' },
      ]}
      no={[
        {
          ejemplo: (
            <SegmentedControl
              aria-label="Rama"
              size="sm"
              options={[
                { id: 'main', label: 'main' },
                { id: 'dev', label: 'develop' },
                { id: 'fix', label: 'fix/terminal-resize' },
                { id: 'feat', label: 'feat/canvas' },
              ]}
              defaultValue="main"
            />
          ),
          texto: 'Una lista que crece o con nombres largos: eso es un selector.',
        },
        {
          ejemplo: <SegmentedControl aria-label="Sesión" options={[{ id: 'retomar', label: 'Retomar' }, { id: 'detener', label: 'Detener' }]} defaultValue="retomar" />,
          texto: 'Acciones en vez de estados: eso son botones.',
        },
      ]}
    />
  );
}

export function SegmentedControlTokens() {
  return (
    <TablaTokens
      label="Tokens de SegmentedControl"
      filas={[
        ['track · well-shadow', '.915 · sombra interior 7%', '.155 · sombra interior 45%', 'Pista hundida y la sombra de su hueco.'],
        ['thumb-raised · shadow-raised · control-highlight · control-edge', 'blanco + sombra corta · brillo 60%', '.31 + sombra corta · brillo 9%', 'Pulgar elevado, con contraste sobre la pista en los dos temas; deshabilitado se queda solo con el canto.'],
        ['ink-2 · ink · ink-disabled', '.45 · .20 · .72', '.74 · .96 · .42', 'Texto del segmento: reposo, elegido u hover, deshabilitado.'],
        ['radius-control − space-2', '0,625 − 0,125 rem', 'igual', 'Regla concéntrica: radio de la pista menos su relleno da el del pulgar.'],
        ['size-control(-sm)', '2,25 · 2 rem', '2 · 1,75 rem en compacta', 'Altura por tamaño.'],
        ['inset-row · space-8 · space-6', '0,75 · 0,5 · 0,375 rem', '0,5 rem en compacta', 'Relleno lateral del segmento (md; sm y solo iconos) y separación con el icono.'],
        ['type-control · type-support', '—', '—', 'Texto en md y en sm.'],
        ['press-scale · press-dim', '.97 · .6', 'igual', 'El pulgar cede al pulsar el elegido; los demás se atenúan.'],
        ['focus-ring(-width)', '= tint · 2px', 'igual', 'Aro de teclado, por dentro del segmento.'],
        ['duration-float · ease-spring', '280 ms', 'igual', 'Deslizamiento del pulgar, con un rebote leve.'],
      ]}
    />
  );
}
