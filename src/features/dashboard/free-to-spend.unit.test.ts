import { buildFreeToSpend } from './free-to-spend';
import type { AccountLeg, UpcomingItem, UpcomingKind } from './upcoming-items';

const item = (date: string, amount: number, kind: UpcomingKind): UpcomingItem => ({
  key: `${date}:${amount}`,
  title: kind,
  date,
  amount,
  kind,
  anyDay: false,
});

const leg = (date: string, amount: number, accountId = 'main'): AccountLeg => ({
  id: `${date}:${amount}`,
  title: 'Leg',
  accountId,
  amount,
  date,
  transferGroupId: null,
});

const upcoming = [
  item('2026-12-26', -84.3, 'bill'),
  item('2026-12-28', -141.5, 'bill'),
  item('2026-12-29', 250, 'income'),
  item('2026-12-30', -400, 'bill'),
  item('2026-12-31', -400, 'move'),
];

const DEFAULTS = { countBills: true, countPlannedMoves: true, countExpectedIncome: false };

type Input = Parameters<typeof buildFreeToSpend>[0];
const build = ({ counts, ...input }: Partial<Omit<Input, 'counts'>> & { counts?: Partial<Input['counts']> } = {}) =>
  buildFreeToSpend({
    accounts: [{ id: 'main', current_balance: 2310.4 }],
    legs: [],
    upcoming,
    today: '2026-12-23',
    ...input,
    counts: { ...DEFAULTS, ...counts },
  });

describe('buildFreeToSpend', () => {
  it.each([
    [{}, 1284.6, 142],
    [{ countExpectedIncome: true }, 1534.6, 170],
    [{ countBills: false }, 1910.4, 212],
    [{ countBills: false, countPlannedMoves: false }, 2310.4, 256],
  ])('counts what the settings say: %j', (counts, free, perDay) => {
    const result = build({ counts });
    expect(result.freeToSpend).toBe(free);
    expect(result.perDay).toBe(perDay);
    expect(result.days).toHaveLength(31);
    expect(result.days.at(-1)).toEqual({ date: '2026-12-31', balance: free, expected: true });
  });

  it('ends the days on the number for every combination of settings', () => {
    for (const countBills of [true, false])
      for (const countPlannedMoves of [true, false])
        for (const countExpectedIncome of [true, false]) {
          const result = build({ counts: { countBills, countPlannedMoves, countExpectedIncome } });
          expect(result.days.at(-1)?.balance).toBe(result.freeToSpend);
        }
  });

  it('lists only the counted items and moves the balance on their days', () => {
    const result = build();
    expect(result.items.map((entry) => entry.kind)).toEqual(['bill', 'bill', 'bill', 'move']);
    expect(result.days[24]).toEqual({ date: '2026-12-25', balance: 2310.4, expected: true });
    expect(result.days[25]).toEqual({ date: '2026-12-26', balance: 2226.1, expected: true });
  });

  it('takes future-dated transactions out of the balance today', () => {
    const result = build({
      accounts: [{ id: 'main', current_balance: 100 }],
      legs: [leg('2026-12-24', -30)],
      upcoming: [item('2026-12-24', -30, 'bill')],
    });
    expect(result.balanceToday).toBe(130);
    expect(result.freeToSpend).toBe(100);
  });

  it('works back through past days, ignoring accounts that do not count', () => {
    const { days } = build({
      accounts: [{ id: 'main', current_balance: 1000 }],
      legs: [leg('2026-12-23', -40), leg('2026-12-22', 500), leg('2026-12-22', 900, 'savings')],
      upcoming: [],
    });
    expect(days[22]).toEqual({ date: '2026-12-23', balance: 1000, expected: false });
    expect(days[21]).toEqual({ date: '2026-12-22', balance: 1040, expected: false });
    expect(days[20]).toEqual({ date: '2026-12-21', balance: 540, expected: false });
  });

  it('lets card debt reduce the number', () => {
    const result = build({
      accounts: [{ id: 'main', current_balance: 100 }, { id: 'card', current_balance: -340 }],
      upcoming: [],
    });
    expect(result.freeToSpend).toBe(-240);
    expect(result.perDay).toBeNull();
  });

  it.each([
    [8, 0],
    [0, null],
  ])('gives %d euros over nine days a daily amount of %s', (current_balance, perDay) => {
    expect(build({ accounts: [{ id: 'main', current_balance }], upcoming: [] }).perDay).toBe(perDay);
  });

  it('sums cents exactly', () => {
    const accounts = [{ id: 'main', current_balance: 0.1 }, { id: 'card', current_balance: 0.2 }];
    expect(build({ accounts, upcoming: [] }).freeToSpend).toBe(0.3);
  });

  it('works on the last day of the month', () => {
    const result = build({ today: '2026-12-31', upcoming: [item('2026-12-31', -400, 'move')] });
    expect(result.perDay).toBe(1910);
    expect(result.days.at(-1)).toEqual({ date: '2026-12-31', balance: 1910.4, expected: false });
  });
});
