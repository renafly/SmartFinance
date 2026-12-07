import {
  compareTransactions,
  describeTransactionDay,
  isDateSorted,
  transactionDay,
  type TransactionListSortKey,
} from './transaction-list';

function sortedIds(sortBy: TransactionListSortKey) {
  return [
    {
      id: 'created-first',
      title: 'Groceries',
      amount: 20,
      transaction_date: '2026-07-20',
      created_at: '2026-07-20T08:00:00.000Z',
    },
    {
      id: 'created-last',
      title: 'zzz Late Night Snack',
      amount: 20,
      transaction_date: '2026-07-20',
      created_at: '2026-07-20T18:00:00.000Z',
    },
    {
      id: 'different-date',
      title: 'awning repair',
      amount: 5,
      transaction_date: '2026-07-19',
      created_at: '2026-07-21T12:00:00.000Z',
    },
  ]
    .sort((a, b) => compareTransactions(a, b, sortBy))
    .map((transaction) => transaction.id);
}

describe('compareTransactions', () => {
  it('sorts newest transaction dates first and creation dates descending within the same day', () => {
    expect(sortedIds('newest')).toEqual(['created-last', 'created-first', 'different-date']);
  });

  it('keeps creation date descending as the tie-breaker for oldest-first ordering', () => {
    expect(sortedIds('oldest')).toEqual(['different-date', 'created-last', 'created-first']);
  });

  it('uses transaction date and creation date after amount ordering', () => {
    expect(sortedIds('amount_desc')).toEqual(['created-last', 'created-first', 'different-date']);
  });

  it('sorts titles A-Z case-insensitively for title_asc', () => {
    // "awning repair" < "Groceries" < "zzz Late Night Snack" once
    // case-folded, regardless of the original casing.
    expect(sortedIds('title_asc')).toEqual(['different-date', 'created-first', 'created-last']);
  });

  it('sorts titles Z-A case-insensitively for title_desc', () => {
    expect(sortedIds('title_desc')).toEqual(['created-last', 'created-first', 'different-date']);
  });
});

describe('date grouping', () => {
  it('keys a transaction by its calendar day', () => {
    expect(transactionDay('2026-12-07T23:30:00.000Z')).toBe('2026-12-07');
    expect(transactionDay('2026-12-07')).toBe('2026-12-07');
    expect(transactionDay(null)).toBe('');
  });

  it('describes today, yesterday (across month and year ends) and older days', () => {
    expect(describeTransactionDay('2026-12-07', '2026-12-07')).toBe('today');
    expect(describeTransactionDay('2026-12-06', '2026-12-07')).toBe('yesterday');
    expect(describeTransactionDay('2026-11-30', '2026-12-01')).toBe('yesterday');
    expect(describeTransactionDay('2025-12-31', '2026-01-01')).toBe('yesterday');
    expect(describeTransactionDay('2026-12-05', '2026-12-07')).toBe('other');
    expect(describeTransactionDay('', '2026-12-07')).toBe('other');
  });

  it('only groups by date while sorted by date', () => {
    expect(isDateSorted('newest')).toBe(true);
    expect(isDateSorted('oldest')).toBe(true);
    expect(isDateSorted('amount_desc')).toBe(false);
    expect(isDateSorted('title_asc')).toBe(false);
  });
});

