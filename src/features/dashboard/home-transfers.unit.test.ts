import type { LinkTransaction, ReplenishmentLinks } from '@/repositories/replenishments.repository';

import { buildRepayment, latestTransfers, movedThisMonth, repaymentGroupIds, type HomeTransfer } from './home-transfers';

const transfer = (groupId: string, amount: number, date: string, from: string | null = 'a', to: string | null = 'b'): HomeTransfer => ({
  groupId,
  from,
  to,
  amount,
  date,
});

const leg = (id: string, type: 'income' | 'expense', accountId: string, date: string, group: string | null): LinkTransaction => ({
  id,
  title: id,
  amount: 100,
  type,
  transactionDate: date,
  accountId,
  transferGroupId: group,
});

/** Both legs of a transfer: `<group>-out` leaves `from`, `<group>-in` arrives in `to`. */
const pair = (group: string, from: string, to: string, date: string) => [
  leg(`${group}-out`, 'expense', from, date, group),
  leg(`${group}-in`, 'income', to, date, group),
];

const byId = (rows: LinkTransaction[]) => new Map(rows.map((row) => [row.id, row]));
const allocation = (inboundLegId: string, expenseId: string, amount: number) => ({
  id: `${inboundLegId}:${expenseId}`,
  inboundLegId,
  expenseId,
  expenseAccountId: 'card',
  amount,
});
const routing = (inboundLegId: string, outboundLegId: string, amount: number) => ({
  id: `${inboundLegId}:${outboundLegId}`,
  inboundLegId,
  outboundLegId,
  amount,
});

const expense = { ...leg('tv', 'expense', 'card', '2026-11-02', null), title: 'TV' };

const chain = [
  ...pair('g1', 'savings', 'joint', '2026-12-01T10:00:00'),
  ...pair('g2', 'joint', 'mine', '2026-12-02'),
  ...pair('g3', 'mine', 'card', '2026-12-03'),
  expense,
];
const chainLinks: ReplenishmentLinks = {
  allocations: [allocation('g3-in', 'tv', 60)],
  routings: [routing('g1-in', 'g2-out', 50), routing('g2-in', 'g3-out', 80)],
};

describe('movedThisMonth', () => {
  it('counts money passing through an account once', () => {
    const transfers = [transfer('g1', 100.1, '2026-12-01'), transfer('g2', 100.1, '2026-12-02')];
    expect(movedThisMonth(transfers, [{ from: 'g1', to: 'g2', amount: 100.1 }], '2026-12-23')).toBe(100.1);
  });

  it('keeps the onward transfer when the first one was last month', () => {
    const transfers = [transfer('g1', 100, '2026-11-30'), transfer('g2', 100, '2026-12-01')];
    expect(movedThisMonth(transfers, [{ from: 'g1', to: 'g2', amount: 100 }], '2026-12-23')).toBe(100);
  });

  it('leaves out later-dated rows and never goes below zero', () => {
    const transfers = [transfer('g1', 10, '2026-12-23T23:00:00'), transfer('g2', 5, '2026-12-24')];
    expect(movedThisMonth(transfers, [], '2026-12-23')).toBe(10);
    expect(movedThisMonth(transfers, [{ from: 'g1', to: 'g1', amount: 99 }], '2026-12-23')).toBe(0);
  });

  it('counts a transfer with only one visible side', () => {
    expect(movedThisMonth([transfer('g1', 7, '2026-12-01', null, 'b')], [], '2026-12-23')).toBe(7);
  });
});

describe('buildRepayment', () => {
  const build = (links: ReplenishmentLinks, rows = chain, total = 100) =>
    buildRepayment({ links, transactions: byId(rows), replenishable: new Map([['tv', total]]) });

  it('walks a chain of three, capped by each routing', () => {
    expect(build(chainLinks)).toEqual({
      expenseId: 'tv',
      title: 'TV',
      steps: [
        { accountId: 'savings', amount: 50, date: '2026-12-01' },
        { accountId: 'joint', amount: 60, date: '2026-12-02' },
        { accountId: 'mine', amount: 60, date: '2026-12-03' },
        { accountId: 'card', amount: 60, date: '2026-12-03' },
      ],
      paid: 60,
      total: 100,
      outstanding: 40,
      transfers: 1,
    });
    expect([...repaymentGroupIds({ links: chainLinks, transactions: byId(chain), replenishable: new Map([['tv', 100]]) })].sort())
      .toEqual(['g1', 'g2', 'g3']);
  });

  it('stops at a leg it has already seen', () => {
    const links = { ...chainLinks, routings: [...chainLinks.routings, routing('g3-in', 'g1-out', 500)] };
    expect(build(links)!.steps).toHaveLength(4);
  });

  it('stops at income that is not a transfer', () => {
    const salary = leg('salary', 'income', 'mine', '2026-12-01', null);
    const links = { allocations: chainLinks.allocations, routings: [routing('salary', 'g3-out', 60)] };
    expect(build(links, [...chain, salary])!.steps.map((step) => step.accountId)).toEqual(['mine', 'card']);
  });

  it('keeps an unknown account for a side the viewer cannot see', () => {
    const rows = chain.filter((row) => row.id !== 'g3-out');
    expect(build(chainLinks, rows)!.steps.map((step) => step.accountId)).toEqual(['', 'card']);
  });

  it('gives nothing when the expense is repaid', () => {
    expect(build(chainLinks, chain, 60)).toBeNull();
  });

  it('takes the expense repaid most recently', () => {
    const car = { ...expense, id: 'car', title: 'Car' };
    const links = { allocations: [allocation('g3-in', 'tv', 10), allocation('g1-in', 'car', 10)], routings: [] };
    const result = buildRepayment({
      links,
      transactions: byId([...chain, car]),
      replenishable: new Map([['tv', 100], ['car', 100]]),
    });
    expect(result!.title).toBe('TV');
  });
});

describe('latestTransfers', () => {
  it('gives the two newest not already shown', () => {
    const transfers = [transfer('a', 1, '2026-12-01'), transfer('b', 1, '2026-12-03'), transfer('c', 1, '2026-12-02'), transfer('d', 1, '2026-12-04')];
    expect(latestTransfers(transfers, new Set(['d'])).map((item) => item.groupId)).toEqual(['b', 'c']);
  });
});
