// Contrato: docs/PIPELINE.md
export function report(accepted) {
  const accounts = new Map(), months = new Map();
  let balanceCents = 0;
  for (const item of accepted) {
    balanceCents += item.cents;
    const account = accounts.get(item.account) ?? { account: item.account, count: 0, totalCents: 0 };
    account.count++; account.totalCents += item.cents; accounts.set(item.account, account);
    const key = item.date.slice(0, 7);
    const month = months.get(key) ?? { month: key, incomeCents: 0, expenseCents: 0 };
    if (item.cents > 0) month.incomeCents += item.cents; else month.expenseCents += -item.cents;
    months.set(key, month);
  }
  const byKey = field => (a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0);
  return { count: accepted.length, balanceCents, byAccount: [...accounts.values()].sort(byKey('account')), byMonth: [...months.values()].sort(byKey('month')) };
}
