import type { CategoryBudgetEntry, CategoryBudgetTransactionLine } from '@/features/category-budgets/services/category-budget-view-model';
import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

import type { FreeToSpend } from './free-to-spend';
import type { DashboardAccount } from './types';

export type SpendingRow = { id: string; type: 'income' | 'expense'; amount: number; date: string; transferGroupId: string | null };
export type SpendingDay = { date: string; amount: number; unusual: boolean };
export type Spending = {
  days: SpendingDay[] /* 1st to today */;
  monthTotal: number;
  monthAverage: number;
  weekDays: SpendingDay[] /* last seven days, oldest first */;
  weekTotal: number;
  weekAverage: number;
  lastMonthToDate: number;
};
export type BudgetPace = { left: number; ahead: number /* negative when behind */ };
export type HomeSpending = {
  free: FreeToSpend;
  spending: Spending;
  pace: BudgetPace | null;
  everydayAccounts: DashboardAccount[];
  hasCountedAccounts: boolean;
};

export function buildSpending(rows: SpendingRow[], effectiveAmountById: ReadonlyMap<string, number>, today: string): Spending {
  const centsByDate = new Map<string, number>();
  for (const row of rows) {
    if (row.type !== 'expense' || row.transferGroupId) continue;
    // reimbursed by more than it cost is not negative spending, as in the budgets
    const cents = Math.max(0, toCents(effectiveAmountById.get(row.id) ?? row.amount));
    centsByDate.set(row.date, (centsByDate.get(row.date) ?? 0) + cents);
  }

  const now = parseLocalCalendarDate(today)!;
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  // day numbers below 1 roll back into the month before
  const dateOf = (dayNumber: number, monthIndex = month) => getLocalCalendarDate(new Date(year, monthIndex, dayNumber));
  const cents = (date: string) => centsByDate.get(date) ?? 0;
  const sumCents = (dates: string[]) => dates.reduce((sum, date) => sum + cents(date), 0);
  const upTo = (length: number, monthIndex = month) => Array.from({ length }, (_, index) => dateOf(index + 1, monthIndex));

  const monthDates = upTo(day);
  const monthCents = sumCents(monthDates);
  const toDay = (date: string): SpendingDay => ({
    date,
    amount: fromCents(cents(date)),
    // more than twice the average per day, once the month has seven days
    unusual: day >= 7 && date >= monthDates[0] && cents(date) * day > 2 * monthCents,
  });
  const weekDates = Array.from({ length: 7 }, (_, index) => dateOf(day - 6 + index));
  const weekCents = sumCents(weekDates);
  const lastMonthLength = new Date(year, month, 0).getDate();

  return {
    days: monthDates.map(toDay),
    monthTotal: fromCents(monthCents),
    monthAverage: fromCents(Math.round(monthCents / day)),
    weekDays: weekDates.map(toDay),
    weekTotal: fromCents(weekCents),
    weekAverage: fromCents(Math.round(weekCents / 7)),
    lastMonthToDate: fromCents(sumCents(upTo(Math.min(day, lastMonthLength), month - 1))),
  };
}

type DatedLines = { transactions: Pick<CategoryBudgetTransactionLine, 'transactionDate' | 'amount'>[] };

/** `left` counts everything already entered for the month; `ahead` only what is dated up to today. */
export function buildBudgetPace(
  entries: (Pick<CategoryBudgetEntry, 'categoryId' | 'mainCategoryId' | 'budgetAmount' | 'actualSpent'> & {
    own: DatedLines;
    childBreakdown: DatedLines[];
  })[],
  today: string,
): BudgetPace | null {
  if (entries.length === 0) return null;

  // only a main category's figures include other categories, and they include every level below it
  const budgeted = new Set(entries.map((entry) => entry.categoryId));
  let limitCents = 0;
  let spentCents = 0;
  let laterCents = 0;
  for (const entry of entries) {
    if (entry.mainCategoryId !== entry.categoryId && budgeted.has(entry.mainCategoryId)) continue;
    limitCents += toCents(entry.budgetAmount);
    spentCents += toCents(entry.actualSpent);
    for (const line of [entry.own, ...entry.childBreakdown].flatMap((part) => part.transactions)) {
      if (line.transactionDate.slice(0, 10) > today) laterCents += toCents(line.amount);
    }
  }

  const now = parseLocalCalendarDate(today)!;
  const monthLength = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  return {
    left: fromCents(limitCents - spentCents),
    ahead: fromCents(spentCents - laterCents - Math.round((limitCents * now.getDate()) / monthLength)),
  };
}
