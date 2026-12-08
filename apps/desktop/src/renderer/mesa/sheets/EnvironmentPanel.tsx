/**
 * La hoja «Entorno» con su lectura: pide el entorno al abrir, tras cada acción y con «Actualizar». No se
 * actualiza sola (cada lectura lanza comandos de Docker en el host). Una lectura que llega tarde no pisa a
 * la siguiente.
 */
import { EnvironmentSheet, type EnvLoad } from '@ds/patterns/environment';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EnvironmentSource } from '../../data';

interface EnvironmentPanelProps {
  source: EnvironmentSource;
  isOpen: boolean;
  onClose: () => void;
  /** Proyecto de la mesa: si cambia con la hoja abierta, se vuelve a leer. */
  projectId: string;
  /** Abre una dirección como navegador en el lienzo. Sin objetos en el lienzo, no se ofrece. */
  onOpenInCanvas?: (url: string, title: string) => void;
  onOpenExternal?: (url: string) => void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function EnvironmentPanel({ source, isOpen, onClose, projectId, onOpenInCanvas, onOpenExternal }: EnvironmentPanelProps) {
  const [load, setLoad] = useState<EnvLoad>({ state: 'loading' });
  const turn = useRef(0);

  const read = useCallback(async () => {
    const mine = ++turn.current;
    setLoad((now) => (now.state === 'ready' ? { ...now, refreshing: true } : { state: 'loading' }));
    try {
      const snapshot = await source.read();
      if (mine === turn.current) setLoad({ state: 'ready', snapshot });
    } catch (error) {
      if (mine === turn.current) setLoad({ state: 'error', message: message(error) });
    }
  }, [source]);

  useEffect(() => {
    if (isOpen) void read();
    else {
      /* Cerrada no guarda nada: al abrir se lee de nuevo, no se enseña lo de antes como si fuera de ahora. */
      turn.current++;
      setLoad({ state: 'loading' });
    }
  }, [isOpen, projectId, read]);

  if (!isOpen) return null;
  return (
    <EnvironmentSheet
      key={projectId}
      load={load}
      isOpen
      onClose={onClose}
      onRefresh={() => void read()}
      onLogs={source.logs}
      onAction={async (project, service, action) => {
        /* Haya ido bien o mal, se relee: una acción de resultado ambiguo se comprueba, no se repite. */
        try {
          await source.act(project, service, action);
        } finally {
          await read();
        }
      }}
      onOpenInCanvas={onOpenInCanvas}
      onOpenExternal={onOpenExternal}
    />
  );
}
