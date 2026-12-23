import type {
  CategoryBudgetEntry,
  CategoryBudgetStatus,
  CategoryBudgetTransactionLine,
} from '@/features/category-budgets/services/category-budget-view-model';

import { buildHomeBudgets } from './home-budgets';

const line = (id: string, amount: number, extra: Partial<CategoryBudgetTransactionLine> = {}): CategoryBudgetTransactionLine => ({
  id,
  amount,
  title: id,
  transactionDate: '2026-12-02',
  accountName: 'Bank',
  linkedOccurrenceId: null,
  isAutoCreatedTransaction: false,
  ...extra,
});

function entry(
  categoryId: string,
  budgetAmount: number,
  actualSpent: number,
  status: CategoryBudgetStatus = 'ok',
  extra: { lines?: CategoryBudgetTransactionLine[]; childLines?: CategoryBudgetTransactionLine[]; unpaidTotal?: number } = {},
) {
  return {
    categoryId,
    categoryName: categoryId,
    budgetAmount,
    actualSpent,
    status,
    unpaidTotal: extra.unpaidTotal ?? 0,
    own: { transactions: extra.lines ?? [] },
    childBreakdown: extra.childLines ? [{ transactions: extra.childLines }] : [],
  } as unknown as CategoryBudgetEntry;
}

const build = (entries: CategoryBudgetEntry[], input: Partial<Parameters<typeof buildHomeBudgets>[0]> = {}) =>
  buildHomeBudgets({ entries, lastMonthEntries: [], ruleTransactionIds: new Set(), today: '2026-12-10', ...input });

describe('buildHomeBudgets', () => {
  it('orders over, near, then ok, by percent within each', () => {
    const result = build([
      entry('ok-low', 100, 10),
      entry('near-low', 100, 40, 'planned'),
      entry('over-low', 100, 110, 'over'),
      entry('ok-high', 100, 50),
      entry('near-high', 100, 100, 'approaching'),
      entry('over-high', 100, 180, 'over'),
    ]);
    expect(result.map((budget) => [budget.categoryId, budget.state])).toEqual([
      ['over-high', 'over'],
      ['over-low', 'over'],
      ['near-high', 'near'],
      ['near-low', 'near'],
      ['ok-high', 'ok'],
      ['ok-low', 'ok'],
    ]);
  });

  it('gives whole percent, what is left in cents, and last month by category', () => {
    const [budget] = build([entry('food', 0.3, 0.1)], {
      lastMonthEntries: [entry('other', 1, 9), entry('food', 0.3, 0.25)],
    });
    expect(budget).toMatchObject({ name: 'food', limit: 0.3, spent: 0.1, percent: 33, left: 0.2, lastMonth: 0.25 });
    expect(build([entry('food', 100, 130.5)])[0]).toMatchObject({ left: -30.5, lastMonth: 0 });
  });

  it('projects everyday spending and counts fixed payments once', () => {
    const [budget] = build(
      [
        entry('home', 2000, 1000, 'ok', {
          unpaidTotal: 50,
          lines: [
            line('rule', 500),
            line('linked', 100, { linkedOccurrenceId: 'occurrence' }),
            line('auto', 100, { isAutoCreatedTransaction: true }),
            line('everyday', 100),
          ],
          childLines: [line('later', 200, { transactionDate: '2026-12-20' })],
        }),
      ],
      { ruleTransactionIds: new Set(['rule']) },
    );
    // 900 fixed + 100 everyday / 10 days x 31 + 50 still to pay
    expect(budget.onCourse).toBe(1260);
  });

  it('gives no projection before day 7', () => {
    const entries = [entry('food', 100, 60, 'ok', { lines: [line('a', 60)] })];
    expect(build(entries, { today: '2026-12-06' })[0].onCourse).toBeNull();
    expect(build(entries, { today: '2026-12-07' })[0].onCourse).toBe(265.71);
  });

  it('handles a zero limit', () => {
    expect(build([entry('unused', 0, 0)])[0]).toMatchObject({ percent: 0, state: 'ok' });
    expect(build([entry('used', 0, 5)])[0]).toMatchObject({ percent: 100, state: 'over', left: -5 });
  });
});
