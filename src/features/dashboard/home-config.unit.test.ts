import {
  DEFAULT_HOME_CONFIG,
  HOME_SECTIONS,
  homeConfigToRowValues,
  moveSection,
  normalizeSectionOrder,
  rowToHomeConfig,
} from './home-config';

describe('home config', () => {
  it('drops unknown and repeated names and adds missing ones at the end', () => {
    expect(normalizeSectionOrder(['latest', 'gone', 'latest', 'spend']))
      .toEqual(['latest', 'spend', 'wealth', 'needs', 'budgets', 'transfers', 'invest', 'goals']);
  });

  it('moves past sections that are not available yet', () => {
    const available = ['spend', 'wealth', 'needs', 'latest'] as const;
    const next = moveSection([...HOME_SECTIONS], 'latest', -1, available);
    expect(next.filter((s) => available.includes(s as never))).toEqual(['spend', 'wealth', 'latest', 'needs']);
  });

  it('leaves the order alone at either end', () => {
    expect(moveSection([...HOME_SECTIONS], 'spend', -1, HOME_SECTIONS)).toEqual([...HOME_SECTIONS]);
    expect(moveSection([...HOME_SECTIONS], 'goals', 1, HOME_SECTIONS)).toEqual([...HOME_SECTIONS]);
  });

  it('defaults to everything shown, bills and moves counted, income not', () => {
    expect(DEFAULT_HOME_CONFIG).toMatchObject({ hiddenSections: [], excludedAccountIds: [], showMainNumber: true,
      showDailyAmount: true, showTimeline: true, countBills: true, countPlannedMoves: true, countExpectedIncome: false });
  });

  it('survives a round trip through the row', () => {
    const config = { ...DEFAULT_HOME_CONFIG, hiddenSections: ['needs' as const], excludedAccountIds: ['a1'], countBills: false };
    expect(rowToHomeConfig({ ...homeConfigToRowValues(config), profile_id: 'p', created_at: '', updated_at: '' } as never)).toEqual(config);
  });
});
