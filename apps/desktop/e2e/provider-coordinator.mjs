// Turnos deterministas del coordinador para la E2E del historial de la isla: una orden que se hace y otra que
// falla, el eco de los resultados que la mesa le cuenta en el turno siguiente y un turno lento que se detiene.
// Devuelve undefined si el pedido no es suyo. `asked` es lo escrito tras el bloque <mesa-estado> real.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function coordinatorExtra(asked, state, block) {
  const kind = /e2e:(ajusta|resultados|lento)/.exec(asked)?.[1];
  if (!kind) return undefined;
  if (kind === 'ajusta') return { text: `Ajusto la vista.\n\n${block([{ do: 'view.fit' }, { do: 'session.open', id: 'no-existe' }])}` };
  if (kind === 'resultados') return { text: `Resultados: ${(state.resultadosDeOrdenes ?? []).map(row => `${row.orden?.do ?? 'bloque'}=${row.resultado}`).join(' | ') || 'ninguno'}` };
  // Espera a que lo detengan: el host mata el proceso al parar el turno.
  await wait(45000);
  return { text: 'Terminé sin que me detuvieran' };
}
