import { parseStatementCsv } from './registry';

const HEADER = 'Action,Time (UTC),Notes,ID,Total,Currency (Total)';
const csv = [
  HEADER,
  'Deposit,2026-12-01 09:30:33+00:00,"Bank Transfer",id-1,24.37,"EUR"',
  'Spending cashback,2026-12-03 02:04:48+00:00,,id-2,0.49,"EUR"',
  'Spending cashback,2026-12-03 02:04:48+00:00,,id-3,0.49,"EUR"',
  'Withdrawal,2026-12-17 14:01:25+00:00,"Sent to bank",id-4,-50.00,"EUR"',
  '',
].join('\n');

test('maps a Trading 212 CSV export to a statement', () => {
  const statement = parseStatementCsv(csv)!;
  expect(statement).toMatchObject({ parserId: 'trading212_csv', bankName: 'Trading 212', periodStart: '2026-12-01', periodEnd: '2026-12-17', openingBalance: null });
  expect(statement.rows[0]).toEqual({
    sourceRow: 2, date: '2026-12-01', title: 'Deposit', rawType: 'Deposit', kind: 'income', direction: 'in', amount: 24.37, balanceAfter: null, externalId: 'id-1',
  });
  expect(statement.rows).toHaveLength(2);
  expect(statement.rows[1]).toMatchObject({ title: 'Withdrawal', kind: 'expense', direction: 'out', amount: 50 });
});

test('card debits use the merchant name from newer exports', () => {
  const statement = parseStatementCsv([
    'Action,Time (UTC),Notes,ID,Total,Currency (Total),Merchant name,Merchant category',
    'Card debit,2026-11-08 12:15:36+00:00,,id-1,-7.38,"EUR","Shop A","RETAIL_STORES"',
    'Spending cashback,2026-11-08 02:04:42+00:00,,id-2,0.37,"EUR",,',
    'Interest on cash,2026-11-09 02:04:42+00:00,,id-3,0.02,"EUR",,',
  ].join('\n'))!;
  expect(statement.rows.map((r) => [r.title, r.rawType, r.direction, r.amount])).toEqual([
    ['Shop A', 'Card debit', 'out', 7.38],
  ]);
});

test('cashback and interest rows are ignored', () => {
  expect(parseStatementCsv(csv)!.rows.map((r) => r.rawType)).toEqual(['Deposit', 'Withdrawal']);
  expect(() => parseStatementCsv([HEADER, 'Spending cashback,2026-12-03 02:04:48+00:00,,id-2,0.49,"EUR"'].join('\n')))
    .toThrow(expect.objectContaining({ code: 'no_transactions' }));
});

test('refuses actions it does not know instead of guessing', () => {
  expect(() => parseStatementCsv([HEADER, 'Market buy,2026-12-01 09:30:33+00:00,,id-9,-100,"EUR"'].join('\n'))).toThrow(expect.objectContaining({ code: 'unsupported_rows' }));
  expect(() => parseStatementCsv([HEADER, 'Deposit,2026-12-01 09:30:33+00:00,,id-9,10,"USD"'].join('\n'))).toThrow(expect.objectContaining({ code: 'malformed' }));
});
