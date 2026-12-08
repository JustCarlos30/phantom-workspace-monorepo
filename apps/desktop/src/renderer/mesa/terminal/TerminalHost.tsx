/**
 * Una terminal montada: une la vista de xterm (`@ds/patterns/terminal`) con la salida de su PTY en el host.
 * Solo existe mientras el nodo está cerca y a la vista; al desmontarse, el main deja de reenviarle salida.
 */
import { Button } from '@ds/components/Button';
import { TerminalView, type TerminalNotice, type TerminalViewHandle, type TerminalViewProcess } from '@ds/patterns/terminal';
import { useEffect, useRef, useState } from 'react';
import type { TerminalSource } from '../../data/terminal';
import type { TerminalStream } from '../../data/terminal-stream';
import { TERMINAL_FONT, type TerminalDocument } from '../../../shared/terminal';

export interface TerminalHostProps {
  doc: TerminalDocument;
  source: TerminalSource;
  /** El nodo está seleccionado: la terminal toma el teclado. */
  active: boolean;
  fail(error: unknown): void;
}

export function TerminalHost({ doc, source, active, fail }: TerminalHostProps) {
  const handle = useRef<TerminalViewHandle>(null);
  const stream = useRef<TerminalStream | null>(null);
  const [status, setStatus] = useState<TerminalViewProcess>('connecting');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasSession = doc.sessionId != null;

  useEffect(() => {
    if (!hasSession) return;
    const link = source.open(doc.id, {
      replace: (data, size) => handle.current?.replace(data, size) ?? Promise.resolve(),
      write: (data) => handle.current?.write(data) ?? Promise.resolve(),
      onStatus: setStatus,
      onError: setError,
      /* La captura llega con el tamaño del PTY; al tenerla, la vista impone el de su caja. */
      onReady: () => handle.current?.fit(),
    });
    stream.current = link;
    void link.start();
    return () => {
      stream.current = null;
      link.dispose();
    };
    // Una sesión nueva en el mismo nodo es otra pantalla: se vuelve a enlazar.
  }, [source, doc.id, doc.sessionId, hasSession]);

  const restart = () => {
    setBusy(true);
    void source.restart(doc.id, handle.current?.size()).catch(fail).finally(() => setBusy(false));
  };
  const again = (
    <Button size="sm" variant="secondary" isDisabled={busy} onPress={restart}>
      Nueva sesión
    </Button>
  );

  /* Sin sesión manda lo que dice el host del nodo; con ella, lo que dice el enlace. */
  const process: TerminalViewProcess = hasSession ? status : doc.process === 'creating' ? 'connecting' : 'lost';
  let notice: TerminalNotice | undefined;
  if (!hasSession && doc.process === 'failed') notice = { tone: 'danger', text: doc.launchError ?? 'La terminal no pudo arrancar.', actions: again };
  else if (!hasSession && doc.process === 'none') notice = { text: 'Esta terminal no tiene un proceso.', actions: again };
  else if (error) {
    notice = {
      tone: 'danger',
      text: error,
      actions: (
        <Button size="sm" variant="secondary" onPress={() => void stream.current?.retry()}>
          Reconectar
        </Button>
      ),
    };
  } else if (process === 'offline') notice = { text: 'Host desconectado. Lo visible se conserva; la terminal se recupera sola cuando vuelva.' };
  else if (process === 'exited') notice = { text: `El proceso terminó${doc.exitCode != null ? ` (código ${doc.exitCode})` : ''}. El historial se conserva.`, actions: again };
  else if (process === 'lost') notice = { tone: 'danger', text: 'El proceso se perdió al reiniciarse el host. El historial se conserva.', actions: again };

  return (
    <TerminalView
      label={`Terminal de ${doc.title}`}
      handleRef={handle}
      process={process}
      place={{ branch: doc.branch, cwd: doc.cwd, note: doc.worktreeReason }}
      fontSize={doc.fontSize}
      minFontSize={TERMINAL_FONT.min}
      maxFontSize={TERMINAL_FONT.max}
      onFontSizeChange={(fontSize) => void source.configure(doc.id, { fontSize }).catch(fail)}
      onInput={(data) => {
        if (stream.current?.canWrite()) void source.write(doc.id, data).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
      }}
      onResize={(size) => {
        if (stream.current?.canWrite()) void source.resize(doc.id, size).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
      }}
      onStop={() => void source.stop(doc.id).catch(fail)}
      notice={notice}
      active={active}
    />
  );
}
