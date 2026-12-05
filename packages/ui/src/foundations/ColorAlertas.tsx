import { Button } from '../components/Button/Button';
import { Dialog } from '../components/Dialog/Dialog';
import { DialogSurface } from '../components/Dialog/Dialog.specimen';
import { Backdrop } from '../components/docs/Specimen';
import type { IconName } from '../components/Icon/icons';
import { Notice, type NoticeTone } from '../components/Notice/Notice';
import { Surface } from '../components/Surface/Surface';
import { Toast } from '../components/Toast/Toast';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';
import './color-extra.specimen.css';

const ALERTS: { tone: NoticeTone; title: string; text: string; action: string }[] = [
  { tone: 'info', title: 'Sesión terminada', text: '«Radar Git» salió con código 0 hace 2 min.', action: 'Ver salida' },
  { tone: 'success', title: 'Rama fusionada', text: 'feature/color se fusionó en main sin conflictos.', action: 'Ver commit' },
  { tone: 'warning', title: 'Rama con conflictos', text: 'feature/color tiene 3 archivos en conflicto con main.', action: 'Resolver' },
  { tone: 'danger', title: 'Host desconectado', text: 'Se perdió la conexión con build-01. Las sesiones remotas están en pausa.', action: 'Reconectar' },
];

/* Peligro y éxito llevan su icono propio; información y aviso, el del tono. */
const ICONO: Record<NoticeTone, IconName> = { info: 'info', success: 'success', warning: 'warning', danger: 'error' };

const nada = () => undefined;

function Inline() {
  return (
    <div className="cx-stack">
      {ALERTS.map((x) => (
        <Notice key={x.tone} tone={x.tone} icon={ICONO[x.tone]} title={x.title} actions={<Button size="sm">{x.action}</Button>}>
          {x.text}
        </Notice>
      ))}
    </div>
  );
}

/* El aviso flotante es vidrio: se enseña sobre un fondo con color para que tenga qué recoger. */
function Toasts() {
  return (
    <Backdrop>
      <div className="cx-stack">
        {ALERTS.map((x) => (
          <Toast key={x.tone} tone={x.tone} title={x.title} action={{ label: x.action, onPress: nada }}>
            {x.text}
          </Toast>
        ))}
      </div>
    </Backdrop>
  );
}

function Confirm({ destructive }: { destructive?: boolean }) {
  return (
    <Backdrop>
      <div className="cx-veil">
        {destructive ? (
          <DialogSurface size="sm" role="alertdialog" aria-label="¿Descartar cambios sin guardar?">
            <Dialog.Header
              title="¿Descartar cambios sin guardar?"
              description="tokens.css tiene 12 líneas modificadas. Esta acción no se puede deshacer."
            />
            <Dialog.Footer>
              <Button variant="ghost">Cancelar</Button>
              <Button variant="danger">Descartar</Button>
            </Dialog.Footer>
          </DialogSurface>
        ) : (
          <DialogSurface size="sm" role="alertdialog" aria-label="¿Cerrar la sesión «Radar Git»?">
            <Dialog.Header
              title="¿Cerrar la sesión «Radar Git»?"
              description="El proceso seguirá en el host y podrás retomarla desde Sesiones."
            />
            <Dialog.Footer>
              <Button variant="ghost">Cancelar</Button>
              <Button variant="primary">Cerrar sesión</Button>
            </Dialog.Footer>
          </DialogSurface>
        )}
      </div>
    </Backdrop>
  );
}

export function ColorAlertas() {
  return (
    <div className="spec spec-root">
      <Section id="spec-a-linea" title="Aviso en línea" lede="Dentro del contenido al que se refiere. Fondo y borde neutros, sin lavados; el tono lo llevan el icono vivo y el título, nunca solo el color.">
        <ThemePair>
          <Inline />
        </ThemePair>
      </Section>

      <Section id="spec-a-toast" title="Aviso flotante" lede="Flota en vidrio con sombra larga, sobre lo que haya detrás; solo el icono lleva el color del tono.">
        <ThemePair>
          <Toasts />
        </ThemePair>
      </Section>

      <Section id="spec-a-dialogo" title="Diálogo de confirmación" lede="Sobre el velo. El neutro confirma con la acción en tinta; el destructivo, en rojo profundo con texto blanco, y el rojo va solo en el botón.">
        <ThemePair>
          <div className="cx-stack">
            <Confirm />
            <Confirm destructive />
          </div>
        </ThemePair>
      </Section>
    </div>
  );
}

export function AlertasUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Notice className="cx-fill" tone="warning" title="Rama con conflictos" />,
          texto: 'Aviso sobre fondo neutro: el tono lo llevan el icono vivo y el título.',
        },
        {
          ejemplo: <Button variant="danger">Descartar</Button>,
          texto: 'Solo la acción destructiva de un diálogo va en rojo: danger-fill con texto on-danger.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface className="cx-fill" radius="group" inset="group" style={{ background: 'var(--ph-sys-yellow-soft)' }}>
              Rama con conflictos
            </Surface>
          ),
          texto: 'Aviso con fondo de color y sin icono: el color informa solo.',
        },
        {
          ejemplo: <Toast tone="info" title="Host desconectado" />,
          texto: 'Un error con el tono de información: el tono debe coincidir con la gravedad.',
        },
      ]}
    />
  );
}

export function AlertasTokens() {
  return (
    <TablaTokens
      label="Tokens de alertas"
      filas={[
        ['alert-<tono>-bg', '= bg-elevated', '= bg-elevated', 'Fondo del aviso en línea, neutro en los cuatro tonos.'],
        ['alert-<tono>-border', '= border', '= border', 'Borde del aviso.'],
        ['alert-<tono>-solid', '= sys-<color>', '= sys-<color>', 'Icono vivo del aviso, en línea y flotante.'],
        ['alert-<tono>-ink', '= sys-<color>-text', '= sys-<color>-text', 'Texto de tono, cuando el tono va en una palabra.'],
        ['danger-fill · on-danger', '.55 .21 25 · blanco', '.55 .21 25 · blanco', 'Relleno y texto del botón destructivo.'],
      ]}
    />
  );
}
