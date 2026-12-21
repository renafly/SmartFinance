import fixtureJson from './__fixtures__/activobank-2026-11.json';
import trFixtureJson from './__fixtures__/trade-republic-2026-12.json';
import { activoBankParser } from './activobank';
import { detectStatementParser } from './registry';
import type { PdfTextItem } from './types';

// Real extraction (unpdf, same as the edge function) with names, addresses and account/card numbers redacted.
const items = (fixtureJson as { items: PdfTextItem[] }).items;

test('detects ActivoBank statements and nothing else', () => {
  expect(detectStatementParser(items)?.id).toBe('activobank');
  expect(activoBankParser.detect((trFixtureJson as { items: PdfTextItem[] }).items)).toBe(false);
});

test('parses every row across pages, checked against the running balance', () => {
  const s = activoBankParser.parse(items);
  expect(s).toMatchObject({ bankName: 'ActivoBank', periodStart: '2026-11-02', periodEnd: '2026-11-30', openingBalance: 2957.83, closingBalance: 7131.53, accountHolder: 'ACCOUNT HOLDER' });
  expect(s.rows).toHaveLength(60);
  expect(s.rows[0]).toMatchObject({ sourceRow: 2, date: '2026-11-02', rawType: 'DD', kind: 'expense', direction: 'out', amount: 167, balanceAfter: 2790.83 });
  expect(s.rows[2]).toMatchObject({ title: 'TRF. P/O XXXXXX XXXXXX XXXXXX XXXXXXXX XXXXXX', direction: 'in', amount: 621.01 });
  // "2 500.00" comes out of the PDF as two pieces.
  expect(s.rows.find((r) => r.amount === 2500)).toMatchObject({ direction: 'out', balanceAfter: 735.34 });
  expect(s.rows.find((r) => r.title === 'TRANSFERENCIA - VENCIMENTO')).toMatchObject({ date: '2026-11-27', direction: 'in', amount: 6489.28 });
});

test('refuses a statement whose balances do not add up', () => {
  const tampered = items.map((item) => (item.str === '17.20' ? { ...item, str: '17.30' } : item));
  expect(() => activoBankParser.parse(tampered)).toThrow(expect.objectContaining({ code: 'balance_mismatch' }));
});

test('statements spanning New Year date January rows in the next year', () => {
  const shifted = items.map((item) => {
    if (item.str === '2026/11/02') return { ...item, str: '2026/12/02' };
    if (item.str === '11.02 11.02') return { ...item, str: '01.02 01.02' };
    return item;
  });
  const s = activoBankParser.parse(shifted);
  expect(s.rows[0].date).toBe('2027-01-02');
});
