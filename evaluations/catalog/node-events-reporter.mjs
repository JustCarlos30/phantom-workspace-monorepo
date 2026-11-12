// Sonda de evaluación: observar qué acredita realmente el runner de Node.
export default async function* reporter(source) {
  for await (const event of source) {
    if (['test:summary', 'test:pass', 'test:fail', 'test:plan'].includes(event.type)) yield JSON.stringify(event) + '\n';
  }
}
