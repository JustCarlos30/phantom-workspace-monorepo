/**
 * Cerrar una sesión o una terminal sin perder de vista lo que deja atrás. El host solo retira la copia de
 * trabajo y la rama cuando no se pierde nada; si hay cambios sin incorporar se quedan en disco, y antes la mesa
 * no lo decía. Aquí se pregunta primero (`closeCheck`): sin cambios se cierra como siempre; con ellos se pide
 * confirmación diciendo qué rama y qué carpeta se quedan, y se ofrece revisar. Fuera de `Mesa.tsx`, que solo cablea.
 */
import { Button } from '@ds/components/Button';
import { Dialog } from '@ds/components/Dialog';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { leftoverSummary, type SessionLeftover } from '../../../shared/session-review';
import * as styles from './CloseGuard.css';

export interface CloseGuardOptions {
  /** Lo que se quedaría en disco. Sin ella (la demo) se cierra sin preguntar. */
  check: ((id: string) => Promise<SessionLeftover | null>) | undefined;
  /** El cierre de verdad. */
  close(id: string): Promise<void>;
  titleOf(id: string): string;
  /** Abre la revisión de esa sesión; `undefined` si no se puede revisar desde la mesa (una terminal). */
  review(id: string): (() => void) | undefined;
}

export interface CloseGuard {
  /** Cierra, preguntando antes si deja algo en disco. `true` si se cerró; `false` si se decidió no cerrar. */
  request(id: string): Promise<boolean>;
  /** El diálogo de confirmación, si hay una pregunta abierta. */
  overlays: ReactNode;
}

interface Asking {
  id: string;
  title: string;
  /** `null`: no se pudo comprobar (el motivo va en `unknown`). */
  leftover: SessionLeftover | null;
  unknown?: string;
  settle(close: boolean): void;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export function useCloseGuard({ check, close, titleOf, review }: CloseGuardOptions): CloseGuard {
  /* Varias a la vez (cerrar una selección) se preguntan de una en una, en el orden en que llegaron. */
  const [queue, setQueue] = useState<readonly Asking[]>([]);
  const latest = useRef({ check, close, titleOf });
  latest.current = { check, close, titleOf };

  const request = useCallback(async (id: string): Promise<boolean> => {
    const { check: ask, close: run, titleOf: title } = latest.current;
    if (!ask) { await run(id); return true; }
    let leftover: SessionLeftover | null = null, unknown: string | undefined;
    try { leftover = await ask(id); } catch (error) { unknown = reason(error); }
    if (!leftover && unknown === undefined) { await run(id); return true; }
    const confirmed = await new Promise<boolean>((settle) => setQueue((all) => [...all, { id, title: title(id), leftover, unknown, settle }]));
    if (!confirmed) return false;
    await latest.current.close(id);
    return true;
  }, []);

  const asking = queue[0];
  const answer = (item: Asking, value: boolean) => {
    setQueue((all) => all.filter((other) => other !== item));
    item.settle(value);
  };
  const open = asking ? review(asking.id) : undefined;

  const overlays = asking ? (
    <Dialog
      isOpen
      role="alertdialog"
      size="md"
      onOpenChange={(next) => { if (!next) answer(asking, false); }}
      title={asking.leftover ? `¿Cerrar «${asking.title}» con cambios sin incorporar?` : `¿Cerrar «${asking.title}» sin saber si deja cambios?`}
      description={asking.leftover ? leftoverSummary(asking.leftover) : `No se pudo comprobar si tiene cambios sin incorporar (${asking.unknown}). Si los tiene, su copia y su rama se quedan en disco.`}
      actions={<>
        {/* Lo que deja cosas atrás no se confirma por accidente: el foco inicial va a volver. */}
        <Button variant="ghost" autoFocus onPress={() => answer(asking, false)}>Volver</Button>
        {asking.leftover && open ? <Button variant="secondary" onPress={() => { answer(asking, false); open(); }}>Revisar cambios</Button> : null}
        <Button variant="danger" onPress={() => answer(asking, true)}>{asking.leftover ? 'Cerrar y dejar en disco' : 'Cerrar'}</Button>
      </>}
    >
      {asking.leftover ? (
        <dl className={styles.left} aria-label="Lo que se queda en disco">
          <dt className={styles.term}>Rama</dt>
          <dd className={styles.value}>{asking.leftover.branch}</dd>
          <dt className={styles.term}>Copia</dt>
          <dd className={styles.value}>{asking.leftover.path}</dd>
        </dl>
      ) : null}
    </Dialog>
  ) : null;

  return { request, overlays };
}
