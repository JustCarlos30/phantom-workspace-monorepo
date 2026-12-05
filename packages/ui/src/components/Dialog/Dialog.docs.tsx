import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { Backdrop, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Select } from '../Select/Select';
import { BRANCHES, MODELS } from '../Select/Select.docs';
import { TextField } from '../TextField/TextField';
import { ConfirmDialog, Dialog } from './Dialog';
import { DialogSurface } from './Dialog.specimen';

const veil: CSSProperties = {
  display: 'flex',
  flex: 1,
  justifyContent: 'center',
  minWidth: 0,
  padding: 'var(--ph-inset-panel)',
  borderRadius: 'var(--ph-radius-mark)',
  background: 'var(--ph-bg-scrim)',
};
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 'var(--ph-gap-inline)' };

/** Velo fijo para enseñar la ventana sobre contenido atenuado. */
function Veil({ children }: { children: ReactNode }) {
  return <Backdrop><div style={veil}>{children}</div></Backdrop>;
}

/** Campos del diálogo «Nueva sesión»: el cuerpo de ejemplo de la página. */
export function NewSessionFields() {
  return (
    <>
      <TextField label="Nombre" placeholder="Migrar colas a NATS" defaultValue="Migrar colas a NATS" />
      <Select label="Rama base" options={BRANCHES} defaultSelectedKey="main" description="El worktree nuevo parte de esta rama." />
      <Select label="Modelo" options={MODELS} defaultSelectedKey="opus" />
    </>
  );
}

export function DialogSpecimen() {
  return (
    <Specimen>
      <Section id="dialog-confirmar" title="Confirmación destructiva" lede="Tamaño sm. El título lleva el verbo y el objeto, la descripción dice qué se pierde y el rojo va solo en el botón. El velo atenúa lo de detrás; la ventana es vidrio con el radio y el relleno mayores.">
        <ThemePair>
          <Veil>
            <DialogSurface size="sm" role="alertdialog" aria-label="Eliminar el worktree api-gateway">
              <Dialog.Header
                title="¿Eliminar el worktree api-gateway?"
                description="Se borran la carpeta y los 6 archivos con cambios sin confirmar. La rama feat/colas-nats se conserva."
              />
              <Dialog.Footer>
                <Button variant="ghost">Cancelar</Button>
                <Button variant="danger">Eliminar worktree</Button>
              </Dialog.Footer>
            </DialogSurface>
          </Veil>
        </ThemePair>
      </Section>

      <Section id="dialog-formulario" title="Con cuerpo" lede="Tamaño md, por composición: cabecera, cuerpo y pie. Las acciones van a la derecha, la principal al final y en tinta.">
        <ThemePair>
          <Veil>
            <DialogSurface size="md" role="dialog" aria-label="Nueva sesión">
              <Dialog.Header title="Nueva sesión" description="Crea un worktree y arranca un agente en él." />
              <Dialog.Body>
                <NewSessionFields />
              </Dialog.Body>
              <Dialog.Footer>
                <Button variant="ghost">Cancelar</Button>
                <Button variant="primary" icon="plus">Crear sesión</Button>
              </Dialog.Footer>
            </DialogSurface>
          </Veil>
        </ThemePair>
      </Section>

      <Section id="dialog-vivo" title="Entra con escala leve" lede="Ábrelos: el velo aparece y la ventana crece un poco con un rebote; salen más rápido. Esc o un clic en el velo cierran. En la destructiva, el foco empieza en Cancelar.">
        <Backdrop>
          <ConfirmDialog
            tone="danger"
            trigger={<Button variant="glass" shape="pill" icon="trash">Eliminar worktree</Button>}
            title="¿Eliminar el worktree api-gateway?"
            description="Se borran la carpeta y los 6 archivos con cambios sin confirmar. La rama feat/colas-nats se conserva."
            confirmLabel="Eliminar worktree"
          />
          <ConfirmDialog
            trigger={<Button variant="glass" shape="pill" icon="external">Publicar rama</Button>}
            title="¿Publicar feat/colas-nats en origin?"
            description="Sube 3 commits. Podrás abrir la solicitud de cambios después."
            confirmLabel="Publicar rama"
          />
          <Dialog
            trigger={<Button variant="glass" shape="pill" icon="plus">Nueva sesión</Button>}
            title="Nueva sesión"
            description="Crea un worktree y arranca un agente en él."
            actions={(close) => (
              <>
                <Button variant="ghost" onPress={close}>Cancelar</Button>
                <Button variant="primary" icon="plus" onPress={close}>Crear sesión</Button>
              </>
            )}
          >
            <NewSessionFields />
          </Dialog>
        </Backdrop>
      </Section>
    </Specimen>
  );
}

