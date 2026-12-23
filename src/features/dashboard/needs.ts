import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

export type NeedsTransaction = {
  id: string;
  title: string;
  amount: number;
  type: 'income' | 'expense';
  accountId: string;
  date: string;
  categoryId: string | null;
  transferGroupId: string | null;
  reimbursementId: string | null;
  ruleId: string | null;
};

export type Need =
  | { key: string; kind: 'duplicate'; transactionId: string; title: string; amount: number; date: string }
  | { key: string; kind: 'overBudget'; categoryId: string; name: string; over: number; limit: number }
  | { key: string; kind: 'confirm' | 'category' | 'link'; count: number }
  | { key: string; kind: 'spare'; amount: number };

export function buildNeeds(input: {
  today: string;
  transactions: NeedsTransaction[];
  overBudgets: { categoryId: string; name: string; over: number; limit: number }[];
  captures: number;
  links: number;
  freeToSpend: number | null;
  leftInBudgets: number | null;
  hasSavings: boolean;
}): Need[] {
  const { today, transactions, overBudgets, captures, links } = input;
  const uncategorized = transactions.filter(
    (row) => row.date <= today && !row.categoryId && !row.transferGroupId && !row.reimbursementId,
  ).length;
  const counts = (['confirm', 'category', 'link'] as const).flatMap((kind) => {
    const count = { confirm: captures, category: uncategorized, link: links }[kind];
    return count > 0 ? [{ key: kind, kind, count }] : [];
  });
  const spare = spareAmount(input);

  return [
    ...findDuplicates(transactions, today),
    ...overBudgets.map((budget): Need => ({ key: `overBudget:${budget.categoryId}`, kind: 'overBudget', ...budget })),
    ...counts,
    ...(spare === null ? [] : [{ key: 'spare', kind: 'spare' as const, amount: spare }]),
  ];
}

/** The day `days` after a date; negative goes back. */
function shiftDate(date: string, days: number): string {
  const value = parseLocalCalendarDate(date)!;
  value.setDate(value.getDate() + days);
  return getLocalCalendarDate(value);
}

function findDuplicates(transactions: NeedsTransaction[], today: string): Need[] {
  const from = shiftDate(today, -13);
  const alike = new Map<string, NeedsTransaction[]>();
  for (const row of transactions) {
    if (row.transferGroupId || row.date < from || row.date > today) continue;
    const key = JSON.stringify([row.accountId, row.type, toCents(row.amount), row.title.trim().toLowerCase()]);
    alike.set(key, [...(alike.get(key) ?? []), row]);
  }

  const newest: NeedsTransaction[] = [];
  for (const rows of alike.values()) {
    // Rows linked through a chain of pairs are one group, so three of them ask only once.
    let groups: NeedsTransaction[][] = [];
    for (const row of rows) {
      const pairs = (other: NeedsTransaction) =>
        !(row.ruleId && other.ruleId) && other.date >= shiftDate(row.date, -1) && other.date <= shiftDate(row.date, 1);
      const linked = groups.filter((group) => group.some(pairs));
      groups = [...groups.filter((group) => !linked.includes(group)), [...linked.flat(), row]];
    }
    for (const group of groups) {
      if (group.length > 1) newest.push(group.reduce((best, row) => (row.date > best.date ? row : best)));
    }
  }

  return newest
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ id, title, amount, date }) => ({ key: `duplicate:${id}`, kind: 'duplicate', transactionId: id, title, amount, date }));
}

function spareAmount({ today, freeToSpend, leftInBudgets, hasSavings }: Parameters<typeof buildNeeds>[0]): number | null {
  if (freeToSpend === null || leftInBudgets === null || !hasSavings) return null;
  // in the last seven days, a week from today is already next month
  if (shiftDate(today, 7).slice(0, 7) === today.slice(0, 7)) return null;
  const cents = toCents(freeToSpend) - Math.max(0, toCents(leftInBudgets));
  const rounded = Math.floor(cents / 1000) * 1000;
  return rounded >= 5000 ? fromCents(rounded) : null;
}
