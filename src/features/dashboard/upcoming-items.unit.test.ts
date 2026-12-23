import type { ResolvedOccurrence, ResolvedTransactionLeg } from '@/features/planned-items/types';

import { buildUpcomingItems, recurringDates, type AccountLeg, type RecurringRule } from './upcoming-items';

const rule = (values: Partial<RecurringRule>) =>
  ({
    id: 'r1',
    title: 'Rule',
    account_id: 'main',
    destination_account_id: null,
    destination_pot_id: null,
    amount: 400,
    type: 'expense',
    rule_kind: 'transaction',
    frequency: 'monthly',
    next_run: '2026-12-24',
    excluded_months: [],
    end_condition: 'never',
    end_date: null,
    end_after_occurrences: null,
    occurrences_count: 0,
    is_active: true,
    ...values,
  }) as RecurringRule;

const leg = (values: Partial<AccountLeg>): AccountLeg => ({
  id: 't1',
  title: 'Leg',
  accountId: 'main',
  amount: -30,
  date: '2026-12-24',
  transferGroupId: null,
  ...values,
});

const planned = (
  legs: [ResolvedTransactionLeg['role'], string, number][],
  { status = 'planned', isValid = true } = {},
) =>
  ({
    occurrence: { plannedItemId: 'p1', status },
    isValid,
    transactionLegs: legs.map(([role, accountId, amount]) => ({ role, accountId, amount })),
  }) as unknown as ResolvedOccurrence;

const build = (input: Partial<Parameters<typeof buildUpcomingItems>[0]>) =>
  buildUpcomingItems({
    countedAccountIds: new Set(['main', 'card']),
    legs: [],
    rules: [],
    planned: [],
    plannedNames: new Map([['p1', 'Gym']]),
    today: '2026-12-23',
    monthEnd: '2026-12-31',
    ...input,
  });

