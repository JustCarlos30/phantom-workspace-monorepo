import { Section, TablaTokens, ThemePair, ToneIcon, Uso, type Tone } from './ColorKit';
import './specimen.css';

const ALERTS: { tone: Tone; name: string; title: string; text: string; action: string }[] = [
  { tone: 'info', name: 'Información', title: 'Sesión terminada', text: '«Radar Git» salió con código 0 hace 2 min.', action: 'Ver salida' },
  { tone: 'success', name: 'Éxito', title: 'Rama fusionada', text: 'feature/color se fusionó en main sin conflictos.', action: 'Ver commit' },
  { tone: 'warning', name: 'Aviso', title: 'Rama con conflictos', text: 'feature/color tiene 3 archivos en conflicto con main.', action: 'Resolver' },
  { tone: 'danger', name: 'Peligro', title: 'Host desconectado', text: 'Se perdió la conexión con build-01. Las sesiones remotas están en pausa.', action: 'Reconectar' },
];

const tv = (tone: Tone, part: string) => `var(--ph-alert-${tone}-${part})`;

function Inline() {
  return (
    <div className="spec-stack">
      {ALERTS.map((x) => (
        <div
          key={x.tone}
          className="spec-alert"
          role={x.tone === 'danger' ? 'alert' : 'status'}
          style={{ background: tv(x.tone, 'bg'), borderColor: tv(x.tone, 'border') }}
        >
          <span className="spec-alert-icon" style={{ color: tv(x.tone, 'solid') }}>
            <ToneIcon tone={x.tone} />
          </span>
          <div className="spec-alert-body">
            <p className="spec-alert-title">{x.title}</p>
            <p className="spec-alert-text">{x.text}</p>
          </div>
          <button type="button" className="spec-text-btn">{x.action}</button>
        </div>
      ))}
    </div>
  );
}

function Toasts() {
  return (
    <div className="spec-stack">
      {ALERTS.map((x) => (
        <div key={x.tone} className="spec-toast" role="status">
          <span className="spec-alert-icon" style={{ color: tv(x.tone, 'ink') }}>
            <ToneIcon tone={x.tone} />
          </span>
          <div className="spec-alert-body">
            <p className="spec-alert-title">{x.title}</p>
            <p className="spec-alert-text">{x.text}</p>
          </div>
          <button type="button" className="spec-text-btn">{x.action}</button>
        </div>
      ))}
    </div>
  );
}

function Dialog({ destructive }: { destructive?: boolean }) {
  const id = `spec-dlg-${destructive ? 'd' : 'n'}`;
  return (
    <div className="spec-scrim-demo spec-scrim-demo-tall">
      <div className="spec-scrim-content" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="spec-scrim">
        <div className="spec-dialog" role="dialog" aria-labelledby={id}>
          {destructive ? (
            <>
              <div className="spec-dialog-head">
                <span className="spec-alert-icon" style={{ color: tv('danger', 'ink') }}>
                  <ToneIcon tone="warning" />
                </span>
                <h3 className="spec-alert-title" id={id}>¿Descartar cambios sin guardar?</h3>
              </div>
              <p className="spec-alert-text">tokens.css tiene 12 líneas modificadas. Esta acción no se puede deshacer.</p>
            </>
          ) : (
            <>
              <h3 className="spec-alert-title" id={id}>¿Cerrar la sesión «Radar Git»?</h3>
              <p className="spec-alert-text">El proceso seguirá en el host y podrás retomarla desde Sesiones.</p>
            </>
          )}
          <div className="spec-dialog-actions">
            <button type="button" className="spec-btn spec-btn-secondary">Cancelar</button>
            {destructive ? (
              <button type="button" className="spec-btn spec-btn-danger">Descartar</button>
            ) : (
              <button type="button" className="spec-btn spec-btn-primary">Cerrar sesión</button>
            )}
          </div>
        </div>
      </div>
    </div>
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

      <Section id="spec-a-toast" title="Aviso flotante" lede="Sobre bg-elevated con sombra suave; solo el icono lleva el color del tono.">
        <ThemePair>
          <Toasts />
        </ThemePair>
      </Section>

      <Section id="spec-a-dialogo" title="Diálogo de confirmación" lede="Sobre el velo. El neutro confirma con la acción en tinta; el destructivo, en sys-red vivo con texto oscuro legible.">
        <ThemePair>
          <div className="spec-stack">
            <Dialog />
            <Dialog destructive />
          </div>
        </ThemePair>
      </Section>
    </div>
  );
}

const w = { flex: '1 1 220px' };

export function AlertasUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="spec-alert" role="status" style={{ ...w, background: tv('warning', 'bg') }}>
              <span className="spec-alert-icon" style={{ color: tv('warning', 'solid') }}><ToneIcon tone="warning" /></span>
              <div className="spec-alert-body"><p className="spec-alert-title">Rama con conflictos</p></div>
            </div>
          ),
          texto: 'Aviso sobre fondo neutro: el tono lo llevan el icono vivo y el título.',
        },
        {
          ejemplo: <button type="button" className="spec-btn spec-btn-danger">Descartar</button>,
          texto: 'Solo la acción destructiva de un diálogo va en sys-red vivo, con texto on-sys.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="spec-alert" style={{ ...w, background: 'var(--ph-sys-yellow-soft)' }}>
              <div className="spec-alert-body"><p className="spec-alert-title">Rama con conflictos</p></div>
            </div>
          ),
          texto: 'Aviso con fondo de color y sin icono: el color informa solo.',
        },
        {
          ejemplo: (
            <div className="spec-toast" style={w}>
              <span className="spec-alert-icon" style={{ color: tv('info', 'ink') }}><ToneIcon tone="info" /></span>
              <div className="spec-alert-body"><p className="spec-alert-title">Host desconectado</p></div>
            </div>
          ),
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
        ['alert-<tono>-bg', '= bg-elevated', '= bg-elevated', 'Fondo del aviso, neutro en los cuatro tonos.'],
        ['alert-<tono>-border', '= border', '= border', 'Borde del aviso.'],
        ['alert-<tono>-ink', '= sys-<color>-text', '= sys-<color>-text', 'Icono de aviso flotante y texto de tono.'],
        ['alert-<tono>-solid', '= sys-<color>', '= sys-<color>', 'Icono vivo del aviso en línea.'],
        ['on-sys', '.14 .004 265', '.14 .004 265', 'Texto del botón destructivo.'],
      ]}
    />
  );
}
