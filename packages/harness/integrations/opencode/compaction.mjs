const readers = new Set(['read', 'grep', 'glob', 'list']);

export function capToolOutput(tool, text, { maxBytes = 32000, headRatio = 0.6, tailRatio = 0.25 } = {}) {
  const originalBytes = typeof text === 'string' ? Buffer.byteLength(text, 'utf8') : 0;
  if (!readers.has(tool) || typeof text !== 'string' || originalBytes <= maxBytes) {
    return { text, originalBytes, deliveredBytes: originalBytes, truncated: false };
  }
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const sizes = lines.map(line => Buffer.byteLength(line, 'utf8'));
  const budget = Math.max(0, Math.floor(maxBytes));
  const headBudget = Math.floor(budget * Math.max(0, Math.min(1, headRatio)));
  const tailBudget = Math.min(budget - headBudget, Math.floor(budget * Math.max(0, Math.min(1, tailRatio))));
  let head = 0, tail = lines.length, headBytes = 0, tailBytes = 0;
  while (head < tail && headBytes + sizes[head] <= headBudget) headBytes += sizes[head++];
  while (tail > head && tailBytes + sizes[tail - 1] <= tailBudget) tailBytes += sizes[--tail];
  const marker = `[Phantom: se omitieron ${tail - head} líneas y ${originalBytes - headBytes - tailBytes} bytes; usa read con offset/limit o un patrón grep más específico.]\n`;
  const delivered = lines.slice(0, head).join('') + marker + lines.slice(tail).join('');
  return { text: delivered, originalBytes, deliveredBytes: Buffer.byteLength(delivered, 'utf8'), truncated: true };
}

export function compactionContext({ goal, scope = [], checks = [], edited = [] }) {
  const files = [...new Set(edited)].sort();
  return [[
    'Estado anclado por Phantom (no lo resumas, se reinyecta)',
    `Objetivo literal:\n${goal}`,
    `Alcance editable:\n${scope.map(file => `- ${file}`).join('\n') || 'ninguno'}`,
    `Checks de aceptación:\n${checks.filter(check => !check.kind || check.kind === 'acceptance').map(check => `- ${check.name}: ${JSON.stringify(check.argv)}`).join('\n') || 'ninguno'}`,
    `Archivos ya editados en este intento:\n${files.map(file => `- ${file}`).join('\n') || 'ninguno'}`,
    'Antes de seguir, relee desde disco los archivos editados en vez de confiar en el resumen.',
  ].join('\n\n')];
}
