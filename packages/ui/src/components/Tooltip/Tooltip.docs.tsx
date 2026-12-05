import type { CSSProperties } from 'react';
import { Button } from '../Button/Button';
import { Backdrop, Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Tooltip } from './Tooltip';
import { TooltipBubble } from './Tooltip.specimen';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ph-float-offset)' };
const stage: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 'var(--ph-gap-section)' };

export function TooltipSpecimen() {
  return (
    <Specimen>
      <Section id="tooltip-material" title="Material" lede="Vidrio oscuro en los dos temas: pequeño, con texto micro y más opaco que un menú para leerse sobre cualquier fondo. Sin flecha: la cercanía al control (6 px) basta. Aquí abiertos y fijos.">
        <ThemePair>
          <Backdrop>
            <div style={stage}>
              <div style={column}>
                <TooltipBubble content="Nueva sesión" />
                <IconButton variant="glass" shape="pill" icon="plus" aria-label="Nueva sesión" />
              </div>
              <div style={column}>
                <TooltipBubble content="Buscar en el proyecto" shortcut="⌘K" />
                <IconButton variant="glass" shape="pill" icon="search" aria-label="Buscar en el proyecto" />
              </div>
              <div style={column}>
                <TooltipBubble content="Ocultar barra lateral" shortcut="⌘B" />
                <IconButton variant="glass" shape="pill" icon="sidebar" aria-label="Ocultar barra lateral" />
              </div>
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="tooltip-opaco" title="Sobre paneles" lede="Encima de una superficie opaca se sigue leyendo igual: oscuro sobre claro y, en el tema oscuro, separado del fondo por el borde y el brillo superior.">
        <ThemePair>
          <Cases label="Sobre superficie opaca">
            <Case name="content"><TooltipBubble content="Detener agente" /></Case>
            <Case name="shortcut"><TooltipBubble content="Abrir terminal" shortcut="⌘T" /></Case>
            <Case name="texto largo"><TooltipBubble content="feat/colas-nats lleva 3 commits sin publicar en origin" /></Case>
          </Cases>
        </ThemePair>
      </Section>

      <Section id="tooltip-vivo" title="Aparece con pausa" lede="Pasa el cursor o recorre con Tab. El primero espera 600 ms; una vez visto uno, los vecinos salen al momento. Con teclado no hay espera.">
        <Backdrop>
          <Tooltip content="Nueva sesión" shortcut="⌘N">
            <IconButton variant="glass" shape="pill" icon="plus" aria-label="Nueva sesión" />
          </Tooltip>
          <Tooltip content="Buscar en el proyecto" shortcut="⌘K">
            <IconButton variant="glass" shape="pill" icon="search" aria-label="Buscar en el proyecto" />
          </Tooltip>
          <Tooltip content="Abrir terminal" shortcut="⌘T" placement="bottom">
            <IconButton variant="glass" shape="pill" icon="terminal" aria-label="Abrir terminal" />
          </Tooltip>
          <Tooltip content="feat/colas-nats lleva 3 commits sin publicar" placement="right">
            <Button variant="glass" shape="pill" icon="branch">feat/colas-nats</Button>
          </Tooltip>
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function TooltipUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={column}><TooltipBubble content="Detener agente" /><IconButton icon="stop" aria-label="Detener agente" /></div>, texto: 'Nombrar un botón de solo icono, con las mismas palabras que su nombre accesible.' },
        { ejemplo: <TooltipBubble content="Buscar" shortcut="⌘K" />, texto: 'Enseñar el atajo de una acción que ya está a la vista.' },
      ]}
      no={[
        { ejemplo: <div style={column}><TooltipBubble content="Retomar" /><Button icon="play">Retomar</Button></div>, texto: 'Repetir el texto que el botón ya lleva escrito.' },
        { ejemplo: <TooltipBubble content="Eliminar borra el worktree y sus cambios sin confirmar. No se puede deshacer." />, texto: 'Información imprescindible: en táctil no aparece y nadie la busca ahí.' },
      ]}
    />
  );
}

export function TooltipTokens() {
  return (
    <TablaTokens
      label="Tokens de Tooltip"
      filas={[
        ['tooltip-bg', '.24 al 92%', '.30 al 92%', 'Vidrio oscuro en los dos temas; el elemento fija data-theme="dark" para tinta y borde.'],
        ['glass-blur · glass-saturate', '32px · 1,7', 'igual', 'Desenfoque de lo de detrás.'],
        ['glass-highlight · border · line', 'brillo 14% · blanco 10% · 1px', 'igual', 'Canto superior y borde, del tema oscuro.'],
        ['shadow-raised', 'contacto 50%', 'igual', 'Sombra corta: es pequeño y va pegado al control.'],
        ['ink · ink-3', '.96 · .6', 'igual', 'Texto y atajo (un `Kbd` sin relieve), del tema oscuro.'],
        ['type-micro · type-code', '12/500 · mono 13', 'igual', 'Texto y atajo.'],
        ['space-4 · space-8 · gap-related', '0,25 · 0,5 · 0,75 rem', 'igual', 'Relleno y separación con el atajo.'],
        ['radius-mark', '0,375 rem', 'igual', 'Radio.'],
        ['width-tooltip', '15 rem', 'igual', 'Ancho máximo: a partir de ahí el texto parte línea.'],
        ['z-tooltip', '400', 'igual', 'Apilado: por encima de todo lo demás.'],
        ['float-offset', '6px', 'igual', 'Distancia al control.'],
        ['scale-in · scale-out', '.92 · .96', 'igual', 'Escala desde la que entra y hasta la que sale.'],
        ['duration-float · duration-exit', '280 · 140 ms', 'igual', 'Entrada desde el control y salida.'],
      ]}
    />
  );
}
