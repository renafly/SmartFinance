import { investmentPerformance } from './investment-performance';

describe('investmentPerformance', () => {
  it('has no value or return until a value is recorded', () => {
    expect(investmentPerformance(1000, [])).toEqual({ contributed: 1000, value: null, asOf: null, gain: null, gainRatio: null });
  });

  it('uses the latest value and nets it against money put in', () => {
    const result = investmentPerformance(10500, [
      { account_id: 'a', as_of: '2026-06-30', value: 11000 },
      { account_id: 'a', as_of: '2026-12-17', value: '12104.55' },
      { account_id: 'a', as_of: '2026-09-30', value: 11800 },
    ]);
    expect(result.value).toBe(12104.55);
    expect(result.asOf).toBe('2026-12-17');
    expect(result.gain).toBe(1604.55);
    expect(result.gainRatio).toBeCloseTo(0.1528, 4);
  });

  it('shows a loss as a negative return', () => {
    expect(investmentPerformance(1000, [{ account_id: 'a', as_of: '2026-12-01', value: 900.1 }]).gain).toBe(-99.9);
  });

  it('has no ratio when nothing was put in', () => {
    expect(investmentPerformance(0, [{ account_id: 'a', as_of: '2026-12-01', value: 50 }]).gainRatio).toBeNull();
  });
});
