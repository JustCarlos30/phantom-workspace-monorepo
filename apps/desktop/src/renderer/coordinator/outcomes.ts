/**
 * Qué pasó con cada orden de mesa que pidió el coordinador, para contárselo en su siguiente turno. La mesa
 * ejecuta las órdenes después de que el agente termina de hablar: sin este registro no sabría si se hicieron,
 * fallaron, esperan el sí de Carlos o se rechazaron. Una entrada se cuenta cada vez que cambia y se olvida
 * cuando su resultado final ya viajó en un envío confirmado. Puro: sin React ni DOM; vive lo que la ventana.
 */
import type { MesaOrder } from '../../shared/mesa-orders';

export type OutcomeState = 'running' | 'approval' | 'done' | 'error' | 'rejected' | 'invalid';

interface Entry {
  projectId: string | null;
  turn: string;
  order?: MesaOrder;
  state: OutcomeState;
  note?: string;
  /** El resultado tal como viajó la última vez; ausente si nunca se contó. */
  reported?: string;
}

/** Una fila del bloque de estado. `resultado` es una frase cerrada: el agente la lee, no la interpreta la app. */
export interface OutcomeRow {
  turno: string;
  orden?: MesaOrder;
  resultado: string;
}

export interface OutcomeHandle {
  set(state: OutcomeState, note?: string): void;
}

const FINAL: readonly OutcomeState[] = ['done', 'error', 'rejected', 'invalid'];
const MAX = 40;

const wording = (entry: Entry): string => {
  switch (entry.state) {
    case 'running': return 'en curso';
    case 'approval': return 'espera el sí de Carlos: no se ha hecho';
    case 'done': return 'hecha';
    case 'error': return `falló: ${entry.note ?? 'sin motivo'}`;
    case 'rejected': return 'Carlos la rechazó: no se hizo';
    case 'invalid': return `no se ejecutó: ${entry.note ?? 'orden no válida'}`;
  }
};

export function createOutcomeLedger() {
  let entries: Entry[] = [];
  return {
    /** Anota una orden (o, sin `order`, un problema del bloque de órdenes) del turno `turn`. */
    add(projectId: string | null, turn: string, state: OutcomeState, order?: MesaOrder, note?: string): OutcomeHandle {
      const entry: Entry = { projectId, turn, state, ...(order ? { order } : {}), ...(note ? { note } : {}) };
      entries = [...entries, entry].slice(-MAX);
      return { set(next, text) { entry.state = next; if (text) entry.note = text; else delete entry.note; } };
    },
    /**
     * Lo que aún no se le ha contado al agente de este proyecto. `confirm` se llama cuando el envío que lo
     * llevaba se confirmó: hasta entonces todo sigue pendiente de contar.
     */
    pending(projectId: string | null): { rows: OutcomeRow[]; confirm(): void } {
      const batch = entries.filter((entry) => entry.projectId === projectId).map((entry) => ({ entry, said: wording(entry) })).filter(({ entry, said }) => entry.reported !== said);
      return {
        rows: batch.map(({ entry, said }) => ({ turno: entry.turn, ...(entry.order ? { orden: entry.order } : {}), resultado: said })),
        confirm() {
          for (const { entry, said } of batch) entry.reported = said;
          entries = entries.filter((entry) => !(FINAL.includes(entry.state) && entry.reported === wording(entry)));
        },
      };
    },
    size: () => entries.length,
  };
}

export type OutcomeLedger = ReturnType<typeof createOutcomeLedger>;
