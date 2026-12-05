import type { CSSProperties } from 'react';
import { Backdrop, Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { PopoverSurface } from '../Popover/Popover.specimen';
import { Select, type SelectOption } from './Select';
import { SelectList } from './Select.specimen';

const field: CSSProperties = { width: 'calc(var(--ph-space-48) * 5)' };
const column: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 'var(--ph-float-offset)', width: 'calc(var(--ph-space-48) * 6)' };

/** Ramas de un repositorio: las opciones de ejemplo de la página. */
export const BRANCHES: SelectOption[] = [
  { id: 'main', label: 'main', icon: 'branch', meta: 'a1f3c9e' },
  { id: 'colas', label: 'feat/colas-nats', icon: 'branch', meta: '7be02d4' },
  { id: 'login', label: 'fix/login-sso', icon: 'branch', meta: 'c44a810' },
  { id: 'release', label: 'release/2.4', icon: 'lock', meta: 'protegida', isDisabled: true },
];

export const MODELS: SelectOption[] = [
  { id: 'opus', label: 'Opus', icon: 'sparkles' },
  { id: 'sonnet', label: 'Sonnet', icon: 'bot' },
  { id: 'haiku', label: 'Haiku', icon: 'bot' },
];

export function SelectSpecimen() {
  return (
    <Specimen>
      <Section id="select-abierto" title="Campo y lista" lede="El campo es un plano hundido con borde fino; la lista es vidrio, nace a 6 px del campo y mide al menos lo mismo. La opción elegida lleva un check en el tinte del proyecto. Aquí abierta y fija.">
        <ThemePair>
          <Backdrop>
            <div style={column}>
              <Select aria-label="Rama base" options={BRANCHES} defaultSelectedKey="colas" />
              <PopoverSurface style={{ width: '100%' }}>
                <SelectList aria-label="Rama base" options={BRANCHES} selectedKey="colas" />
              </PopoverSurface>
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="select-estados" title="Tamaños y estados" lede="Dos alturas de control. Sin elegir, enseña el texto de ayuda en tinta suave. Inválido marca el borde en rojo y lo explica debajo con icono y palabra.">
        <ThemePair>
          <Rows>
            <Cases label="Tamaños">
              <Case name="md"><div style={field}><Select aria-label="Modelo" options={MODELS} defaultSelectedKey="opus" /></div></Case>
              <Case name="sm"><div style={field}><Select aria-label="Modelo" size="sm" options={MODELS} defaultSelectedKey="sonnet" /></div></Case>
            </Cases>
            <Cases label="Estados">
              <Case name="placeholder"><div style={field}><Select aria-label="Rama base" options={BRANCHES} placeholder="Elegir rama" /></div></Case>
              <Case name="isDisabled"><div style={field}><Select aria-label="Rama base" options={BRANCHES} defaultSelectedKey="main" isDisabled /></div></Case>
            </Cases>
            <Cases label="Con etiqueta">
              <Case name="label · description">
                <div style={field}>
                  <Select label="Rama base" description="El worktree nuevo parte de esta rama." options={BRANCHES} defaultSelectedKey="main" />
                </div>
              </Case>
              <Case name="isInvalid · errorMessage">
                <div style={field}>
                  <Select label="Modelo" options={MODELS} placeholder="Elegir modelo" isInvalid errorMessage="Elige un modelo para crear la sesión." />
                </div>
              </Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="select-vivo" title="Nace de su campo" lede="Ábrelo: la lista crece desde el campo y el chevron gira. Las flechas recorren las opciones; escribir salta a la que empieza por esa letra.">
        <Backdrop>
          <div style={field}><Select aria-label="Rama base" options={BRANCHES} defaultSelectedKey="main" /></div>
          <div style={field}><Select aria-label="Modelo" options={MODELS} placeholder="Elegir modelo" /></div>
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function SelectUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={field}><Select label="Rama base" options={BRANCHES} defaultSelectedKey="main" /></div>, texto: 'Pocas opciones conocidas y excluyentes, con una etiqueta que dice qué se elige.' },
        { ejemplo: <div style={field}><Select aria-label="Modelo" options={MODELS} placeholder="Elegir modelo" /></div>, texto: 'El texto de ayuda dice qué falta por elegir, no repite la etiqueta.' },
      ]}
      no={[
        { ejemplo: <div style={field}><Select aria-label="Dictado" options={[{ id: 'on', label: 'Activado' }, { id: 'off', label: 'Desactivado' }]} defaultSelectedKey="on" /></div>, texto: 'Dos opciones que son encender y apagar: eso es un interruptor.' },
        { ejemplo: <div style={field}><Select aria-label="Acciones" options={[{ id: 'a', label: 'Retomar', icon: 'play' }, { id: 'b', label: 'Eliminar', icon: 'trash' }]} placeholder="Acciones" /></div>, texto: 'Acciones dentro de un select: no hay nada que quede elegido. Eso es un menú.' },
      ]}
    />
  );
}

export function SelectTokens() {
  return (
    <TablaTokens
      label="Tokens de Select"
      filas={[
        ['well · well-shadow', '.975 · sombra interior 7%', '.145 · sombra interior 45%', 'Campo: plano hundido y la sombra de su hueco.'],
        ['border · border-strong · line', 'negro 10% · 20% · 1px', 'blanco 10% · 18% · 1px', 'Borde del campo, en reposo y al pasar el cursor.'],
        ['active-border', '= border-strong', 'igual', 'Borde del campo con la lista abierta.'],
        ['field-focus-border', '= tint', 'igual', 'Borde del campo con foco de teclado.'],
        ['danger', '= sys-red-text', 'igual', 'Borde y mensaje del campo inválido.'],
        ['size-control(-sm) · radius-control', '2,25 · 2 rem · 0,625 rem', 'igual', 'Altura por tamaño y radio del campo.'],
        ['inset-control · gap-inline', '1 · 0,5 rem', 'igual', 'Relleno lateral y separación con icono y chevron.'],
        ['glass-bg · glass-blur · shadow-float', 'blanco 46% · 32px', 'gris 34% · 32px', 'La lista usa la superficie de Popover.'],
        ['radius-group · inset-menu', '0,875 · 0,25 rem', 'igual', 'Radio y relleno de la lista; la opción sale de restarlos.'],
        ['size-row · inset-row · gap-stack', '2 · 0,75 · 0,125 rem', 'igual', 'Altura, relleno y separación de las opciones.'],
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Opción bajo el cursor o con foco; pulsada.'],
        ['tint', '= color del proyecto', 'igual', 'Check de la opción elegida.'],
        ['ink-3 · ink-disabled', '.56 · .72', '.6 · .42', 'Texto de ayuda, chevron y dato secundario; deshabilitado.'],
        ['float-offset · duration-float · duration-exit', '6px · 280 · 140 ms', 'igual', 'Distancia al campo, entrada y salida.'],
      ]}
    />
  );
}
