import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Icon } from '../Icon/Icon';
import { Kbd } from './Kbd';

const item = {
  display: 'flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', boxSizing: 'border-box', width: '100%',
  height: 'var(--ph-size-row)', padding: '0 var(--ph-inset-row)', borderRadius: 'var(--ph-radius-control)',
  color: 'var(--ph-ink)', font: 'var(--ph-type-control)',
} as const;
const lista = {
  display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-stack)', width: '100%', maxWidth: '20rem', boxSizing: 'border-box',
  padding: 'var(--ph-inset-menu)', border: '1px solid var(--ph-border)', borderRadius: 'var(--ph-radius-group)', background: 'var(--ph-surface)',
} as const;
const crece = { flex: 1, minWidth: 0 } as const;
const frase = { color: 'var(--ph-ink-2)', font: 'var(--ph-type-body)' } as const;

export function KbdSpecimen() {
  return (
    <Specimen>
      <Section id="kbd-teclas" title="Tecla y atajo" lede="Una tecla sola o varias en orden con «keys». Cada una es un plano elevado diminuto: brillo arriba, canto fino y sombra de contacto.">
        <ThemePair>
          <Rows>
            <Cases label="Teclas">
              <Case name="una tecla"><Kbd>K</Kbd></Case>
              <Case name="palabra"><Kbd>Esc</Kbd></Case>
              <Case name="keys"><Kbd keys={['⌘', 'K']} label="Comando K" /></Case>
              <Case name="tres teclas"><Kbd keys={['⌘', '⇧', 'P']} label="Comando Mayúsculas P" /></Case>
              <Case name="con nombres"><Kbd keys={['Ctrl', 'Alt', 'T']} /></Case>
            </Cases>
            <Cases label="Tamaños">
              <Case name="sm"><Kbd size="sm" keys={['⌘', 'K']} label="Comando K" /></Case>
              <Case name="md"><Kbd keys={['⌘', 'K']} label="Comando K" /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="kbd-contexto" title="En contexto" lede="El atajo va al final de la fila de su acción, en tamaño «sm», o dentro de una frase de ayuda.">
        <ThemePair>
          <Rows>
            <div style={lista}>
              <div style={item}><Icon name="plus" /><span style={crece}>Nueva sesión</span><Kbd size="sm" keys={['⌘', 'N']} label="Comando N" /></div>
              <div style={item}><Icon name="search" /><span style={crece}>Buscar en el proyecto</span><Kbd size="sm" keys={['⌘', '⇧', 'F']} label="Comando Mayúsculas F" /></div>
              <div style={item}><Icon name="sidebar" /><span style={crece}>Mostrar barra lateral</span><Kbd size="sm" keys={['⌘', 'B']} label="Comando B" /></div>
              <div style={item}><Icon name="terminal" /><span style={crece}>Enfocar terminal</span><Kbd size="sm" keys={['Ctrl', 'ñ']} /></div>
            </div>
            <span style={frase}>Pulsa <Kbd size="sm" keys={['⌘', 'K']} label="Comando K" /> para abrir la paleta o <Kbd size="sm">Esc</Kbd> para volver a la terminal.</span>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function KbdUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={{ ...item, width: '16rem' }}><span style={crece}>Nueva sesión</span><Kbd size="sm" keys={['⌘', 'N']} label="Comando N" /></div>, texto: 'Al final de la fila de la acción que dispara.' },
        { ejemplo: <span style={frase}><Kbd size="sm">Esc</Kbd> para cancelar</span>, texto: 'Una tecla suelta dentro de una ayuda corta.' },
      ]}
      no={[
        { ejemplo: <Kbd>Nueva sesión</Kbd>, texto: 'Texto que no es una tecla: para datos cortos está Chip.' },
        { ejemplo: <Kbd keys={['⌘', '+', 'K']} />, texto: 'Un «+» entre teclas: el orden y la separación ya dicen que se pulsan juntas.' },
      ]}
    />
  );
}

export function KbdTokens() {
  return (
    <TablaTokens
      label="Tokens de Kbd"
      filas={[
        ['bg-elevated', 'blanco', '.23', 'Cara de la tecla: plano elevado.'],
        ['control-highlight · control-edge · control-shadow', 'brillo 60% · canto 6% · sombra 14%', 'brillo 9% · canto 5% · sombra 45%', 'Relieve fino.'],
        ['ink-2 · ink-3', '.45 · .56', '.74 · .60', 'Leyenda de la tecla; atajo `plain`, sin relieve.'],
        ['type-code · tracking-code', '400 13/20 mono', 'igual', 'Tipografía.'],
        ['space-24 · space-20', '1,5 · 1,25 rem', 'igual', 'Alto y ancho mínimo en md y sm.'],
        ['space-6 · space-4 · space-2', '0,375 · 0,25 · 0,125 rem', 'igual', 'Relleno lateral y separación entre teclas.'],
        ['radius-mark', '0,375 rem', 'igual', 'Esquina.'],
      ]}
    />
  );
}
