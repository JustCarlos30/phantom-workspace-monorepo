import { type CSSProperties, useState } from 'react';
import { Button } from '../Button/Button';
import { Backdrop, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { createToastQueue, Toast, type ToastOptions, ToastRegion } from './Toast';

const stack: CSSProperties = { display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'flex-end', gap: 'var(--ph-gap-related)', minWidth: 0 };
const noop = () => {};

/** Avisos reales de la app, uno por tono. */
export const SAMPLES: Record<'success' | 'info' | 'warning' | 'danger', ToastOptions> = {
  success: { tone: 'success', title: 'Rama publicada', description: 'feat/colas-nats ya está en origin con 3 commits.', action: { label: 'Abrir solicitud', onPress: noop } },
  info: { tone: 'info', title: 'Sesión retomada', description: 'El agente sigue donde lo dejó en api-gateway.' },
  warning: { tone: 'warning', title: 'El agente espera tu respuesta', description: 'Pide permiso para ejecutar las migraciones.', action: { label: 'Ver', onPress: noop } },
  danger: { tone: 'danger', title: 'No se pudo conectar con el contenedor', description: 'La terminal de api-gateway se cerró. Se reintenta en 10 s.', action: { label: 'Reintentar', onPress: noop } },
};

/** Botones que lanzan avisos a una cola propia, con su región. */
export function ToastQueueDemo() {
  const [queue] = useState(() => createToastQueue());
  return (
    <>
      <Button variant="glass" shape="pill" icon="success" onPress={() => queue.add(SAMPLES.success)}>Rama publicada</Button>
      <Button variant="glass" shape="pill" icon="info" onPress={() => queue.add(SAMPLES.info)}>Sesión retomada</Button>
      <Button variant="glass" shape="pill" icon="warning" onPress={() => queue.add(SAMPLES.warning)}>Espera respuesta</Button>
      <Button variant="glass" shape="pill" icon="error" onPress={() => queue.add({ ...SAMPLES.danger, duration: 0 })}>Fallo que no se va solo</Button>
      <Button variant="glass" shape="pill" icon="x" onPress={() => queue.clear()}>Cerrar todos</Button>
      <ToastRegion queue={queue} />
    </>
  );
}

export function ToastSpecimen() {
  return (
    <Specimen>
      <Section id="toast-tonos" title="Tonos" lede="El aviso es siempre vidrio neutro: el tono colorea solo el icono. Título en una línea, una frase de apoyo y, como mucho, una acción. Aquí fijos, apilados como en la región.">
        <ThemePair>
          <Backdrop>
            <div style={stack}>
              <Toast tone="success" title={SAMPLES.success.title} action={SAMPLES.success.action} onDismiss={noop}>{SAMPLES.success.description}</Toast>
              <Toast tone="info" title={SAMPLES.info.title} onDismiss={noop}>{SAMPLES.info.description}</Toast>
              <Toast tone="warning" title={SAMPLES.warning.title} action={SAMPLES.warning.action} onDismiss={noop}>{SAMPLES.warning.description}</Toast>
              <Toast tone="danger" title={SAMPLES.danger.title} action={SAMPLES.danger.action} onDismiss={noop}>{SAMPLES.danger.description}</Toast>
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="toast-minimo" title="Lo mínimo" lede="Solo el título basta para lo que no necesita explicación. Sin onDismiss no lleva botón de cerrar.">
        <ThemePair>
          <Backdrop>
            <div style={stack}>
              <Toast tone="success" title="Ruta copiada" />
              <Toast tone="info" title="Worktree creado" onDismiss={noop} />
            </div>
          </Backdrop>
        </ThemePair>
      </Section>

      <Section id="toast-cola" title="Cola" lede="Lánzalos: entran por la derecha, abajo a la derecha de la ventana, el más nuevo al final; se van solos a los 5 s y salen por donde entraron. El contador se detiene con el cursor encima. Si hay más de cuatro, sale el más antiguo.">
        <Backdrop>
          <ToastQueueDemo />
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function ToastUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Toast tone="success" title="Rama publicada" action={{ label: 'Abrir solicitud', onPress: noop }}>feat/colas-nats ya está en origin.</Toast>, texto: 'Contar algo que ya pasó, con una acción opcional para seguir.' },
        { ejemplo: <Toast tone="danger" title="No se pudo conectar con el contenedor" action={{ label: 'Reintentar', onPress: noop }} onDismiss={noop} />, texto: 'Un fallo en segundo plano: queda hasta que se cierra y ofrece reintentar.' },
      ]}
      no={[
        { ejemplo: <Toast tone="warning" title="¿Descartar los cambios sin confirmar?" action={{ label: 'Descartar', onPress: noop }} />, texto: 'Una decisión que no puede perderse: el aviso se va solo. Eso es un diálogo.' },
        { ejemplo: <Toast tone="info" title="El nombre de la rama no puede llevar espacios" />, texto: 'Un error de un campo: va junto al campo, no en la esquina de la ventana.' },
      ]}
    />
  );
}

export function ToastTokens() {
  return (
    <TablaTokens
      label="Tokens de Toast"
      filas={[
        ['glass-bg · glass-blur · glass-saturate', 'blanco 46% · 32px · 1,7', 'gris 34% · 32px · 1,7', 'Material del aviso.'],
        ['glass-highlight · border · line · shadow-float', 'brillo 70% · negro 10% · 1px', 'brillo 14% · blanco 10% · 1px', 'Canto, borde y sombra del plano flotante.'],
        ['bg-elevated', '1', '.23', 'Respaldo opaco si no hay backdrop-filter.'],
        ['alert-info-solid · -success- · -danger-', '= sys-blue · green · red', 'igual', 'Color del icono de info, éxito y error.'],
        ['alert-warning-ink', '= amarillo de texto', '= amarillo de texto', 'Icono de aviso: el amarillo vivo no llega a 3:1 sobre vidrio claro.'],
        ['radius-group · inset-group', '0,875 · 1 rem', 'igual', 'Radio y relleno.'],
        ['width-toast', '22,5 rem', 'igual', 'Ancho del aviso.'],
        ['z-toast', '300', 'igual', 'Apilado de la región: sobre las ventanas, bajo los tooltips.'],
        ['gap-related · gap-stack', '0,75 · 0,125 rem', 'igual', 'Entre icono, texto y cerrar; entre título y texto; entre avisos.'],
        ['type-control · type-support', '14/500 · 13/400', 'igual', 'Título y texto.'],
        ['ink · ink-2', '.2 · .45', '.96 · .74', 'Título y texto.'],
        ['inset-window', '1,5 rem', 'igual', 'Margen de la región respecto a la ventana.'],
        ['toast-shift', '1,5 rem', 'igual', 'Desplazamiento de entrada y salida, por la derecha.'],
        ['duration-float · ease-spring', '280 ms · un rebote', 'igual', 'Entrada.'],
        ['duration-exit · ease-in-out', '140 ms', 'igual', 'Salida, más rápida.'],
      ]}
    />
  );
}
