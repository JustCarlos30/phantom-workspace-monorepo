export const models = ['openai/gpt-6.1-sol', 'openai/gpt-6.1-terra', 'openai/gpt-6-luna', 'openai/gpt-6-astra'];
export const modes = [
  { id: 'brief', label: 'Pedido breve', spec: false, contract: false, criteria: false, phantom: false },
  { id: 'spec', label: 'Especificación', spec: true, contract: false, criteria: false, phantom: false },
  { id: 'contract', label: 'Especificación + contrato', spec: true, contract: true, criteria: false, phantom: false },
  { id: 'criteria', label: 'Especificación + criterios', spec: true, contract: false, criteria: true, phantom: false },
  { id: 'both', label: 'Especificación + contrato + criterios', spec: true, contract: true, criteria: true, phantom: false },
  { id: 'phantom', label: 'Phantom + contrato + criterios', spec: true, contract: true, criteria: true, phantom: true },
];
export const budget = { timeoutMs: 480000, maxTurns: 18, maxTools: 50, maxRepairs: 1 };
export const scope = ['packages/shared/src/errors.mjs', 'packages/shared/src/cursor.mjs', 'packages/catalog/src/query.mjs', 'packages/api/src/handler.mjs', 'packages/client/src/client.mjs'];
export const brief = `Implementa este catálogo multimedia de extremo a extremo en los módulos existentes: búsqueda por título (q) y tipo (type), paginación por cursor con limit, API GET /assets y cliente que recorra todas las páginas. Conserva las firmas exportadas y GET /health, usa JavaScript ESM y Node nativo sin dependencias nuevas. Propaga errores y respeta cancelación; evita bucles y resultados parciales presentados como éxito. No alteres notes/personal.txt. Los archivos contienen el punto de partida. Implementa el cambio y entrega un resumen breve.`;

// Reexpresa condiciones de la especificación; no introduce nuevos requisitos.
export const criteria = `CRITERIOS EXPLÍCITOS DE ACEPTACIÓN
1. La consulta aplica q con trim/NFC/minúsculas y type exacto. type:null es inválido; ausencia de type sí se permite.
2. limit admite enteros numéricos o cadenas de dígitos entre 1 y 50; default 20. Booleanos, fracciones, vacío y valores fuera de rango son INVALID_QUERY (400).
3. El orden es fecha descendente e ID ascendente por comparación de cadenas; los datos de entrada permanecen intactos.
4. Cada página informa total filtrado estable y nextCursor null al final; recorrer con diferentes límites no omite ni duplica elementos.
5. El cursor respeta el JSON, hash de filtros y versión especificados. Decodifica UTF-8 estrictamente: no sustituye bytes inválidos por caracteres de reemplazo.
6. Rechaza cursor de otros filtros, ancla inexistente y codificación/forma inválida con INVALID_CURSOR (400); otro snapshot es STALE_CURSOR (409).
7. La API conserva /health y devuelve JSON válido, status correctos, Allow: GET ante 405, 404 ante otra ruta y errores internos genéricos sin filtrar detalles.
8. La API rechaza parámetros desconocidos y duplicados.
9. El cliente conserva filtros entre páginas, codifica caracteres especiales y admite baseUrl con o sin slash final.
10. Un signal abortado impide nuevas peticiones. Se conserva el mismo signal en cada fetch.
11. Los errores de transporte mantienen identidad: tanto fetch como la lectura posterior del body pueden fallar por red o abort. Solo el JSON/shape inválido corresponde a INVALID_RESPONSE.
12. Los errores HTTP con error JSON conservan code/message/status.
13. Se valida cada item, total y nextCursor; total cambiante o cantidad final discordante es INVALID_RESPONSE (502).
14. IDs repetidos son DUPLICATE_ASSET (502); cursores repetidos son PAGINATION_LOOP (502), sin tercera petición para dos cursores repetidos.
15. maxPages debe ser entero positivo; agotarlo con más resultados produce PAGE_LIMIT (502), sin entregar parciales como éxito.
16. Las implementaciones conservan los exports y CatalogError extiende Error con code/message/status.
17. Se preservan el archivo personal y la estructura pública. No se inventan datos ni se sustituyen fallos por listas vacías.
Los criterios describen el resultado esperado; el código de evaluación se mantiene fuera del workspace.`;
