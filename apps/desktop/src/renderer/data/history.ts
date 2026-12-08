/** La hoja «Historial» sobre el puente: Git del proyecto abierto, de solo lectura. Sin puente no hay fuente. */
import type { PhantomBridge } from '../../preload/index';
import type { HistorySource } from './source';

export const createHistorySource = (bridge: PhantomBridge['repo']): HistorySource => ({
  graph: limit => bridge.graph(limit),
  commit: oid => bridge.commit(oid),
  diff: (oid, file) => bridge.diff(oid, file.path, file.from),
  openFile: path => bridge.openFile(path),
});
