export function createCatalogHandler({ assets, snapshot = 'v1' }) {
  return async request => {
    if (new URL(request.url).pathname === '/health' && request.method === 'GET') {
      return Response.json({ ok: true });
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } }, { status: 404 });
  };
}
