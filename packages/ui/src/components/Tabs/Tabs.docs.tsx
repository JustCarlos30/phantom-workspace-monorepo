import type { ReactNode } from 'react';
import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Status } from '../Status/Status';
import { Tab, TabList, TabPanel, Tabs, type TabsVariant } from './Tabs';

const texto = { margin: 0, color: 'var(--ph-ink-2)', font: 'var(--ph-type-support)' } as const;

function Nota({ children }: { children: ReactNode }) {
  return <p style={texto}>{children}</p>;
}

function Sesion({ variant, label }: { variant: TabsVariant; label: string }) {
  return (
    <Tabs variant={variant} defaultSelectedKey="cambios">
      <TabList aria-label={label}>
        <Tab id="terminal" icon="terminal">Terminal</Tab>
        <Tab id="cambios" count={14}>Cambios</Tab>
        <Tab id="agentes" count={2} countTone="attention">Agentes</Tab>
        <Tab id="archivos" isDisabled>Archivos</Tab>
      </TabList>
      <TabPanel id="terminal"><Nota>zsh en ~/phantom-workspace, rama main.</Nota></TabPanel>
      <TabPanel id="cambios"><Nota>14 archivos cambiados en feature/canvas respecto a main.</Nota></TabPanel>
      <TabPanel id="agentes"><Status status="attention">2 agentes esperan respuesta</Status></TabPanel>
      <TabPanel id="archivos"><Nota>Árbol del worktree.</Nota></TabPanel>
    </Tabs>
  );
}

export function TabsSpecimen() {
  return (
    <Specimen>
      <Section id="tabs-underline" title="Subrayado" lede="Secciones de un mismo panel. La lista descansa sobre una línea fina y el indicador, en el tinte del proyecto, se desliza de una pestaña a otra. Con icono, conteo y una pestaña deshabilitada.">
        <ThemePair>
          <Sesion variant="underline" label="Vistas de la sesión" />
        </ThemePair>
      </Section>

      <Section id="tabs-pill" title="Cápsula" lede="Conmutador de vistas compacto: pista hundida y un pulgar elevado que se desliza con un resorte leve, como un control segmentado.">
        <ThemePair>
          <Rows>
            <Sesion variant="pill" label="Vistas de la sesión, cápsula" />
            <Tabs variant="pill" defaultSelectedKey="dividido">
              <TabList aria-label="Vista del diff">
                <Tab id="unificado">Unificado</Tab>
                <Tab id="dividido">Dividido</Tab>
              </TabList>
              <TabPanel id="unificado"><Nota>Un solo carril con añadidos y borrados intercalados.</Nota></TabPanel>
              <TabPanel id="dividido"><Nota>Antes a la izquierda, después a la derecha.</Nota></TabPanel>
            </Tabs>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function TabsUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Tabs>
              <TabList aria-label="Ejemplo: secciones">
                <Tab id="a">Terminal</Tab>
                <Tab id="b" count={14}>Cambios</Tab>
                <Tab id="c">Agentes</Tab>
              </TabList>
            </Tabs>
          ),
          texto: 'Vistas hermanas del mismo objeto (una sesión), con nombres de una palabra.',
        },
        {
          ejemplo: (
            <Tabs variant="pill">
              <TabList aria-label="Ejemplo: conmutador">
                <Tab id="a">Unificado</Tab>
                <Tab id="b">Dividido</Tab>
              </TabList>
            </Tabs>
          ),
          texto: 'Cápsula para dos a cuatro modos de ver lo mismo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Tabs variant="pill">
              <TabList aria-label="Ejemplo: demasiadas">
                <Tab id="a">Terminal</Tab>
                <Tab id="b">Cambios</Tab>
                <Tab id="c">Agentes</Tab>
                <Tab id="d">Archivos</Tab>
                <Tab id="e">Registros</Tab>
                <Tab id="f">Ajustes</Tab>
              </TabList>
            </Tabs>
          ),
          texto: 'Seis opciones en una cápsula: a partir de cinco, subrayado o una lista lateral.',
        },
        {
          ejemplo: (
            <Tabs>
              <TabList aria-label="Ejemplo: acciones">
                <Tab id="a">Guardar</Tab>
                <Tab id="b">Publicar</Tab>
              </TabList>
            </Tabs>
          ),
          texto: 'Acciones como pestañas: una pestaña cambia de vista, no ejecuta nada.',
        },
      ]}
    />
  );
}

export function TabsTokens() {
  return (
    <TablaTokens
      label="Tokens de Tabs"
      filas={[
        ['ink-2 · ink · ink-disabled', '.45 · .20 · .72', '.74 · .96 · .42', 'Pestaña en reposo, seleccionada o con hover, y deshabilitada.'],
        ['tint', '= color del proyecto', 'igual', 'Indicador del subrayado.'],
        ['border · line', 'negro 10% · 1px', 'blanco 10% · 1px', 'Línea bajo la lista del subrayado.'],
        ['track · well-shadow', '.915 · sombra interior 7%', '.155 · sombra interior 45%', 'Pista hundida de la cápsula.'],
        ['thumb-raised · shadow-raised · control-highlight', 'blanco · sombra corta · brillo', '.31 · sombra corta · brillo', 'Pulgar elevado de la cápsula.'],
        ['fill · fill-press', '.925 · .875', '.26 · .235', 'Hover y pulsado de una pestaña sin seleccionar (cápsula).'],
        ['size-control · inset-menu', '2,25 · 0,25 rem', 'igual (2 rem en compacta)', 'Altura; relleno de la pista.'],
        ['radius-control · radius-mark', '0,625 · 0,375 rem', 'igual', 'Pista y pulgar, concéntricos.'],
        ['type-control · gap-inline · space-12', '500 14/20 · 0,5 · 0,75 rem', 'igual', 'Texto, separación con icono y conteo, relleno lateral.'],
        ['duration-float · ease-out · ease-spring', '280 ms', 'igual', 'Deslizamiento del indicador y del pulgar.'],
        ['focus-ring(-width)', '= tint · 2px', 'igual', 'Aro de teclado, hacia dentro.'],
      ]}
    />
  );
}
