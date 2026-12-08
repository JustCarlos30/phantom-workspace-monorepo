/**
 * El lado del renderer del shell de escritorio, fuera de `Mesa.tsx`: ir al aviso que eligió una notificación
 * o la bandeja, y el botón «Iniciar host» del aviso de host apagado. Sin puente (Storybook, demo) no hace nada.
 */
import { Button } from '@ds/components/Button';
import { useEffect, useState, type ReactNode } from 'react';
import { attentionAlertId } from '../coordinator/alerts';
import type { HostServiceStatus } from '../../shared/shell';

/** Si el aviso ya no existe cuando llega la ventana, el destino caduca: no salta a algo que reaparezca después. */
const OPEN_TTL_MS = 10_000;

/**
 * Lleva a la mesa al aviso que pidió el main. `onAlert` es el mismo que resuelve un clic en la isla: cambia de
 * proyecto si hace falta y vuela a la sesión. Se reintenta mientras la lista de avisos aún no ha llegado.
 */
export function useShellNavigation(onAlert: (alertId: string) => boolean): void {
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    const shell = typeof window !== 'undefined' ? window.phantom?.shell : undefined;
    if (!shell) return;
    let mounted = true;
    void shell.takeOpenAttention().then((itemId) => { if (mounted && itemId) setPending(itemId); }).catch(() => undefined);
    const off = shell.onOpenAttention(setPending);
    return () => { mounted = false; off(); };
  }, []);
  useEffect(() => {
    if (!pending) return;
    if (onAlert(attentionAlertId(pending))) { setPending(null); return; }
    const timer = setTimeout(() => setPending(null), OPEN_TTL_MS);
    return () => clearTimeout(timer);
  }, [pending, onAlert]);
}

/**
 * «Iniciar host» para el aviso de host apagado: solo existe si la unidad de systemd del host está instalada,
 * porque es systemd quien lo arranca y lo posee. No da nada por hecho: si systemd falla se dice, y la conexión
 * llega por su propio camino. Devuelve `undefined` cuando no hay nada que ofrecer.
 */
export function useHostStart(off: boolean, fail: (error: unknown) => void): ReactNode {
  const [service, setService] = useState<HostServiceStatus>();
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    const shell = typeof window !== 'undefined' ? window.phantom?.shell : undefined;
    if (!shell || !off) return;
    let mounted = true;
    void shell.hostService().then((status) => { if (mounted) setService(status); }).catch(() => undefined);
    return () => { mounted = false; };
  }, [off]);
  if (!off || !service?.available) return undefined;
  const start = () => {
    setStarting(true);
    void window.phantom.shell.startHost().catch(fail).finally(() => setStarting(false));
  };
  return <Button size="sm" icon="play" isPending={starting} onPress={start}>Iniciar host</Button>;
}
