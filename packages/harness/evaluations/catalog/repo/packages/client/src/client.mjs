export function createCatalogClient({ baseUrl, fetch: fetchImpl = globalThis.fetch }) {
  return {
    async listAllAssets(query = {}, { signal, maxPages = 100 } = {}) {
      const response = await fetchImpl(new URL('/assets', baseUrl), { signal });
      const data = await response.json();
      return data.items;
    },
  };
}
