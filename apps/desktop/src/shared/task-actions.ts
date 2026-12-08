/**
 * Qué puede pedirse sobre una tarea del harness desde su ficha, y por qué. Puro: lo usan el main (que solo
 * envía al host una acción ofrecida) y el renderer (que la pinta). El harness sigue decidiendo: si rechaza, se ve.
 *
 * Las acciones son las de `phantom.control` del host: `run`, `cancel`, `recover`, `verify`, `stop` y `amend`.
 * `revise` no está: corregir un contrato exige el contrato nuevo completo y el host no lo acepta por esta vía.
 */
import type { HarnessTaskDocument } from './harness';

export const TASK_ACTIONS = ['run', 'cancel', 'recover', 'verify', 'stop', 'amend'] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];

export interface TaskActionChoice {
  action: TaskAction;
  /** El verbo del botón. */
  label: string;
  /** Por qué se ofrece, en una frase. */
  why: string;
  /** La que corresponde al `next` de la tarea; como mucho una. */
  primary: boolean;
  /** Destructiva: se confirma antes de enviarla. La frase dice qué se pierde. */
  confirm?: string;
  /** `amend` exige un motivo de una línea (8 a 300 caracteres) que queda en el historial del presupuesto. */
  needsReason?: boolean;
}

export interface TaskActionOffer {
  choices: TaskActionChoice[];
  /** Cuando el paso siguiente no puede darse desde la ficha: qué hacer en su lugar. */
  note?: string;
}

/** Motivo de `amend`: una línea, como lo valida el host antes de llamar a `phantom amend`. */
export function amendReasonProblem(reason: string): string | undefined {
  const text = reason.trim();
  if (text.length < 8 || text.length > 300) return 'Escribe un motivo de 8 a 300 caracteres';
  if (/[\u0000-\u001f\u007f-\u009f]/.test(text) || text.startsWith('-')) return 'El motivo va en una sola línea y no empieza por guion';
  return undefined;
}

const LIVE = ['running', 'verifying', 'recovering'];
const CANCEL: TaskActionChoice = {
  action: 'cancel', label: 'Cancelar tarea', primary: false, why: 'Cierra la tarea sin completarla.',
  confirm: 'La tarea queda cancelada y no vuelve a ejecutarse. Su registro y su evidencia se conservan.',
};

/** Las acciones que admite la tarea ahora. La primera marcada `primary` es la que pide su `next`. */
export function offerTaskActions(document: HarnessTaskDocument): TaskActionOffer {
  const { status, cause, contract } = document;
  if (document.parentTaskId) return { choices: [], note: 'Es una entrega de una card: se ejecuta, se cancela y se recupera desde su card.' };
  const run = document.run as (HarnessTaskDocument['run'] & { recovery?: { state?: string } | null }) | null;
  const runnable = contract.lane !== 'live';
  const retry = (why: string, primary: boolean): TaskActionChoice[] => runnable ? [{ action: 'run', label: status === 'ready' ? 'Ejecutar tarea' : 'Reintentar', primary, why }] : [];

  if (LIVE.includes(status)) {
    if (document.controller === 'gone' || document.controller === 'reused') {
      return { choices: [{ action: 'recover', label: 'Recuperar', primary: true, why: 'Su controlador ya no existe: recuperar reconcilia lo que dejó el intento y la deja lista para verificar o reintentar.' }] };
    }
    return { choices: [{
      action: 'stop', label: 'Detener', primary: false, why: 'Interrumpe el intento en curso.',
      confirm: 'El intento se interrumpe y la tarea queda bloqueada; lo que llevaba hecho se conserva en su workspace. Solo se detiene un controlador lanzado por este host.',
    }] };
  }
  if (status === 'ready') return { choices: [...retry('Está lista: el controlador la ejecuta con su contrato y su presupuesto.', true), CANCEL] };
  if (status !== 'blocked') return { choices: [] };

  // Recién recuperada (`phantom recover` reconcilió su último intento): lo que toca es comprobar lo que dejó. Se mira
  // el intento y no la causa: `interrupted` también cubre un intento abandonado (`recover --abandon`), que no deja
  // artefacto que verificar, y `reconciled` es justo lo que exige `phantom verify`.
  if (run?.recovery?.state === 'reconciled' && contract.lane !== 'inspect' && contract.checks.length > 0) {
    return { choices: [
      { action: 'verify', label: 'Verificar', primary: true, why: 'El intento se recuperó: verificar comprueba el artefacto que dejó, sin llamar al modelo.' },
      ...retry('Empieza un intento nuevo.', false), CANCEL,
    ] };
  }
  if (cause === 'budget') {
    // El host amplía tokens o turnos ×1,5 según lo que nombre el motivo; el tiempo no se amplía con `amend`.
    if (/tiempo|timeout|time budget/i.test(document.reason ?? '')) {
      return { choices: [...retry('Se agotó el tiempo: reintentar empieza un intento nuevo con el mismo límite.', false), CANCEL], note: 'El presupuesto de tiempo no se amplía: hace falta un contrato nuevo con más `timeoutMs` (`phantom create … --supersedes`).' };
    }
    return { choices: [
      { action: 'amend', label: 'Ampliar presupuesto', primary: true, needsReason: true, why: 'Se agotó el presupuesto: el host amplía ×1,5 el tope que se acabó (tokens o turnos) y deja constancia del motivo.' },
      ...retry('Reanuda con el presupuesto vigente.', false), CANCEL,
    ] };
  }
  if (cause === 'contract' || cause === 'judge') {
    return {
      choices: [...retry(cause === 'judge' ? 'Vuelve a ejecutar con el contrato vigente.' : 'Vuelve a intentar la admisión con el contrato vigente.', false), CANCEL],
      note: 'El paso siguiente es corregir el contrato (`phantom revise` o `phantom create … --supersedes`): se hace desde una sesión, no desde la ficha.',
    };
  }
  const why = cause === 'provider' ? 'Falló o se limitó el proveedor: reintenta cuando se libere.'
    : cause === 'work' ? 'La verificación falló: reintentar empieza un intento nuevo.'
    : cause === 'harness' ? 'Falló el harness: reintentar empieza un intento nuevo.'
    : 'Reintentar empieza un intento nuevo.';
  return { choices: [...retry(why, true), CANCEL] };
}
