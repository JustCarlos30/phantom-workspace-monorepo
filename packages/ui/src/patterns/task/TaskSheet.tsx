import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog as AriaDialog, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { shortId, type TaskRecord } from './model';
import { TaskDocument } from './TaskDocument';
import * as styles from './TaskSheet.css';

export interface TaskSheetProps {
  task: TaskRecord;
  isOpen: boolean;
  onClose: () => void;
  /** «Ver los cambios»: abre la hoja de revisión de la sesión dueña. Sin él, no se ofrece. */
  onOpenReview?: () => void;
  /**
   * «Exportar»: por defecto descarga el `.html` autónomo, con el tema del ancestro `data-theme` más cercano
   * al botón (la hoja va en un portal: si ningún ancestro del portal lo fija, manda el de `<html>`).
   */
  onExport?: (task: TaskRecord) => void;
  /** Acciones reales del controlador aportadas por la app. */
  actions?: ReactNode;
}

/** Cuánto dura el «Copiado» antes de volver al icono de copiar. */
const COPIED_MS = 1600;

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Al desmontarse, el temporizador pendiente no debe tocar el estado de un componente que ya no está.
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <IconButton
      icon={copied ? 'check' : 'copy'}
      size="sm"
      aria-label={copied ? 'Copiado' : `Copiar ${command}`}
      onPress={() => {
        void navigator.clipboard?.writeText(command).then(() => {
          setCopied(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), COPIED_MS);
        });
      }}
    />
  );
}

/**
 * Exportar por defecto. `exportHtml` arrastra `react-dom/server`: se carga con `import()` al pulsar, para
 * que no entre en el bundle de la app. Devuelve la limpieza de la descarga (revoca la URL del blob), que la
 * hoja ejecuta al desmontarse.
 */
function useDefaultExport() {
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cleanup.current?.();
      cleanup.current = undefined;
    };
  }, []);
  return (task: TaskRecord, source: Element | null) => {
    void import('./exportHtml').then(({ downloadTaskHtml }) => {
      if (!mounted.current) return;
      cleanup.current?.();
      cleanup.current = downloadTaskHtml(task, { source });
    });
  };
}

/**
 * La ficha de una tarea o card sobre la mesa: lo que `phantom show` dice, para leer. Arriba qué es y cómo
 * está; si se paró, cómo destrabarla; luego objetivo, presupuesto, checks, fases con sus hijos, juez,
 * cambios, alcance y lo que conviene recordar. Esc la recoge. El mismo contenido sale como `.html`.
 *
 * @status alpha
 */
export function TaskSheet({ task, isOpen, onClose, onOpenReview, onExport, actions }: TaskSheetProps) {
  const titleId = `task-${shortId(task.id)}`;
  const exportHtml = useDefaultExport();
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable
      className={styles.overlay}
    >
      <Modal className={styles.sheet}>
        <AriaDialog className={styles.dialog} aria-labelledby={titleId}>
          <header className={styles.bar}>
            <span className={styles.bartitle}>{task.kind === 'card' ? 'Ficha de la card' : 'Ficha de la tarea'}</span>
            <div className={styles.tools}>
              {actions}
              <Button size="sm" variant="ghost" icon="download" onPress={(event) => (onExport ? onExport(task) : exportHtml(task, event.target))}>
                Exportar HTML
              </Button>
              <IconButton icon="x" size="sm" aria-label="Cerrar la ficha (Esc)" onPress={onClose} />
            </div>
          </header>
          <div className={styles.scroll}>
            <TaskDocument
              task={task}
              level={2}
              titleId={titleId}
              commandAction={(command) => <CopyCommand command={command} />}
              reviewAction={
                onOpenReview ? (
                  <Button size="sm" variant="secondary" icon="code" onPress={onOpenReview}>
                    Ver los cambios
                  </Button>
                ) : null
              }
            />
          </div>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
