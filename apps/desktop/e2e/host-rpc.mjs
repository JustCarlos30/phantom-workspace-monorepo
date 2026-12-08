import { randomUUID } from 'node:crypto';
import net from 'node:net';

/**
 * Una orden al host aislado por su socket. Las pruebas la usan para leer lo que el host guarda de verdad
 * (no se fían de lo que pinta la app) y para preparar lo que la interfaz no ofrece.
 */
export function hostRpc(socketPath, method, payload = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath), id = randomUUID();
    let buffer = '';
    const done = (error, value) => { clearTimeout(timer); socket.destroy(); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => done(new Error(`El host no respondió a ${method}`)), 20000);
    socket.setEncoding('utf8');
    socket.once('error', done);
    socket.once('connect', () => socket.write(`${JSON.stringify({ id, method, payload })}\n`));
    socket.on('data', chunk => {
      buffer += chunk;
      for (let at; (at = buffer.indexOf('\n')) >= 0;) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.id === id) done(message.error ? new Error(message.error.message) : null, message.result);
      }
    });
  });
}

/** El proyecto del host con ese nombre, con sus nodos. */
export async function hostProject(f, name) {
  return (await hostRpc(f.env.PHANTOM_HOST_SOCKET, 'state.get', {})).workspaces.find(workspace => workspace.name === name);
}
