// Contrato: docs/PIPELINE.md
export function validate(records, { today }) {
  const accepted = [], rejected = [], seen = new Set();
  records.forEach((record, index) => {
    const row = index + 1;
    const reject = reason => rejected.push({ row, reason });
    if (record.error) return reject(record.error);
    if (record.cents === 0) return reject('cero');
    if (record.date > today) return reject('futura');
    const key = `${record.date}|${record.account}|${record.cents}|${record.concept.toLowerCase()}`;
    if (seen.has(key)) return reject('duplicado');
    seen.add(key);
    accepted.push({ row, date: record.date, concept: record.concept, cents: record.cents, account: record.account });
  });
  return { accepted, rejected };
}
