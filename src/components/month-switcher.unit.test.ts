jest.mock('@/components/date-picker-field', () => ({ MonthPickerField: () => null }));

import { shiftMonth } from './month-switcher';

describe('shiftMonth', () => {
  it('moves within a year', () => {
    expect(shiftMonth('2026-05', 1)).toBe('2026-06');
    expect(shiftMonth('2026-05', -1)).toBe('2026-04');
  });

  it('crosses year boundaries in both directions', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12');
  });

  it('accepts a full date and leaves unparseable input alone', () => {
    expect(shiftMonth('2026-02-01', 1)).toBe('2026-03');
    expect(shiftMonth('', 1)).toBe('');
    expect(shiftMonth('03-2026', 1)).toBe('03-2026');
  });
});
