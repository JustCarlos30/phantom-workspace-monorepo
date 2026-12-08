/**
 * Pide un nombre nuevo para el proyecto o el espacio en pantalla. Guarda al confirmar; si el host lo rechaza,
 * el motivo se queda en el campo y el diálogo no se cierra como si hubiera salido bien.
 */
import { Button } from '@ds/components/Button';
import { Dialog } from '@ds/components/Dialog';
import { TextField } from '@ds/components/TextField';
import { useState } from 'react';
import { cleanName, LAYOUT_LIMITS } from '../../shared/layout';

export interface RenameTarget {
  /** Qué se renombra, para el título: «proyecto» o «espacio». */
  what: 'proyecto' | 'espacio';
  name: string;
  save(name: string): Promise<void>;
}

export function RenameDialog({ target, onClose }: { target: RenameTarget; onClose(): void }) {
  const [value, setValue] = useState(target.name);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const next = cleanName(value);
  const submit = () => {
    if (!next || saving) return;
    if (next === target.name) return onClose();
    setSaving(true);
    setProblem(undefined);
    target.save(next).then(onClose, (error: unknown) => {
      setSaving(false);
      setProblem(error instanceof Error ? error.message : String(error));
    });
  };
  return (
    <Dialog
      isOpen
      size="sm"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Renombrar ${target.what}`}
      description={target.what === 'proyecto' ? 'Cambia el nombre que se ve en Phantom. La carpeta no se toca.' : 'Sus sesiones y objetos siguen dentro.'}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" isDisabled={!next || saving} onPress={submit}>
            Renombrar
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          autoFocus
          aria-label={`Nombre del ${target.what}`}
          value={value}
          onChange={setValue}
          maxLength={LAYOUT_LIMITS.name}
          isInvalid={problem !== undefined}
          errorMessage={problem}
        />
      </form>
    </Dialog>
  );
}
