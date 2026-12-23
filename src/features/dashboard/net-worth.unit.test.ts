import { buildNetWorth, firstDayNeeded, type NetWorthAccount, type NetWorthLeg } from './net-worth';

const account = (id: string, type: string, balance: number): NetWorthAccount => ({ id, type, owner: null, balance });
const leg = (accountId: string, amount: number, date: string): NetWorthLeg => ({ accountId, amount, date });

const build = ({
  accounts,
  goals = [],
  legs = [],
  valuations = [],
}: {
  accounts: NetWorthAccount[];
  goals?: string[];
  legs?: NetWorthLeg[];
  valuations?: { account_id: string; as_of: string; value: number | string }[];
}) => buildNetWorth({ accounts, goalAccountIds: new Set(goals), legs, valuations, today: '2026-12-23' });

describe('buildNetWorth', () => {
  it('lowers the total by card debt and puts every account in one part', () => {
    const net = build({
      accounts: [
        account('bank', 'bank', 100.1),
        account('wallet', 'cash', 0.2),
        account('save', 'savings', 50),
        account('goal', 'savings', 30),
        account('ppr', 'ppr', 20),
        account('card', 'credit_card', -40),
      ],
      goals: ['goal'],
    });
    expect(net.total).toBe(160.3);
    expect(net.parts).toEqual([
      { key: 'invested', amount: 20 },
      { key: 'goals', amount: 30 },
      { key: 'savings', amount: 50 },
      { key: 'cash', amount: 100.3 },
      { key: 'cards', amount: -40 },
    ]);
  });

  it('counts a paid off card as cash and leaves out zero parts', () => {
    expect(build({ accounts: [account('card', 'credit_card', 5)] }).parts).toEqual([{ key: 'cash', amount: 5 }]);
    expect(build({ accounts: [account('bank', 'bank', 0)] }).parts).toEqual([]);
  });

  it('ignores rows dated after today', () => {
    const net = build({ accounts: [account('bank', 'bank', 70)], legs: [leg('bank', -30, '2026-12-31')] });
    expect(net.total).toBe(100);
    expect(net.change).toBe(0);
  });

  it('walks back to each of 12 month ends', () => {
    const net = build({
      accounts: [account('bank', 'bank', 1000)],
      legs: [
        leg('bank', 100, '2026-12-01'),
        leg('bank', 200, '2026-11-30'),
        leg('bank', 300, '2026-11-01'),
        leg('bank', 50, '2026-02-01'),
        leg('other', 999, '2026-12-02'),
      ],
    });
    expect(net.months).toHaveLength(12);
    expect(net.months[0]).toEqual({ month: '2026-01', total: 350 });
    expect(net.months.slice(-3)).toEqual([
      { month: '2026-10', total: 400 },
      { month: '2026-11', total: 900 },
      { month: '2026-12', total: 1000 },
    ]);
    expect(net.change).toBe(100);
  });

  it('adds later deposits to the latest valuation', () => {
    const net = build({
      accounts: [account('inv', 'investment', 500)],
      legs: [leg('inv', 100, '2026-12-10'), leg('inv', 100, '2026-12-20'), leg('inv', 70, '2026-12-28')],
      valuations: [
        { account_id: 'inv', as_of: '2026-11-15', value: 300 },
        { account_id: 'inv', as_of: '2026-12-15', value: '480.50' },
        { account_id: 'inv', as_of: '2026-12-30', value: 9999 },
      ],
    });
    expect(net.total).toBe(580.5);
    // November ended on the 15 November value, with no deposit after it
    expect(net.months[10].total).toBe(300);
  });

  it('splits the change into what was added and what the investments returned', () => {
    const net = build({
      accounts: [account('bank', 'bank', 900), account('inv', 'ppr', 1000)],
      legs: [leg('bank', -500, '2026-12-05'), leg('inv', 500, '2026-12-05'), leg('bank', 900, '2026-12-01')],
      valuations: [
        { account_id: 'inv', as_of: '2026-11-30', value: 2000 },
        { account_id: 'inv', as_of: '2026-12-20', value: 2740 },
      ],
    });
    expect(net.change).toBe(1140);
    expect(net.added).toBe(900);
    expect(net.returns).toBe(240);
  });
});

describe('firstDayNeeded', () => {
  const valued = (account_id: string, as_of: string) => ({ account_id, as_of, value: 1 });

  it('goes back to the last valuation made before the months shown', () => {
    expect(firstDayNeeded([valued('a', '2026-12-01')], '2026-12-23')).toBe('2026-02-01');
    expect(firstDayNeeded([valued('a', '2024-01-05'), valued('a', '2025-06-30'), valued('b', '2025-09-01')], '2026-12-23')).toBe('2025-06-30');
  });
});
