import { suggestCsvMapping } from '../preview';
import { parseCsv } from '../csv';
import { buildStatementPreview } from './preview';
import { parseMappedCsv } from './generic-csv';
import { parseStatementCsv } from './registry';

// The shape of a typical Portuguese bank export: semicolons, comma decimals, separate debit/credit columns, a footer.
const bankCsv = [
  'Data Mov.;Data Valor;Descrição;Débito;Crédito;Saldo',
  '02-11-2026;02-11-2026;COMPRA SHOP A;12,50;;1.000,00',
  '02-11-2026;02-11-2026;COMPRA SHOP A;12,50;;987,50',
  '03-11-2026;03-11-2026;TRF SALARY;;1.234,56;2.222,06',
  ';;Saldo final;;;2.222,06',
].join('\n');

test('unknown CSVs are left to the column mapping', () => {
  expect(parseStatementCsv(bankCsv)).toBeNull();
  expect(suggestCsvMapping(parseCsv(bankCsv).headers)).toEqual({ date: 'Data Mov.', title: 'Descrição', debit: 'Débito', credit: 'Crédito' });
});

test('reads debit/credit columns, keeps identical rows apart and reports unreadable lines', () => {
  const { statement, invalid } = parseMappedCsv(bankCsv, { date: 'Data Mov.', title: 'Descrição', debit: 'Débito', credit: 'Crédito' }, { locale: 'pt-PT', dateOrder: 'dmy' });
  expect(statement.rows.map((r) => [r.sourceRow, r.date, r.title, r.direction, r.amount])).toEqual([
    [2, '2026-11-02', 'COMPRA SHOP A', 'out', 12.5],
    [3, '2026-11-02', 'COMPRA SHOP A', 'out', 12.5],
    [4, '2026-11-03', 'TRF SALARY', 'in', 1234.56],
  ]);
  expect(statement).toMatchObject({ parserId: 'generic_csv', periodStart: '2026-11-02', periodEnd: '2026-11-03', openingBalance: null });
  expect(invalid).toEqual([{ sourceRow: 5, errors: ['amount_invalid', 'date_invalid'] }]);
  const preview = buildStatementPreview({ statement, accountId: 'acc', existing: [], categoryHistory: [] });
  expect(preview.counts.ready).toBe(3);
});

test('one signed amount column, dates with a time, dot decimals', () => {
  const { statement } = parseMappedCsv(
    'Started Date,Description,Amount\n2026-12-01 09:30:33,Coffee,-3.50\n2026-12-02 10:00:00,Refund,1,234.00',
    { date: 'Started Date', title: 'Description', amount: 'Amount' },
    { locale: 'en-GB', dateOrder: 'dmy' },
  );
  expect(statement.rows.map((r) => [r.date, r.direction, r.amount])).toEqual([['2026-12-01', 'out', 3.5], ['2026-12-02', 'in', 1]]);
});

test('a mapping that reads nothing is refused', () => {
  expect(() => parseMappedCsv(bankCsv, { date: 'Descrição', title: 'Descrição', amount: 'Descrição' }, {})).toThrow(expect.objectContaining({ code: 'no_transactions' }));
});
