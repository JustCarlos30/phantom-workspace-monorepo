import { Button } from '../Button/Button';
import { FieldGrid } from '../Field/Field.docs';
import { IconButton } from '../IconButton/IconButton';
import { Backdrop, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { SearchField } from './SearchField';

export function SearchFieldSpecimen() {
  return (
    <Specimen>
      <Section id="sf-campo" title="Campo" lede="Lupa a la izquierda. Vacío enseña el atajo, si lo tiene; con texto, el atajo deja su sitio al botón de limpiar. Esc también vacía.">
        <ThemePair>
          <FieldGrid>
            <SearchField aria-label="Buscar sesiones" placeholder="Buscar sesiones" />
            <SearchField aria-label="Buscar sesiones" placeholder="Buscar sesiones" shortcut="⌘K" />
            <SearchField aria-label="Buscar sesiones" defaultValue="terminal" shortcut="⌘K" />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="sf-forma" title="Forma y tamaño" lede="Rectangular dentro de paneles y formularios; cápsula cuando la búsqueda va suelta. El botón de limpiar es concéntrico con el marco en las dos.">
        <ThemePair>
          <FieldGrid>
            <SearchField aria-label="Filtrar ramas" size="sm" defaultValue="phantom/" />
            <SearchField aria-label="Filtrar ramas" defaultValue="phantom/" />
            <SearchField aria-label="Filtrar ramas" size="lg" defaultValue="phantom/" />
            <SearchField aria-label="Filtrar ramas" size="sm" shape="pill" defaultValue="phantom/" />
            <SearchField aria-label="Filtrar ramas" shape="pill" defaultValue="phantom/" />
            <SearchField aria-label="Filtrar ramas" size="lg" shape="pill" defaultValue="phantom/" />
          </FieldGrid>
        </ThemePair>
      </Section>

      <Section id="sf-vidrio" title="Vidrio" lede="Para barras flotantes sobre el lienzo o una terminal: el material es el de lo que flota y recoge el color de detrás.">
        <ThemePair>
          <Backdrop>
            <div style={{ flex: 1, minWidth: '12rem' }}>
              <SearchField aria-label="Buscar en el lienzo" variant="glass" shape="pill" placeholder="Buscar en el lienzo" shortcut="⌘K" />
            </div>
            <IconButton variant="glass" shape="pill" icon="plus" aria-label="Nueva sesión" />
            <Button variant="glass" shape="pill" iconEnd="chevron-down">main</Button>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="sf-estados" title="Con etiqueta y estados" lede="Puede llevar etiqueta y ayuda como cualquier campo. Deshabilitado pierde la tinta y el botón de limpiar.">
        <ThemePair>
          <FieldGrid>
            <SearchField label="Rama base" placeholder="Filtrar ramas" description="Solo ramas con worktree en este equipo." />
            <SearchField aria-label="Buscar sesiones" placeholder="Buscar sesiones" shortcut="⌘K" isDisabled />
          </FieldGrid>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

const ancho = { width: '15rem' };

export function SearchFieldUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={ancho}><SearchField aria-label="Buscar sesiones" placeholder="Buscar sesiones" shortcut="⌘K" /></div>, texto: 'El placeholder dice dónde se busca; el atajo, cómo llegar sin ratón.' },
        { ejemplo: <div style={ancho}><SearchField aria-label="Filtrar ramas" shape="pill" defaultValue="phantom/" /></div>, texto: 'Filtra al escribir lo que ya está a la vista.' },
      ]}
      no={[
        { ejemplo: <div style={ancho}><SearchField aria-label="Buscar" variant="glass" placeholder="Buscar" /></div>, texto: 'Vidrio dentro de un panel opaco: sin nada detrás es un gris.' },
        { ejemplo: <div style={ancho}><SearchField aria-label="Rama nueva" placeholder="Nombre de la rama" /></div>, texto: 'Usarlo para introducir un dato: la lupa promete resultados. Eso es un TextField.' },
      ]}
    />
  );
}

export function SearchFieldTokens() {
  return (
    <TablaTokens
      label="Tokens de SearchField"
      filas={[
        ['well', '.975', '.145', 'Fondo `well`: plano hundido.'],
        ['well-shadow', 'sombra interior 7% + canto 8%', 'sombra interior 45% + canto', 'Sombra del hueco: lo que hunde el plano.'],
        ['glass-bg · glass-blur · glass-saturate', 'blanco 46% · 32px · 1,7', 'gris 34% · 32px · 1,7', 'Fondo `glass`.'],
        ['glass-highlight · control-shadow', 'brillo 70% · sombra 14%', 'brillo 14% · sombra 45%', 'Relieve del vidrio.'],
        ['fill · border-strong', 'tinta 7% en hoja · negro 20%', 'tinta 7% en hoja · blanco 18%', 'Fondo `fill` (barra lateral): relleno suave sin hueco; borde en hover y foco.'],
        ['border · border-strong · line', 'negro 10% · 20% · 1px', 'blanco 10% · 18% · 1px', 'Borde en reposo y al pasar, y su grosor.'],
        ['field-focus-border', '= tint', 'igual', 'Borde con foco, sin halo.'],
        ['ink · ink-2 · ink-3', '.20 · .45 · .56', '.96 · .74 · .60', 'Valor; botón de limpiar; lupa, placeholder y atajo.'],
        ['fill · fill-hover', '.925 · .90', '.26 · .30', 'Hover y pulsado del botón de limpiar.'],
        ['size-control(-sm · -lg)', '2,25 · 2 · 2,75 rem', 'igual', 'Altura por tamaño.'],
        ['size-control-xs · space-6', '1,5 · 0,375 rem', 'igual', 'Lado del botón de limpiar y aire del atajo.'],
        ['radius-control · radius-pill', '0,625 rem · cápsula', 'igual', 'Radio según `shape`; el del botón es el del marco menos su relleno.'],
        ['type-body · type-code', '14 · 13 mono', 'igual', 'Valor y atajo.'],
      ]}
    />
  );
}
