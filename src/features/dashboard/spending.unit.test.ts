import { buildBudgetPace, buildSpending, type SpendingRow } from './spending';

const row = (date: string, amount: number, extra: Partial<SpendingRow> = {}): SpendingRow => ({
  id: `${date}:${amount}`,
  type: 'expense',
  amount,
  date,
  transferGroupId: null,
  ...extra,
});

const build = (rows: SpendingRow[], today = '2026-12-23', effective = new Map<string, number>()) =>
  buildSpending(rows, effective, today);

const lines = (...rows: [date: string, amount: number][]) => ({
  transactions: rows.map(([transactionDate, amount]) => ({ transactionDate, amount })),
});

const budget = (categoryId: string, budgetAmount: number, actualSpent: number, mainCategoryId = categoryId) => ({
  categoryId,
  mainCategoryId,
  budgetAmount,
  actualSpent,
  own: lines(),
  childBreakdown: [],
});

describe('buildSpending', () => {
  it('leaves out transfers and income, and uses the amount after reimbursements', () => {
    const result = build(
      [
        row('2026-12-10', 100, { id: 'shared' }),
        row('2026-12-11', 500, { transferGroupId: 'group' }),
        row('2026-12-12', 900, { type: 'income' }),
      ],
      '2026-12-23',
      new Map([['shared', 25]]),
    );
    expect(result.monthTotal).toBe(25);
  });

  it('counts an expense reimbursed by more than it cost as nothing', () => {
    const rows = [row('2026-12-10', 100, { id: 'repaid' }), row('2026-12-10', 30)];
    const result = build(rows, '2026-12-23', new Map([['repaid', -50]]));
    expect(result.days[9].amount).toBe(30);
    expect(result.monthTotal).toBe(30);
  });

  it('gives every day so far, including days with nothing', () => {
    const { days, monthTotal, monthAverage } = build([
      row('2026-12-02', 0.1),
      row('2026-12-02', 0.2),
      row('2026-12-24', 50),
    ]);
    expect(days).toHaveLength(23);
    expect(days[0]).toEqual({ date: '2026-12-01', amount: 0, unusual: false });
    expect(days[1].amount).toBe(0.3);
    expect(days[22].date).toBe('2026-12-23');
    expect(monthTotal).toBe(0.3);
    expect(monthAverage).toBe(0.01);
  });

  it('covers seven days including today for the week', () => {
    const result = build([row('2026-12-16', 99), row('2026-12-17', 10), row('2026-12-23', 4)]);
    expect(result.weekDays).toEqual(result.days.slice(-7));
    expect(result.weekTotal).toBe(14);
    expect(result.weekAverage).toBe(2);
  });

  it('reaches into last month for the week, never marking those days unusual', () => {
    const rows = [row('2026-12-27', 99), row('2026-12-28', 500), row('2026-12-31', 20), row('2027-01-02', 5)];
    const result = build(rows, '2027-01-03');
    expect(result.weekDays).toHaveLength(7);
    expect(result.weekDays[0]).toEqual({ date: '2026-12-28', amount: 500, unusual: false });
    expect(result.weekDays.map((day) => day.amount)).toEqual([500, 0, 0, 20, 0, 5, 0]);
    expect(result.weekTotal).toBe(525);
    expect(result.weekAverage).toBe(75);
    expect(result.monthTotal).toBe(5);
  });

  it.each([
    ['2027-03-31', '2027-02-28', '2027-03-01', 40],
    ['2026-12-23', '2026-11-23', '2026-11-24', 40],
  ])('compares with the same day last month, or its last day: %s', (today, included, excluded, expected) => {
    expect(build([row(included, 40), row(excluded, 7)], today).lastMonthToDate).toBe(expected);
  });

  it('reads December of the year before as last month in January', () => {
    const rows = [row('2026-12-10', 40), row('2026-12-20', 7), row('2025-12-10', 9)];
    expect(build(rows, '2027-01-15').lastMonthToDate).toBe(40);
  });

  it('does not mark a day at exactly twice the average', () => {
    const rows = [1, 2, 3, 4, 5].map((day) => row(`2026-12-0${day}`, 10)).concat(row('2026-12-07', 20));
    const result = build(rows, '2026-12-07');
    expect(result.monthAverage).toBe(10);
    expect(result.days[6]).toEqual({ date: '2026-12-07', amount: 20, unusual: false });
  });

  it('marks a day above twice the average, from the seventh day on', () => {
    const month = (length: number) =>
      Array.from({ length }, (_, index) => row(`2026-12-0${index + 1}`, index === length - 1 ? 100 : 10));

    const seventh = build(month(7), '2026-12-07');
    expect(seventh.days.map((day) => day.unusual)).toEqual([false, false, false, false, false, false, true]);
    expect(seventh.weekDays).toEqual(seventh.days);
    expect(build(month(6), '2026-12-06').days.some((day) => day.unusual)).toBe(false);
  });
});

describe('buildBudgetPace', () => {
  it('gives what is left and how far ahead of the month spending is', () => {
    const entries = [budget('food', 1000, 900.6), budget('fun', 460, 264)];
    expect(buildBudgetPace(entries, '2026-12-23')).toEqual({ left: 295.4, ahead: 81.37 });
  });

  it('leaves transactions dated later this month out of the pace, but not out of what is left', () => {
    const entry = {
      ...budget('food', 310, 330),
      own: lines(['2026-12-23T00:00:00+00:00', 200], ['2026-12-24T00:00:00+00:00', 100]),
      childBreakdown: [lines(['2026-12-31T00:00:00+00:00', 30])],
    };
    expect(buildBudgetPace([entry], '2026-12-23')).toEqual({ left: -20, ahead: -30 });
  });

  it('is null without budgets', () => {
    expect(buildBudgetPace([], '2026-12-23')).toBeNull();
  });

  it('does not count a subcategory twice', () => {
    const entries = [budget('food', 400, 300), budget('out', 100, 80, 'food')];
    expect(buildBudgetPace(entries, '2026-12-23')?.left).toBe(100);
  });

  it('does not count a third level twice under a budgeted main category', () => {
    // food > out (no budget) > coffee
    const entries = [budget('food', 400, 300), budget('coffee', 50, 30, 'food')];
    expect(buildBudgetPace(entries, '2026-12-23')?.left).toBe(100);
  });

  it('counts both lower levels when the main category has no budget', () => {
    // food (no budget) > out > coffee: out's figures do not include coffee
    const entries = [budget('out', 100, 80, 'food'), budget('coffee', 50, 30, 'food')];
    expect(buildBudgetPace(entries, '2026-12-23')?.left).toBe(40);
  });
});
