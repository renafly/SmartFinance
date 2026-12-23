import type { CategoryBudgetEntry } from '@/features/category-budgets/services/category-budget-view-model';
import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

export type HomeBudget = {
  categoryId: string;
  name: string;
  limit: number;
  spent: number;
  percent: number;
  /** negative when over */
  left: number;
  onCourse: number | null;
  lastMonth: number;
  state: 'over' | 'near' | 'ok';
};

/** Fewer days than this say too little about the rest of the month. */
const FIRST_PROJECTED_DAY = 7;
const RANK = { over: 0, near: 1, ok: 2 };

function projected(entry: CategoryBudgetEntry, ruleTransactionIds: ReadonlySet<string>, today: string): number | null {
  const now = parseLocalCalendarDate(today)!;
  const day = now.getDate();
  if (day < FIRST_PROJECTED_DAY) return null;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  let fixed = 0;
  let everyday = 0;
  for (const line of [entry.own, ...entry.childBreakdown].flatMap((totals) => totals.transactions)) {
    // paid once a month, or dated ahead: not a daily habit to stretch over the month
    const isFixed =
      !!line.linkedOccurrenceId ||
      line.isAutoCreatedTransaction ||
      ruleTransactionIds.has(line.id) ||
      line.transactionDate.slice(0, 10) > today;
    if (isFixed) fixed += toCents(line.amount);
    else everyday += toCents(line.amount);
  }
  return fromCents(fixed + (everyday / day) * daysInMonth + toCents(entry.unpaidTotal));
}

export function buildHomeBudgets(input: {
  entries: CategoryBudgetEntry[];
  lastMonthEntries: CategoryBudgetEntry[];
  ruleTransactionIds: ReadonlySet<string>;
  today: string;
}): HomeBudget[] {
  const { entries, lastMonthEntries, ruleTransactionIds, today } = input;
  const lastMonth = new Map(lastMonthEntries.map((entry) => [entry.categoryId, entry.actualSpent]));

  return entries
    .map((entry): HomeBudget => {
      const limit = toCents(entry.budgetAmount);
      const spent = toCents(entry.actualSpent);
      return {
        categoryId: entry.categoryId,
        name: entry.categoryName,
        limit: entry.budgetAmount,
        spent: entry.actualSpent,
        percent: limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0,
        left: fromCents(limit - spent),
        onCourse: projected(entry, ruleTransactionIds, today),
        lastMonth: lastMonth.get(entry.categoryId) ?? 0,
        state: spent > limit ? 'over' : entry.status !== 'ok' ? 'near' : 'ok',
      };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state] || b.percent - a.percent);
}
