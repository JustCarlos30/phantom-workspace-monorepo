/**
 * Qué ofrece el menú «Más» de una sesión según su estado. Puro: lo que el host rechazaría no se ofrece
 * (compactar con el turno en marcha o con cola; continuar con resumen fuera de Codex).
 */
import type { Session } from '@ds/patterns/session';

export type SessionMenuId = 'rename' | 'resume' | 'clear' | 'compact' | 'continue' | 'archive' | 'archived';

export interface SessionMenuItem {
  id: SessionMenuId;
  label: string;
  icon?: 'edit' | 'play' | 'plus' | 'layers' | 'external' | 'trash' | 'inbox';
  tone?: 'danger';
  isDisabled?: boolean;
}

export function sessionMenu(
  session: Pick<Session, 'provider' | 'running' | 'compacting' | 'queue' | 'messages'>,
  facts: { compaction: boolean; archived: number },
): SessionMenuItem[] {
  const busy = session.running === true || session.compacting === true;
  const queued = session.queue?.length ?? 0;
  const talked = session.messages.length > 0;
  return [
    { id: 'rename', label: 'Renombrar', icon: 'edit' },
    // La cola en pausa (turno detenido o fallido con mensajes en espera) se reanuda desde aquí.
    ...(queued > 0 && !busy ? [{ id: 'resume' as const, label: 'Reanudar la cola', icon: 'play' as const }] : []),
    // El host exige detener la respuesta antes de empezar de cero.
    { id: 'clear', label: 'Conversación nueva', icon: 'plus', isDisabled: busy || !talked },
    // Compactar pide sesión del proveedor, turno parado y cola vacía; Codex no compacta por este transporte.
    ...(facts.compaction ? [{ id: 'compact' as const, label: 'Compactar el contexto', icon: 'layers' as const, isDisabled: busy || queued > 0 || !talked }] : []),
    ...(session.provider === 'codex' ? [{ id: 'continue' as const, label: 'Continuar en una sesión nueva', icon: 'external' as const, isDisabled: busy || queued > 0 || !talked }] : []),
    { id: 'archive', label: 'Archivar', icon: 'trash', tone: 'danger' },
    ...(facts.archived > 0 ? [{ id: 'archived' as const, label: `Archivadas (${facts.archived})`, icon: 'inbox' as const }] : []),
  ];
}
