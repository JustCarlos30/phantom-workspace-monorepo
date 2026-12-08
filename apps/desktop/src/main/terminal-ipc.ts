/**
 * Canales IPC de las terminales. Operaciones concretas por nodo: el renderer nunca nombra una sesión del host
 * ni envía un RPC genérico. Todo lo que llega se valida antes de pedirle nada al host.
 */
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { sessionPlaceSchema } from './layout';
import { terminalChangeSchema, terminalDecisionSchema, terminalInputSchema, terminalSizeSchema, type TerminalController } from './terminals';

export interface TerminalIpc {
  ipc: Pick<IpcMain, 'handle'>;
  /** Rechaza remitentes ajenos a las ventanas de la app. */
  requireSender(event: IpcMainInvokeEvent): void;
  identifier(id: unknown): string;
  controller(): TerminalController | undefined;
}

export function registerTerminalIpc({ ipc, requireSender, identifier, controller }: TerminalIpc) {
  const now = () => { const current = controller(); if (!current) throw new Error('Las terminales aún no arrancaron'); return current; };
  const size = (value: unknown) => value === undefined ? undefined : terminalSizeSchema.parse(value);
  ipc.handle('terminal:snapshot', event => { requireSender(event); return controller()?.snapshot() ?? null; });
  ipc.handle('terminal:create', (event, value: unknown, place: unknown) => { requireSender(event); return now().create(size(value), place === undefined ? undefined : sessionPlaceSchema.parse(place)); });
  ipc.handle('terminal:restart', (event, id: unknown, value: unknown) => { requireSender(event); return now().restart(identifier(id), size(value)); });
  ipc.handle('terminal:attach', (event, id: unknown) => { requireSender(event); return now().attach(identifier(id)); });
  ipc.handle('terminal:detach', (event, id: unknown) => { requireSender(event); now().detach(identifier(id)); });
  ipc.handle('terminal:tail', (event, id: unknown, lines: unknown) => { requireSender(event); return now().tail(identifier(id), z.number().int().min(1).max(40).parse(lines)); });
  ipc.handle('terminal:write', (event, id: unknown, data: unknown) => { requireSender(event); return now().write(identifier(id), terminalInputSchema.parse(data)); });
  ipc.handle('terminal:resize', (event, id: unknown, value: unknown) => { requireSender(event); return now().resize(identifier(id), terminalSizeSchema.parse(value)); });
  ipc.handle('terminal:stop', (event, id: unknown) => { requireSender(event); return now().stop(identifier(id)); });
  ipc.handle('terminal:remove', (event, id: unknown) => { requireSender(event); return now().remove(identifier(id)); });
  ipc.handle('terminal:trust', (event, id: unknown) => { requireSender(event); return now().trust(identifier(id)); });
  ipc.handle('terminal:permission', (event, id: unknown, requestId: unknown, decision: unknown) => { requireSender(event); return now().answerPermission(identifier(id), identifier(requestId), terminalDecisionSchema.parse(decision)); });
  ipc.handle('terminal:answer-screen', (event, id: unknown, accept: unknown) => { requireSender(event); return now().answerScreen(identifier(id), z.boolean().parse(accept)); });
  ipc.handle('terminal:configure', (event, id: unknown, change: unknown) => { requireSender(event); return now().configure(identifier(id), terminalChangeSchema.parse(change)); });
}
