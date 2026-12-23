import { buildNeeds, type NeedsTransaction } from './needs';

const row = (id: string, over: Partial<NeedsTransaction> = {}): NeedsTransaction => ({
  id,
  title: 'Gym',
  amount: 30,
  type: 'expense',
  accountId: 'a1',
  date: '2026-12-20',
  categoryId: 'c1',
  transferGroupId: null,
  reimbursementId: null,
  ruleId: null,
  ...over,
});

const build = (over: Partial<Parameters<typeof buildNeeds>[0]> = {}) =>
  buildNeeds({
    today: '2026-12-28',
    transactions: [],
    overBudgets: [],
    captures: 0,
    links: 0,
    freeToSpend: null,
    leftInBudgets: null,
    hasSavings: false,
    ...over,
  });

const duplicates = (...transactions: NeedsTransaction[]) => build({ transactions }).filter((need) => need.kind === 'duplicate');

describe('buildNeeds', () => {
  it('needs nothing from nothing', () => {
    expect(build()).toEqual([]);
  });

  it('points one need at the newest of a group', () => {
    expect(
      duplicates(
        row('1', { date: '2026-12-19' }),
        row('2', { date: '2026-12-21', title: ' GYM ' }),
        row('3', { date: '2026-12-20' }),
      ),
    ).toEqual([{ key: 'duplicate:2', kind: 'duplicate', transactionId: '2', title: ' GYM ', amount: 30, date: '2026-12-21' }]);
  });

  it.each<[string, Partial<NeedsTransaction>]>([
    ['two days apart', { date: '2026-12-22' }],
    ['another account', { accountId: 'a2' }],
    ['another type', { type: 'income' }],
    ['another amount', { amount: 30.01 }],
    ['another title', { title: 'Gym 2' }],
    ['a transfer', { transferGroupId: 't1' }],
  ])('is no duplicate with %s', (_, other) => {
    expect(duplicates(row('1'), row('2', other))).toEqual([]);
  });

  it('allows one of the two to come from a rule, not both', () => {
    expect(duplicates(row('1', { ruleId: 'r' }), row('2'))).toHaveLength(1);
    expect(duplicates(row('1', { ruleId: 'r' }), row('2', { ruleId: 'r' }))).toEqual([]);
  });

  it('looks at the last 14 days, up to today', () => {
    const pair = (date: string) => duplicates(row('1', { date }), row('2', { date }));
    expect(pair('2026-12-15')).toHaveLength(1);
    expect(pair('2026-12-14')).toEqual([]);
    expect(pair('2026-12-29')).toEqual([]);
  });

  it('counts rows without a category, transfer or reimbursement up to today', () => {
    const bare = { categoryId: null };
    const transactions = [
      row('1', bare),
      row('2', { ...bare, amount: 2 }),
      row('3', { ...bare, amount: 3, transferGroupId: 't' }),
      row('4', { ...bare, amount: 4, reimbursementId: 'x' }),
      row('5', { ...bare, amount: 5, date: '2026-12-29' }),
      row('6', { amount: 6 }),
    ];
    expect(build({ transactions })).toEqual([{ key: 'category', kind: 'category', count: 2 }]);
  });

  it('keeps the order', () => {
    const needs = build({
      transactions: [
        row('old', { date: '2026-12-18', title: 'A' }),
        row('old2', { date: '2026-12-18', title: 'A' }),
        row('new', { date: '2026-12-22', title: 'B', categoryId: null }),
        row('new2', { date: '2026-12-22', title: 'B' }),
      ],
      overBudgets: [
        { categoryId: 'z', name: 'Z', over: 1, limit: 10 },
        { categoryId: 'b', name: 'B', over: 9, limit: 10 },
      ],
      captures: 2,
      links: 1,
      freeToSpend: 500,
      leftInBudgets: 100,
      hasSavings: true,
    });
    expect(needs.map((need) => need.key)).toEqual([
      expect.stringMatching(/^duplicate:new/),
      expect.stringMatching(/^duplicate:old/),
      'overBudget:z',
      'overBudget:b',
      'confirm',
      'category',
      'link',
      'spare',
    ]);
  });

  describe('spare', () => {
    const spare = (over: Partial<Parameters<typeof buildNeeds>[0]> = {}) =>
      build({ freeToSpend: 500, leftInBudgets: 100, hasSavings: true, ...over }).find((need) => need.kind === 'spare');

    it('is what is free after the budgets, rounded down to 10', () => {
      expect(spare({ freeToSpend: 509.99 })).toEqual({ key: 'spare', kind: 'spare', amount: 400 });
    });

    it('does not add an overspent budget', () => {
      expect(spare({ leftInBudgets: -200 })).toMatchObject({ amount: 500 });
    });

    it('starts at 50', () => {
      expect(spare({ freeToSpend: 150 })).toMatchObject({ amount: 50 });
      expect(spare({ freeToSpend: 149.99 })).toBeUndefined();
    });

    it('waits for the last seven days of the month', () => {
      expect(spare({ today: '2026-12-25' })).toBeDefined();
      expect(spare({ today: '2026-12-24' })).toBeUndefined();
      expect(spare({ today: '2027-02-22' })).toBeDefined();
      expect(spare({ today: '2027-02-21' })).toBeUndefined();
    });

    it('needs savings and both numbers', () => {
      expect(spare({ hasSavings: false })).toBeUndefined();
      expect(spare({ freeToSpend: null })).toBeUndefined();
      expect(spare({ leftInBudgets: null })).toBeUndefined();
    });
  });
});
