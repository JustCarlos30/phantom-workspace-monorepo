import { useState } from 'react';
import { Dialog as AriaDialog, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { downloadTaskHtml } from './exportHtml';
import { shortId, type TaskRecord } from './model';
import { TaskDocument } from './TaskDocument';
import styles from './TaskSheet.module.css';

export interface TaskSheetProps {
  task: TaskRecord;
  isOpen: boolean;
  onClose: () => void;
  /** «Ver los cambios»: abre la hoja de revisión de la sesión dueña. Sin él, no se ofrece. */
  onOpenReview?: () => void;
  /** «Exportar»: por defecto descarga el `.html` autónomo. */
  onExport?: (task: TaskRecord) => void;
}

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      icon={copied ? 'check' : 'copy'}
      size="sm"
      aria-label={copied ? 'Copiado' : `Copiar ${command}`}
      onPress={() => {
        void navigator.clipboard?.writeText(command).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        });
      }}
    />
  );
}

/**
 * La ficha de una tarea o card sobre la mesa: lo que `phantom show` dice, para leer. Arriba qué es y cómo
 * está; si se paró, cómo destrabarla; luego objetivo, presupuesto, checks, fases con sus hijos, juez,
 * cambios, alcance y lo que conviene recordar. Esc la recoge. El mismo contenido sale como `.html`.
 *
 * @status alpha
 */
export function TaskSheet({ task, isOpen, onClose, onOpenReview, onExport }: TaskSheetProps) {
  const titleId = `task-${shortId(task.id)}`;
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
              <Button size="sm" variant="ghost" icon="download" onPress={() => (onExport ? onExport(task) : downloadTaskHtml(task))}>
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

