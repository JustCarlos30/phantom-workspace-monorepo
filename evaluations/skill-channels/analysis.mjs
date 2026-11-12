const sum = values => values.length && values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) : null;
const mean = values => sum(values) === null ? null : sum(values) / values.length;
const median = values => {
  if (!values.length || !values.every(Number.isFinite)) return null;
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const spread = values => ({ values, total: sum(values), mean: mean(values), median: median(values),
  min: values.length && values.every(Number.isFinite) ? Math.min(...values) : null,
  max: values.length && values.every(Number.isFinite) ? Math.max(...values) : null });

export function analyze(results) {
  const groups = Object.fromEntries(['native', 'mcp'].map(mode => {
    const group = results.filter(r => r.mode === mode);
    return [mode, { runs: group.length, accepted: group.filter(r => r.qualified).length,
      tokens: spread(group.map(r => r.tokens.total)), seconds: spread(group.map(r => r.seconds)),
      turns: sum(group.map(r => r.turns)), tools: sum(group.map(r => r.tools)),
      loads: sum(group.map(r => r.retrieval.loads)), duplicateLoads: sum(group.map(r => r.retrieval.duplicateLoads)),
      runsWithIrrelevantLoads: group.filter(r => r.retrieval.irrelevant.length).length,
      negativeLoads: sum(group.filter(r => r.conventions.total === 0).map(r => r.retrieval.loads)),
      caseResults: [...new Set(group.map(r => r.case))].map(id => {
        const rows = group.filter(r => r.case === id);
        return { case: id, accepted: rows.filter(r => r.qualified).length, runs: rows.length,
          tokens: spread(rows.map(r => r.tokens.total)), seconds: spread(rows.map(r => r.seconds)),
          relevantOnly: rows.every(r => !r.retrieval.irrelevant.length),
          requiredLoaded: rows.every(r => r.retrieval.requiredLoaded) };
      }),
    }];
  }));
  const pairs = results.filter(r => r.mode === 'native').map(native => {
    const mcp = results.find(r => r.case === native.case && r.repetition === native.repetition && r.mode === 'mcp');
    if (!mcp) return { case: native.case, repetition: native.repetition, incomplete: true };
    return { case: native.case, repetition: native.repetition, bothAccepted: native.qualified && mcp.qualified,
      nativeTokens: native.tokens.total, mcpTokens: mcp.tokens.total,
      tokenDifference: Number.isFinite(native.tokens.total) && Number.isFinite(mcp.tokens.total) ? mcp.tokens.total - native.tokens.total : null,
      nativeSeconds: native.seconds, mcpSeconds: mcp.seconds,
      nativeLoads: native.retrieval.loads, mcpLoads: mcp.retrieval.loads };
  });
  const comparable = pairs.filter(p => p.bothAccepted && Number.isFinite(p.tokenDifference));
  return { groups, pairs, pairedTokenWins: { mcp: comparable.filter(p => p.tokenDifference < 0).length,
    native: comparable.filter(p => p.tokenDifference > 0).length, tied: comparable.filter(p => p.tokenDifference === 0).length,
    comparable: comparable.length },
    limits: 'Tres repeticiones por caso/canal, tres microtareas y diez skills sintéticas cortas. Se compara descubrimiento nativo con un resolver MCP determinista, no solo el transporte. Caché y proveedor compartido sin controlar; tokens son volumen reportado, no factura. No extrapolar a catálogos grandes ni tareas largas.' };
}
