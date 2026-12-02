import { Button } from '../Button/Button';
import { Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Notice } from './Notice';

const nada = () => {};

export function NoticeSpecimen() {
  return (
    <Specimen>
      <Section id="notice-tonos" title="Tonos" lede="Cuatro tonos, un solo fondo: elevado neutro con borde fino. El color vive en el icono y el título dice qué pasa.">
        <ThemePair>
          <Rows>
            <Notice tone="info" title="Hay una versión nueva de Phantom">La 0.6.0 se instalará al reiniciar. Tus sesiones se retoman solas.</Notice>
            <Notice tone="success" title="Worktree creado">feature/canvas en ~/phantom/canvas.</Notice>
            <Notice tone="warning" title="La rama va 12 commits por detrás de main">Actualízala antes de lanzar otro agente.</Notice>
            <Notice tone="danger" title="La terminal se cerró con código 137">El proceso se quedó sin memoria.</Notice>
          </Rows>
        </ThemePair>
      </Section>

      <Section id="notice-acciones" title="Acciones y cerrar" lede="Las acciones van bajo el texto, en tamaño pequeño; la principal en tinta. Cerrar es opcional y queda en la esquina.">
        <ThemePair>
          <Rows>
            <Notice
              tone="warning"
              title="El agente espera tu respuesta"
              actions={<><Button size="sm" variant="primary">Revisar</Button><Button size="sm" variant="ghost">Denegar</Button></>}
              onDismiss={nada}
            >
              Quiere ejecutar git push --force en feature/canvas.
            </Notice>
            <Notice tone="danger" title="No se pudo conectar con el contenedor" actions={<Button size="sm" icon="refresh">Reintentar</Button>}>
              Docker no responde en este equipo.
            </Notice>
            <Notice tone="info" title="Dictado por voz activado en esta sesión" onDismiss={nada} />
          </Rows>
        </ThemePair>
      </Section>

      <Section id="notice-forma" title="Solo título" lede="Si el título lo dice todo, basta. El icono se alinea con la primera línea aunque el texto ocupe varias.">
        <ThemePair>
          <Rows>
            <Notice tone="success" title="Cambios confirmados en main" />
            <Notice tone="info" icon="lock" title="Este worktree es de solo lectura">
              Lo abrió otro agente. Puedes ver el diff y la terminal, pero no escribir hasta que termine su encargo o lo detengas desde la barra de la sesión.
            </Notice>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function NoticeUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Notice tone="danger" title="No se pudo crear el worktree" actions={<Button size="sm" icon="refresh">Reintentar</Button>}>La rama feature/canvas ya existe.</Notice>,
          texto: 'Junto a lo que afecta, con qué pasó y cómo salir.',
        },
        {
          ejemplo: <Notice tone="warning" title="Sin conexión con el agente">Reintentando cada 5 segundos.</Notice>,
          texto: 'Fondo neutro; el color, solo en el icono.',
        },
      ]}
      no={[
        {
          ejemplo: <Notice tone="danger" title="Error" style={{ background: 'var(--ph-sys-red-soft)', borderColor: 'var(--ph-sys-red)' }}>Algo salió mal.</Notice>,
          texto: 'Fondo lavado de color y un título que no dice qué pasó.',
        },
        {
          ejemplo: <Notice tone="success" title="Copiado al portapapeles" />,
          texto: 'Confirmación pasajera dentro del contenido: eso es un toast, que flota y se va solo.',
        },
      ]}
    />
  );
}

export function NoticeTokens() {
  return (
    <TablaTokens
      label="Tokens de Notice"
      filas={[
        ['alert-<tono>-bg', '= bg-elevated (blanco)', '= bg-elevated (.23)', 'Fondo: elevado neutro en los cuatro tonos.'],
        ['alert-<tono>-border · line', '= border · 1px', '= border · 1px', 'Borde fino.'],
        ['alert-<tono>-solid', 'vivo del tono', 'vivo del tono', 'Icono de info, éxito y error: azul, verde o rojo.'],
        ['alert-warning-ink', '= amarillo de texto', '= amarillo de texto', 'Icono de aviso: el amarillo vivo no llega a 3:1 sobre blanco.'],
        ['shadow-raised · control-highlight', 'sombra corta · brillo', 'sombra corta · brillo', 'Plano elevado con relieve.'],
        ['ink · ink-2', '.20 · .45', '.96 · .74', 'Título; texto y botón de cerrar.'],
        ['type-control · type-support', '500 14/20 · 400 13/18', 'igual', 'Título y texto.'],
        ['inset-group · gap-related · gap-stack', '1 · 0,75 · 0,125 rem', 'igual', 'Relleno; icono–texto–acciones; título–texto.'],
        ['radius-group · radius-mark', '0,875 · 0,375 rem', 'igual', 'Aviso y botón de cerrar.'],
      ]}
    />
  );
}
