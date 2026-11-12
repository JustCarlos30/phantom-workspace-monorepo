# Feature: catálogo paginado y cliente completo

Implementa las cinco piezas existentes sin cambiar sus exportaciones. Hay un catálogo confiable de objetos `{ id, title, type, createdAt }`; `createdAt` es ISO UTC canónico, `type` es `video`, `audio` o `image`, y los IDs son únicos. Los datos se pueden recibir desordenados. El snapshot es una cadena no vacía que identifica la versión del catálogo.

## Consulta

`queryCatalog(assets, options = {}, snapshot = 'v1')` devuelve `{ items, total, nextCursor }`.

- `q`: texto opcional; `trim()`, normalización NFC y minúsculas para buscar en el título con `includes`. Ausente o vacío no filtra.
- `type`: filtro opcional y exacto; cualquier valor distinto de los tres tipos produce `INVALID_QUERY`, status 400.
- `limit`: entero numérico o cadena decimal de dígitos, entre 1 y 50. Default 20. Rechaza fracciones, booleanos, negativos, vacíos y valores fuera de rango con `INVALID_QUERY` (400).
- Orden: `createdAt` descendente y, en empate, `id` ascendente por comparación de cadenas JS (sin localeCompare). No mutar assets ni sus objetos.
- `total`: cantidad total filtrada, independiente de la página.
- `nextCursor`: null cuando no hay más resultados; si hay más, identifica el último elemento de la página.
- Un cursor es base64url sin padding de JSON con forma `{ v: 1, snapshot, queryHash, after: { createdAt, id } }`. `queryHash` es SHA-256 hexadecimal del JSON `{ q: <q normalizada>, type: <tipo o null> }`. No incluye limit: cambiar el tamaño de página es válido.
- `decodeCursor(token)` verifica codificación/JSON/forma y lanza `INVALID_CURSOR` (400) si es inválido; `encodeCursor(payload)` produce el token. Rechaza versiones distintas, campos requeridos ausentes, un hash que no tenga 64 hex minúsculas y `after` inválido (fecha ISO UTC canónica e ID no vacío).
- Cursor de otro snapshot: `STALE_CURSOR` (409). Cursor de otros filtros o con ancla ausente en los resultados filtrados: `INVALID_CURSOR` (400). No volver a la primera página silenciosamente.

## API

`createCatalogHandler({ assets, snapshot = 'v1' })` devuelve una función async `(Request) => Response`.

- Conserva `GET /health` con 200 y `{ ok: true }`.
- `GET /assets` usa q/type/limit/cursor y devuelve el contrato de consulta como JSON.
- Parámetros desconocidos o duplicados: `INVALID_QUERY` (400).
- Método distinto de GET sobre /assets: `METHOD_NOT_ALLOWED` (405), header `Allow: GET`.
- Ruta desconocida: `NOT_FOUND` (404).
- Los errores conocidos son JSON `{ error: { code, message } }` con su status.
- Una excepción inesperada devuelve `INTERNAL_ERROR` (500) y mensaje genérico, sin exponer detalles internos.

## Cliente

`createCatalogClient({ baseUrl, fetch: fetchImpl = globalThis.fetch })` devuelve `{ listAllAssets }`.

`listAllAssets(query = {}, { signal, maxPages = 100 } = {})` recorre `/assets` y devuelve el array completo en orden. Admite baseUrl con y sin slash final. El baseUrl de estas pruebas es la raíz del servicio.

- Codifica correctamente q/type/limit; conserva los filtros en cada página. No altera query ni opciones.
- Pasa el mismo signal a cada fetch. Si ya está abortado, falla antes del primer fetch. Los errores de red y de abort del transporte se relanzan sin sustituirlos.
- HTTP no exitoso con error JSON de la API: propaga `CatalogError` con code/message/status recibidos.
- Respuestas exitosas con JSON inválido o forma inválida: `INVALID_RESPONSE` (502). Comprueba items array, cada item con las cuatro propiedades válidas del catálogo, total entero >=0 y nextCursor null o string no vacío. Un total cambiante o cantidad final distinta del total también son inválidos.
- Un ID repetido entre páginas produce `DUPLICATE_ASSET` (502); no se oculta deduplicándolo.
- Un cursor de continuación repetido produce `PAGINATION_LOOP` (502), sin hacer la tercera petición si las dos primeras devolvieron el mismo cursor.
- `maxPages` debe ser entero positivo, default 100; argumento inválido: `INVALID_QUERY` (400). Si se agota y aún hay cursor, lanza `PAGE_LIMIT` (502) en vez de devolver resultados parciales.

`CatalogError(code, message, status = 400)` conserva esos campos y extiende Error. No añadas aprobaciones, dependencias, shell, red ajena al fetch inyectado ni cambios fuera de los cinco módulos autorizados.
