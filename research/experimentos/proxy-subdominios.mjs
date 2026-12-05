// Prototipo del §4 de docs/INVENTARIO.md: un solo puerto (6100) y un subdominio por sesión, `<sesión>.<proyecto>.localhost`.
// Enruta por la primera etiqueta del Host a puertos locales y pasa también WebSocket (HMR). Resultado en §10.
// Uso: node research/experimentos/proxy-subdominios.mjs RUTAS.json
//   RUTAS.json: { "<sesión>": <puerto> }. Se relee en cada petición, así que se pueden añadir rutas en caliente.
//   PROYECTO=refactor (por defecto) solo cambia las URLs que imprime.
// Registra en consola las respuestas 4xx/5xx: así salió que el error de `allowedHosts` era un 404 del worktree.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';

const PORT = 6100;
const PROJECT = process.env.PROYECTO ?? 'refactor';
const ROUTES_FILE = process.argv[2];
if (!ROUTES_FILE) {
  console.error('Uso: node research/experimentos/proxy-subdominios.mjs RUTAS.json');
  process.exit(1);
}
const routes = () => JSON.parse(fs.readFileSync(ROUTES_FILE, 'utf8'));
const target = (host = '') => routes()[host.split('.')[0]];

const server = http.createServer((req, res) => {
  const port = target(req.headers.host);
  if (!port) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Sin ruta para ${req.headers.host}. Rutas: ${Object.keys(routes()).map((k) => `${k}.${PROJECT}.localhost:${PORT}`).join(', ')}\n`);
    return;
  }
  const upstream = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (up) => {
    if ((up.statusCode ?? 502) >= 400) console.log(`[${up.statusCode}] ${req.method} ${req.url} (${up.headers['content-type'] ?? '-'}) dest=${req.headers['sec-fetch-dest'] ?? '-'}`);
    res.writeHead(up.statusCode ?? 502, up.headers);
    up.pipe(res);
  });
  upstream.on('error', (error) => {
    console.log(`[error] ${req.method} ${req.url}: ${error.message}`);
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Sesión caída (${port}): ${error.message}\n`);
  });
  req.pipe(upstream);
});

server.on('upgrade', (req, socket, head) => {
  const port = target(req.headers.host);
  if (!port) return socket.destroy();
  const upstream = net.connect(port, '127.0.0.1', () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`, ...Object.entries({ ...req.headers, host: `127.0.0.1:${port}` }).map(([k, v]) => `${k}: ${v}`)];
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Proxy de subdominios en :${PORT}`);
  for (const [name, port] of Object.entries(routes())) console.log(`  http://${name}.${PROJECT}.localhost:${PORT} → 127.0.0.1:${port}`);
});
