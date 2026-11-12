// Eventos del runner, no texto impreso por el código bajo prueba.
export default async function* phantomTestReporter(source) {
  for await (const event of source) {
    if (!['test:pass', 'test:fail', 'test:summary', 'test:stdout', 'test:stderr', 'test:diagnostic'].includes(event.type)) continue;
    yield JSON.stringify(event, (key, value) => value instanceof Error
      ? { message: value.message, code: value.code, actual: value.actual, expected: value.expected, stack: value.stack }
      : typeof value === 'bigint' ? String(value) : value) + '\n';
  }
}
