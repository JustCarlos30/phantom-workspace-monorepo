export function responsePolicy(mode = 'brief') {
  if (!['brief', 'detail'].includes(mode)) throw new Error('responseMode debe ser brief o detail');
  const style = mode === 'brief'
    ? 'Resultado o bloqueo primero; normalmente 1–4 líneas claras, sin eco ni relleno.'
    : 'Resultado o bloqueo primero; desarrolla la explicación solicitada con evidencia pertinente.';
  return `COMUNICACIÓN: ${style} Incluye pendientes o incertidumbre que cambien una decisión. Pregunta solo por decisiones materiales. Amplía si se pide detalle o la respuesta es el entregable. Conserva completos código, comandos y datos. El controlador informa los checks; no anticipes verificaciones que no observaste.`;
}

export function economyPolicy() {
  return 'ECONOMÍA: Antes de escribir código, comprueba si hace falta y si ya existe en el repositorio o la librería estándar. Entrega el cambio mínimo que cumple el contrato y sus checks; sin abstracciones, opciones, comentarios ni refactors no pedidos. No relajes validaciones, manejo de errores ni seguridad existentes.';
}

export function declaredExecution(contract, options = {}) {
  return { ...options,
    ...(contract.model !== undefined ? { model: contract.model } : {}),
    ...(contract.variant !== undefined ? { variant: contract.variant } : {}),
  };
}

// `low` por defecto en direct solo con Claude Code, donde todos los modelos lo admiten. En OpenCode las variantes
// dependen del modelo (muchos no tienen ninguna): sin variante declarada se usa la del modelo, no se impone una.
// Sin `model` conocido se conserva la regla de siempre.
export function defaultVariant(lane, variant, model) {
  if (variant !== undefined) return variant;
  if (lane !== 'direct') return undefined;
  return model === undefined || model === null || String(model).startsWith('claude-code/') ? 'low' : undefined;
}

export function encodeContext(value, format = 'compact') {
  if (!['compact', 'pretty'].includes(format)) throw new Error('contextFormat debe ser compact o pretty');
  return JSON.stringify(value, null, format === 'pretty' ? 2 : undefined);
}

export function renderOutcome(task, run, { detail = false } = {}) {
  const labels = { completed: 'Listo', blocked: 'Bloqueado', cancelled: 'Cancelado' };
  const label = labels[task.status] ?? task.status;
  // Se conserva el handback completo: recortar texto podría ocultar un bloqueo
  // o incertidumbre material. La brevedad se pide al generar, no mutilando datos.
  const message = task.status === 'completed' ? run?.result?.summary ?? task.contract.goal : task.reason ?? run?.reason ?? 'Revisa el estado de la tarea.';
  const lines = [`${label}: ${message}`];
  if (task.status === 'completed' && run?.evidence?.length) {
    const checks = run.evidence.at(-1).checks;
    if (checks?.length) lines.push(`Comprobaciones: ${checks.filter(c => c.passed).length}/${checks.length}.`);
  }
  if (run?.judge) {
    const verdicts = run.judge.verdicts ?? [];
    lines.push(`Judge: ${verdicts.filter(verdict => verdict.status === 'met').length}/${verdicts.length} requisitos acreditados.`);
    if (!run.judge.passed) for (const verdict of verdicts.filter(verdict => verdict.status !== 'met')) lines.push(`${verdict.id} [${verdict.status}]: ${verdict.evidence}`);
  }
  if (run?.result?.artifacts) lines.push(`Evidencia: ${run.result.artifacts}`);
  else lines.push(`Tarea: ${task.id}`);
  if (detail) {
    lines.push(`Objetivo: ${task.contract.goal}`, `Tarea: ${task.id}`);
    if (run) lines.push(`Intento: ${run.id}`, `Turnos: ${run.turns}; herramientas: ${run.tools}.`);
    if (run?.timings) lines.push(`Hasta el desenlace: ${Math.round(run.timings.totalMs)} ms.`);
  }
  return lines.join('\n');
}
