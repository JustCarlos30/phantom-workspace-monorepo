export function queryCatalog(assets, options = {}, snapshot = 'v1') {
  return { items: assets.slice(0, 20), total: assets.length, nextCursor: null };
}
