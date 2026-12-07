// SQLITE_BUSY tras agotar busy_timeout: el handler de SQLite no es justo con quien espera y, con varios escritores,
// alguno puede agotar los 5 s. Solo se reintenta lo que no llegó a ejecutarse (BEGIN IMMEDIATE o una sentencia
// suelta en autocommit), con espera creciente
// entre intentos (cada intento además espera su busy_timeout).
const BUSY_SLEEP = new Int32Array(new SharedArrayBuffer(4));
const isBusy = error => error?.errcode === 5 || error?.errcode === 6 || /database is (locked|busy)/.test(error?.message ?? '');
export function retryBusy(fn, { attempts = 8, baseMs = 50 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return fn(); }
    catch (error) {
      if (!isBusy(error) || attempt >= attempts) throw error;
      Atomics.wait(BUSY_SLEEP, 0, 0, Math.min(baseMs * 2 ** attempt, 4000) * (0.5 + Math.random()));
    }
  }
}