export function DialogUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={row}><Button variant="ghost">Cancelar</Button><Button variant="danger">Eliminar worktree</Button></div>, texto: 'Botones con el verbo de la acción; el rojo, solo en el que destruye.' },
        { ejemplo: <Chip icon="trash">¿Eliminar el worktree api-gateway?</Chip>, texto: 'El título nombra la acción y el objeto: se entiende sin leer nada más.' },
      ]}
      no={[
        { ejemplo: <div style={row}><Button variant="ghost">No</Button><Button variant="primary">Sí</Button></div>, texto: '«Sí» y «No»: obligan a releer la pregunta para saber qué hace cada uno.' },
        { ejemplo: <Chip icon="check">Rama publicada correctamente</Chip>, texto: 'Un diálogo para contar que algo salió bien: no pide decisión. Eso es un aviso.' },
        { ejemplo: <div style={row}><Button variant="danger">Eliminar</Button><Button variant="danger">Descartar cambios</Button></div>, texto: 'Dos acciones destructivas en la misma ventana: una decisión por diálogo.' },
      ]}
    />
  );
}

export function DialogTokens() {
  return (
    <TablaTokens
      label="Tokens de Dialog"
      filas={[
        ['bg-scrim · z-scrim', 'tinta 32% · 200', 'negro 56% · 200', 'Velo sobre lo de detrás y su nivel de apilado.'],
        ['glass-bg · glass-blur · glass-saturate', 'blanco 46% · 32px · 1,7', 'gris 34% · 32px · 1,7', 'Material de la ventana.'],
        ['glass-highlight · border · line', 'brillo 70% · negro 10% · 1px', 'brillo 14% · blanco 10% · 1px', 'Canto superior y borde fino.'],
        ['shadow-float', 'larga 16% + contacto 10%', 'larga 50% + contacto 40%', 'Sombra del plano flotante.'],
        ['bg-elevated', '1', '.23', 'Respaldo opaco si no hay backdrop-filter.'],
        ['radius-window · inset-window', '1,375 · 1,5 rem', 'igual', 'Radio y relleno de la ventana.'],
        ['width-dialog · width-dialog-sm', '33 · 24 rem', 'igual', 'Ancho de la ventana en `md` y `sm`.'],
        ['z-modal', '210', 'igual', 'Apilado de la ventana, sobre el velo.'],
        ['gap-group · gap-related · gap-inline', '1,25 · 0,75 · 0,5 rem', 'igual', 'Entre cabecera, cuerpo y pie; entre campos; entre botones.'],
        ['type-headline · type-body', '16/600 · 14/400', 'igual', 'Título y descripción.'],
        ['ink · ink-2', '.2 · .45', '.96 · .74', 'Título y descripción.'],
        ['danger-fill · on-danger', 'rojo .55 · blanco', 'igual', 'Botón de la confirmación destructiva.'],
        ['duration-float · ease-spring · scale-in', '280 ms · un rebote · .92', 'igual', 'Entrada: escala y opacidad.'],
        ['duration-exit · ease-in-out · scale-out', '140 ms · .96', 'igual', 'Salida, más rápida.'],
      ]}
    />
  );
}
