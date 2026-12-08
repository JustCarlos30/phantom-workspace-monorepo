/** Siguiente paso concreto para una tarea bloqueada, según la causa de classifyBlock. Función pura. */
export function nextStep(cause, task, reason = '') {
  const id = task?.id ?? task;
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  switch (cause) {
    case 'budget':
      return `Presupuesto agotado: amplíalo con \`phantom amend ${id} --max-tokens N --reason "..."\` y reanuda con \`phantom run ${id}\`.`;
    case 'contract':
      return `El contrato no se admite: corrígelo con \`phantom revise ${id} --from CONTRATO.json --reason "..."\`, o crea uno nuevo con \`phantom create CONTRATO.json --supersedes ${id}\`.`;
    case 'judge':
      return `El judge rechazó el artefacto: revisa el veredicto con \`phantom show ${id}\`, ajusta con \`phantom revise ${id} --from CONTRATO.json --reason "..."\` y reintenta con \`phantom run ${id}\`.`;
    case 'work':
      return `La verificación falló: revisa los checks con \`phantom show ${id}\` y reintenta con \`phantom run ${id}\`, o reemplaza con \`phantom create CONTRATO.json --supersedes ${id}\`.`;
    case 'provider':
      return `Límite o fallo del proveedor: consulta cuándo se libera con \`phantom waiting\` y reintenta con \`phantom run ${id}\`.`;
    case 'harness':
      return `Fallo interno del harness: inspecciona con \`phantom show ${id}\` y reintenta con \`phantom run ${id}\`.`;
    case 'interrupted':
      // Motivos que deja `phantom recover`: el intento ya está reconciliado (o abandonado) y repetir recover no hace nada.
      if (/controlador interrumpido/i.test(why)) return `Intento recuperado: comprueba el artefacto que dejó con \`phantom verify ${id}\`, o inicia un intento nuevo con \`phantom run ${id}\`.`;
      if (/workspace desaparecido/i.test(why)) return `Intento abandonado sin evidencia (su workspace ya no existe): no hay artefacto que verificar; cierra la tarea con \`phantom cancel ${id}\`.`;
      return `Ejecución interrumpida: reconcilia con \`phantom recover ${id}\` y comprueba el artefacto con \`phantom verify ${id}\`.`;
    default:
      return `Causa desconocida${why ? ` (${why})` : ''}: inspecciona con \`phantom show ${id}\` y reintenta con \`phantom run ${id}\`.`;
  }
}
