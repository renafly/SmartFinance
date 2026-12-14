import fixtureJson from './__fixtures__/trade-republic-2026-12.json';
import { detectStatementParser } from './registry';
import { parseTrDate, tradeRepublicParser } from './trade-republic';
import type { PdfTextItem } from './types';

const fixture = fixtureJson as { pageCount: number; items: PdfTextItem[] };

/** Replaces the first item whose text contains `from`. */
function withBalanceReplaced(items: PdfTextItem[], from: string, to: string): PdfTextItem[] {
  const index = items.findIndex((item) => item.str.includes(from));
  return items.map((item, i) => (i === index ? { ...item, str: item.str.replace(from, to) } : item));
}

function shiftItem(items: PdfTextItem[], needle: string, dx: number): PdfTextItem[] {
  return items.map((item) => (item.str.includes(needle) ? { ...item, x: item.x + dx } : item));
}

/** Puts the item's left edge exactly between the ENTRADA and SAÍDA header left edges of its page. */
function moveToColumnMidpoint(items: PdfTextItem[], needle: string): PdfTextItem[] {
  const target = items.find((item) => item.str.includes(needle))!;
  const header = (text: string) => items.find((item) => item.page === target.page && item.str === text)!;
  const midpoint = (header('ENTRADA DE').x + header('SAÍDA DE').x) / 2;
  return items.map((item) => (item === target ? { ...item, x: midpoint } : item));
}

/** Changes only the closing balance in the page-1 summary line. */
function withSummaryClosing(items: PdfTextItem[], value: string): PdfTextItem[] {
  return items.map((item) => (item.page === 1 && item.str === '17 842,89 €' ? { ...item, str: value } : item));
}

const HEADER_TEXTS = new Set(['DATA', 'TIPO', 'DESCRIÇÃO', 'ENTRADA DE', 'SAÍDA DE', 'DINHEIRO', 'SALDO']);

/** Drops every transaction row, keeping headings, table headers and everything outside the section. */
function withoutTransactionRows(items: PdfTextItem[]): PdfTextItem[] {
  const start = items.find((item) => item.str === 'TRANSAÇÕES')!;
  const end = items.find((item) => item.str === 'SÍNTESE DO BALANÇO')!;
  const inSection = (item: PdfTextItem) =>
    (item.page > start.page || item.y > start.y) && (item.page < end.page || item.y < end.y) && item.y < 760 && item.y > 120;
  return items.filter((item) => !inSection(item) || HEADER_TEXTS.has(item.str) || item.str === 'TRANSAÇÕES');
}

/** Splits the trailing " €" of every item into its own item, keeping the original right edge. */
function withEuroSplit(items: PdfTextItem[]): PdfTextItem[] {
  return items.flatMap((item) => {
    if (!item.str.endsWith(' €')) return [item];
    const digits = item.str.slice(0, -2);
    const digitsWidth = item.w * (digits.length / item.str.length);
    return [
      { ...item, str: digits, w: digitsWidth },
      { ...item, str: '€', x: item.x + item.w - 4, w: 4 },
    ];
  });
}

describe('statement parser registry', () => {
  test('detects Trade Republic statements only', () => {
    expect(detectStatementParser(fixture.items)?.id).toBe('trade_republic');
    expect(detectStatementParser([{ page: 1, x: 0, y: 0, w: 0, str: 'Millennium bcp' }])).toBeNull();
    expect(detectStatementParser([])).toBeNull();
  });
});

describe('Trade Republic parser', () => {
  const s = tradeRepublicParser.parse(fixture.items);

  test('reads the statement header and summary', () => {
    expect(s).toMatchObject({ periodStart: '2026-12-01', periodEnd: '2026-12-13', openingBalance: 18268.69, closingBalance: 17842.89, currency: 'EUR', accountHolder: 'ACCOUNT HOLDER' });
    expect(s.parserVersion).toBe(1);
  });

  test('reads all 19 transactions with amounts, directions and balances', () => {
    expect(s.rows).toHaveLength(19);
    expect(s.rows[0]).toEqual({ sourceRow: 2, date: '2026-12-01', title: 'Saveback cash reward', rawType: 'Recompensa', kind: 'income', direction: 'in', amount: 1.46, balanceAfter: 18270.15 });
    expect(s.rows[3]).toMatchObject({ kind: 'investment', direction: 'out', amount: 1.46, title: expect.stringMatching(/^Savings plan execution IE00B3WJKG14 .*quantity: 0\.034828$/) });
    expect(s.rows.find((r) => r.title === 'ANTHROPIC* CLAUDE SUB')).toMatchObject({ date: '2026-12-05', kind: 'expense', amount: 22.14, rawType: 'Transação com cartão' });
    expect(s.rows.find((r) => r.title === 'CONTINENTE')).toMatchObject({ date: '2026-12-06', amount: 100, balanceAfter: 18231.16 }); // first row on page 2
    const sum = (d: 'in' | 'out') => +s.rows.filter((r) => r.direction === d).reduce((a, r) => a + r.amount, 0).toFixed(2);
    expect([sum('in'), sum('out')]).toEqual([250.88, 676.68]);
    expect(s.rows.some((r) => /InstiCash/.test(r.title))).toBe(false);
  });

  test('rejects a running-balance mismatch', () => {
    expect(() => tradeRepublicParser.parse(withBalanceReplaced(fixture.items, '18 270,15 €', '18 270,16 €'))).toThrow(expect.objectContaining({ code: 'balance_mismatch' }));
    expect(() => tradeRepublicParser.parse(withSummaryClosing(fixture.items, '17 842,90 €'))).toThrow(expect.objectContaining({ code: 'balance_mismatch' }));
  });

  test('rejects a row without its printed amount', () => {
    expect(() => tradeRepublicParser.parse(fixture.items.filter((i) => !i.str.includes('22,14')))).toThrow(expect.objectContaining({ code: 'malformed' }));
  });

  test('rejects a statement without transaction rows', () => {
    expect(() => tradeRepublicParser.parse(withoutTransactionRows(fixture.items))).toThrow(expect.objectContaining({ code: 'no_transactions' }));
  });

  test('recomputes columns on every page', () => {
    expect(tradeRepublicParser.parse(fixture.items.map((i) => (i.page === 2 ? { ...i, x: i.x + 30 } : i))).rows).toEqual(s.rows);
  });

  test('handles € arriving as a separate text item', () => {
    expect(tradeRepublicParser.parse(withEuroSplit(fixture.items)).rows).toEqual(s.rows);
  });

  test('classifies amounts near a column boundary and refuses ambiguous ones', () => {
    expect(tradeRepublicParser.parse(shiftItem(fixture.items, '85,37', -15)).rows.find((r) => r.title === 'MODELO')!.direction).toBe('out');
    expect(() => tradeRepublicParser.parse(moveToColumnMidpoint(fixture.items, '85,37'))).toThrow(expect.objectContaining({ code: 'malformed' }));
  });

  test('parses Portuguese dates across a year boundary and rejects impossible dates', () => {
    expect([parseTrDate('28', 'dez.', '2026'), parseTrDate('05', 'jan.', '2027'), parseTrDate('05', 'jan', '2027'), parseTrDate('31', 'fev.', '2027')]).toEqual(['2026-12-28', '2027-01-05', '2027-01-05', null]);
  });
});