describe('recurringDates', () => {
  it.each<[Partial<RecurringRule>, string, string, string[]]>([
    [{ next_run: '2027-01-31' }, '2027-01-30', '2027-02-28', ['2027-01-31', '2027-02-28']],
    // the next step starts from the clamped day, as the database does
    [{ next_run: '2027-01-31' }, '2027-01-30', '2027-03-31', ['2027-01-31', '2027-02-28', '2027-03-28']],
    [{ next_run: '2028-02-29', frequency: 'yearly' }, '2028-02-01', '2029-03-31', ['2028-02-29', '2029-02-28']],
    [{ next_run: '2026-12-20' }, '2026-12-23', '2026-12-31', ['2026-12-23']],
    [{ next_run: '2026-12-09', frequency: 'weekly' }, '2026-12-23', '2026-12-31', ['2026-12-23', '2026-12-23', '2026-12-23', '2026-12-30']],
    [{ frequency: 'weekly' }, '2026-12-23', '2026-12-31', ['2026-12-24', '2026-12-31']],
    [{ frequency: 'daily', end_condition: 'date', end_date: '2026-12-25' }, '2026-12-23', '2026-12-31', ['2026-12-24', '2026-12-25']],
    [{ frequency: 'daily', end_condition: 'count', end_after_occurrences: 5, occurrences_count: 4 }, '2026-12-23', '2026-12-31', ['2026-12-24']],
    [{ next_run: '2026-11-15', frequency: 'custom', excluded_months: [12] }, '2026-11-10', '2027-01-31', ['2026-11-15', '2027-01-15']],
    [{ frequency: 'custom', excluded_months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, '2026-12-23', '2026-12-31', ['2026-12-24']],
    [{ is_active: false }, '2026-12-23', '2026-12-31', []],
  ])('%j from %s to %s', (values, today, monthEnd, expected) => {
    expect(recurringDates(rule(values), today, monthEnd)).toEqual(expected);
  });
});

describe('buildUpcomingItems', () => {
  it('ignores a transfer between two counted accounts', () => {
    const legs = [leg({ transferGroupId: 'g' }), leg({ id: 't2', accountId: 'card', amount: 30, transferGroupId: 'g' })];
    const rules = [rule({ rule_kind: 'transfer', destination_account_id: 'card' })];
    expect(build({ legs, rules })).toEqual([]);
  });

  it('reports money leaving for a pot or an uncounted account as a move', () => {
    for (const destination of [{ destination_pot_id: 'pot' }, { destination_account_id: 'savings' }]) {
      expect(build({ rules: [rule({ rule_kind: 'transfer', ...destination })] })).toEqual([
        expect.objectContaining({ kind: 'move', amount: -400, date: '2026-12-24', anyDay: false }),
      ]);
    }
  });

  it('gives one item for each date a rule still falls on', () => {
    const items = build({ rules: [rule({ frequency: 'weekly' })] });
    expect(items.map((item) => [item.date, item.kind])).toEqual([['2026-12-24', 'bill'], ['2026-12-31', 'bill']]);
    expect(new Set(items.map((item) => item.key)).size).toBe(2);
  });

  it('reads an unpaid planned expense with no destination', () => {
    expect(build({ planned: [planned([['plain_expense', 'main', 60]])] })).toEqual([
      { key: 'planned:p1', title: 'Gym', date: '2026-12-31', amount: -60, kind: 'bill', anyDay: true },
    ]);
  });

  it('nets the legs of planned income and planned transfers', () => {
    expect(build({ planned: [planned([['income', 'main', 250]])] })[0]).toMatchObject({ kind: 'income', amount: 250 });
    const out = planned([['transfer_source', 'main', 100], ['transfer_destination', 'savings', 100]]);
    expect(build({ planned: [out] })[0]).toMatchObject({ kind: 'move', amount: -100 });
    const inside = planned([['transfer_source', 'main', 100], ['transfer_destination', 'card', 100]]);
    expect(build({ planned: [inside] })).toEqual([]);
  });

  it.each([
    { status: 'confirmed' },
    { status: 'matched' },
    { status: 'skipped' },
    { status: 'cancelled' },
    { isValid: false },
  ])('skips planned items that are %j', (state) => {
    expect(build({ planned: [planned([['plain_expense', 'main', 60]], state)] })).toEqual([]);
  });

  it('keeps only future-dated transactions', () => {
    expect(build({ legs: [leg({ date: '2026-12-23' }), leg({ date: '2027-01-01' })] })).toEqual([]);
    expect(build({ legs: [leg({ date: '2026-12-24' })] })).toEqual([
      { key: 'transaction:t1', title: 'Leg', date: '2026-12-24', amount: -30, kind: 'bill', anyDay: false },
    ]);
  });

  it('dates and names a transfer from its counted leg', () => {
    const legs = [
      leg({ id: 'in', title: 'In', accountId: 'savings', amount: 400, date: '2026-12-26', transferGroupId: 'g' }),
      leg({ id: 'out', title: 'Out', amount: -400, date: '2026-12-30', transferGroupId: 'g' }),
    ];
    expect(build({ legs })).toEqual([expect.objectContaining({ title: 'Out', date: '2026-12-30', amount: -400, kind: 'move' })]);
  });

  it('nets a planned occurrence with several destinations', () => {
    const split = planned([
      ['transfer_source', 'main', 30.1],
      ['transfer_destination', 'card', 30.1],
      ['transfer_source', 'main', 20.2],
      ['transfer_destination', 'savings', 20.2],
    ]);
    expect(build({ planned: [split] })).toEqual([expect.objectContaining({ kind: 'move', amount: -20.2 })]);
  });

  it('sorts by date, then title', () => {
    const legs = [
      leg({ id: 'a', title: 'B', date: '2026-12-25' }),
      leg({ id: 'b', title: 'Z', date: '2026-12-24', amount: 5 }),
      leg({ id: 'c', title: 'A', date: '2026-12-25' }),
    ];
    expect(build({ legs }).map((item) => item.title)).toEqual(['Z', 'A', 'B']);
  });
});
