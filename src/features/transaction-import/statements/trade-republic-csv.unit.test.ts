import { buildStatementPreview } from './preview';
import { parseTradeRepublicCsv } from './trade-republic-csv';

const HEADER = '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"';
const row = (date: string, type: string, name: string, amount: string, description: string, id: string, extra: { category?: string; fee?: string } = {}) =>
  `"${date}T10:00:00.000000Z","${date}","DEFAULT","${extra.category ?? 'CASH'}","${type}","","${name}","","","","${amount}","${extra.fee ?? ''}","","EUR","","","","${description}","${id}","","","",""`;

const csv = [
  HEADER,
  row('2026-12-06', 'TRANSFER_INSTANT_INBOUND', 'JANE DOE', '441.310000', 'Incoming transfer from JANE DOE (XX00TEST)', 'id-1'),
  row('2026-12-10', 'CARD_TRANSACTION', 'SHOP A', '-12.100000', 'SHOP A', 'id-2'),
  row('2026-12-10', 'CARD_TRANSACTION', 'SHOP A', '-12.100000', 'SHOP A', 'id-3'),
  row('2026-12-07', 'CARD_TRANSACTION', 'GLOW', '-22.340000', 'PHARMACY B', 'id-4'),
  '',
].join('\n');

test('maps a Trade Republic CSV export to a statement', () => {
  const statement = parseTradeRepublicCsv(csv)!;
  expect(statement).toMatchObject({ parserId: 'trade_republic_csv', bankName: 'Trade Republic', periodStart: '2026-12-06', periodEnd: '2026-12-10', openingBalance: null, closingBalance: null });
  expect(statement.rows[0]).toEqual({
    sourceRow: 2, date: '2026-12-06', title: 'Incoming transfer from JANE DOE (XX00TEST)', rawType: 'TRANSFER_INSTANT_INBOUND',
    kind: 'income', direction: 'in', amount: 441.31, balanceAfter: null, externalId: 'id-1',
  });
  expect(statement.rows[3]).toMatchObject({ title: 'PHARMACY B', kind: 'expense', direction: 'out', amount: 22.34 });
});

test('two identical payments on the same day stay two rows', () => {
  const statement = parseTradeRepublicCsv(csv)!;
  const preview = buildStatementPreview({ statement, accountId: 'acc', existing: [], categoryHistory: [] });
  expect(preview.rows.filter((r) => r.status === 'exact_duplicate')).toEqual([]);
  expect(new Set(preview.rows.map((r) => r.candidate!.sourceFingerprint)).size).toBe(4);
});

test('refuses rows it cannot map safely instead of guessing', () => {
  expect(() => parseTradeRepublicCsv([HEADER, row('2026-12-06', 'BUY', 'ETF', '-100', 'ETF', 'id-9', { category: 'TRADING' })].join('\n'))).toThrow(expect.objectContaining({ code: 'unsupported_rows' }));
  expect(() => parseTradeRepublicCsv([HEADER, row('2026-12-06', 'CARD_TRANSACTION', 'X', '-10', 'X', 'id-9', { fee: '-1' })].join('\n'))).toThrow(expect.objectContaining({ code: 'unsupported_rows' }));
  expect(() => parseTradeRepublicCsv([HEADER, row('2026-12-06', 'CARD_TRANSACTION', 'X', 'abc', 'X', 'id-9')].join('\n'))).toThrow(expect.objectContaining({ code: 'malformed' }));
});

test('returns null for other CSV files', () => {
  expect(parseTradeRepublicCsv('date,title,amount\n2026-12-01,Coffee,-3.50')).toBeNull();
});
