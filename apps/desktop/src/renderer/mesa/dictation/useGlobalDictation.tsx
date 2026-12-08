import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranscript, type Voice } from '@ds/patterns/mesa';
import { focusedTarget, type DictationTarget } from './dom';
import { DICTATION_SHORTCUT, isDictationShortcut } from './model';
import * as styles from './Dictation.css';

export interface GlobalDictation {
  /** Hay un dictado a un campo en curso (escuchando o transcribiendo): la isla y la sesión no lo toman como suyo. */
  active: boolean;
  /** El aviso de qué se está dictando y dónde. */
  status: ReactNode;
}

/**
 * Dictado al campo con foco (Ctrl+Shift+M): el campo de una sesión, una nota, una terminal o cualquier campo de
 * texto de la app. Usa el mismo micrófono y el mismo motor que «Hablar con Phantom» (`voice`). El destino queda
 * fijado al empezar; al terminar (el mismo atajo) el texto se escribe donde estaba el cursor, sin enviar nada.
 * Esc lo cancela sin escribir. El atajo solo existe dentro de la ventana: no se registra en el sistema.
 */
export function useGlobalDictation(voice: Voice, fail: (error: unknown) => void): GlobalDictation {
  const [target, setTarget] = useState<DictationTarget>();
  const started = useRef(false), cancelled = useRef(false);
  const state = useRef({ voice, target });
  state.current = { voice, target };

  const end = useCallback(() => { started.current = false; cancelled.current = false; setTarget(undefined); }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { voice: mic, target: pinned } = state.current;
      if (pinned && event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        cancelled.current = true;
        if (mic.listening) mic.toggle(); else if (!mic.transcribing) end();
        return;
      }
      if (!isDictationShortcut(event)) return;
      // La terminal y los campos no deben recibir la combinación como texto o como secuencia de control.
      event.preventDefault(); event.stopPropagation();
      if (pinned) { if (mic.listening) mic.toggle(); return; }
      if (mic.listening || mic.transcribing) { fail(new Error('Ya hay un dictado en curso: termínalo antes de empezar otro.')); return; }
      const next = focusedTarget();
      if ('reason' in next) { fail(new Error(next.reason)); return; }
      started.current = false; cancelled.current = false;
      setTarget(next); mic.toggle();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [end, fail]);

  /* El micrófono se abrió, se cerró y el motor ya entregó el texto: se escribe en el destino fijado. */
  useEffect(() => {
    if (!target) return;
    if (voice.listening || voice.transcribing) { started.current = true; return; }
    // Sin motor o sin micrófono no llegó a abrirse: `voice.problem` ya lo dice quien monta la voz.
    if (!started.current) { if (voice.problem) end(); return; }
    const text = voice.transcript.get().trim(), skip = cancelled.current || voice.problem !== undefined;
    end();
    if (skip || !text) return;
    if (!target.valid()) { fail(new Error(`El destino del dictado ya no está: no se escribió nada. Dijiste: «${text}»`)); return; }
    try { target.insert(text); } catch (error) { fail(error); }
  }, [target, voice.listening, voice.transcribing, voice.problem, voice.transcript, end, fail]);

  const active = target !== undefined;
  return { active, status: active ? <DictationStatus voice={voice} label={target.label} /> : null };
}

function DictationStatus({ voice, label }: { voice: Voice; label: string }) {
  const heard = useTranscript(voice.transcript);
  return (
    <div className={styles.pill} role="status" aria-live="polite">
      <span>
        {voice.transcribing ? `Escribiendo lo dictado en ${label}…` : voice.listening ? `Dictando en ${label}. ${DICTATION_SHORTCUT} termina y lo escribe; Esc cancela.` : `Abriendo el micrófono para dictar en ${label}…`}
      </span>
      {heard && !voice.transcribing ? <span className={styles.heard}>{heard}</span> : null}
    </div>
  );
}
