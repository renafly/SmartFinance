import fixtureJson from './__fixtures__/trade-republic-2026-12.json';
import { detectStatementParser } from './registry';
import { parseTrDate, tradeRepublicParser } from './trade-republic';
import { buildStatementPreview, summarizeSelection, validateImportSelection } from './preview';
import { expectedRepositionTransfers, type RepositionRunInput } from './repositions';
import type { PdfTextItem, StatementRow } from './types';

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

describe('statement preview', () => {
  const s = tradeRepublicParser.parse(fixture.items);
  const p = buildStatementPreview({ statement: s, accountId: 'tr', existing: [], categoryHistory: [] });
  const twin = { ...s, rows: [s.rows[7], { ...s.rows[7], sourceRow: 99, balanceAfter: s.rows[7].balanceAfter! - s.rows[7].amount }] };
  const fp = p.rows[0].candidate!.sourceFingerprint;
  const again = buildStatementPreview({ statement: s, accountId: 'tr', existing: [{ id: 't1', accountId: 'tr', title: 'Saveback cash reward', amount: 1.46, type: 'income', transactionDate: '2026-12-01T00:00:00Z', importFingerprint: fp }], categoryHistory: [] });
  const cont = s.rows.find((r) => r.title === 'CONTINENTE')!;
  const manual = buildStatementPreview({ statement: s, accountId: 'tr', categoryHistory: [], existing: [
    { id: 'm1', accountId: 'tr', title: 'Supermercado', amount: 100, type: 'expense', transactionDate: '2026-12-07' },
    { id: 'r1', accountId: 'cgd', originalAccountId: 'tr', title: 'Pet food', amount: 112.47, type: 'expense', transactionDate: '2026-12-08' },
  ] });
  const inTransfer = (amount: number, date: string, sourceRow: number): StatementRow => ({ sourceRow, date, title: 'Incoming transfer from ACCOUNT HOLDER (REDACTED)', rawType: 'Transferência', kind: 'income', direction: 'in', amount, balanceAfter: sourceRow });
  const five = [63.97, 112.47, 7.21, 17.15, 84.18]; // = 284.98
  const run = (over: Partial<RepositionRunInput> = {}): RepositionRunInput => ({ runId: 'run1', runTitle: null, confirmedAt: '2026-12-10T10:00:00Z',
    sources: [{ pot_id: null, resolved_account_id: 'cgd', amount: 284.98 }],
    transactions: five.map((amount) => ({ account_id: 'tr', amount, new_sources: [{ source_type: 'account', account_id: 'cgd', pot_id: null, amount }] })), ...over });
  const rp = buildStatementPreview({ statement: { ...s, rows: [inTransfer(284.98, '2026-12-11', 2), inTransfer(285, '2026-12-11', 3), inTransfer(284.98, '2026-12-12', 4)] }, accountId: 'tr', existing: [], categoryHistory: [], repositionRuns: [run()] });

  test('marks the incoming transfer from the account holder as an own transfer', () => {
    expect(p.counts).toMatchObject({ ready: 18, own_transfer: 1 });
  });

  test('keeps identical same-day rows importable (Review Focus 1)', () => {
    expect(buildStatementPreview({ statement: twin, accountId: 'tr', existing: [], categoryHistory: [] }).rows.map((r) => r.status)).toEqual(['ready', 'ready']);
  });

  test('matches a re-import on the stored fingerprint (Review Focus 2)', () => {
    expect(again.rows[0]).toMatchObject({ status: 'exact_duplicate', duplicateTransactionId: 't1' });
    expect(again.rows[0].matchedTransaction).toEqual({ id: 't1', title: 'Saveback cash reward', date: '2026-12-01', amount: 1.46, accountId: 'tr' });
  });

  test('flags an incoming transfer already recorded as a transfer leg, ignoring the title', () => {
    const incoming = s.rows.find((r) => r.title.startsWith('Incoming transfer'))!;
    const dup = buildStatementPreview({ statement: s, accountId: 'tr', existing: [{ id: 'leg', accountId: 'tr', title: 'Transfer from CGD', amount: 225.05, type: 'income', transactionDate: '2026-12-05', importFingerprint: null }], categoryHistory: [] });
    expect(dup.rows.find((r) => r.sourceRow === incoming.sourceRow)).toMatchObject({ status: 'probable_duplicate', duplicateTransactionId: 'leg' });
  });

  test('matches manual entries with other titles and expenses moved off the account by a replenishment', () => {
    expect(manual.rows.find((r) => r.sourceRow === cont.sourceRow)).toMatchObject({ status: 'probable_duplicate', duplicateTransactionId: 'm1' });
    expect(manual.rows.find((r) => r.candidate?.title.startsWith('zooplus'))).toMatchObject({ status: 'probable_duplicate', duplicateTransactionId: 'r1' });
    expect(manual.rows.find((r) => r.sourceRow === cont.sourceRow)!.matchedTransaction).toEqual({ id: 'm1', title: 'Supermercado', date: '2026-12-07', amount: 100, accountId: 'tr' });
  });

  test('matches each existing transaction at most once, deterministically', () => {
    const oneToOne = buildStatementPreview({ statement: twin, accountId: 'tr', categoryHistory: [], existing: [{ id: 'm2', accountId: 'tr', title: 'x', amount: twin.rows[0].amount, type: 'expense', transactionDate: twin.rows[0].date }] });
    expect(oneToOne.rows.map((r) => r.status)).toEqual(['probable_duplicate', 'ready']);
    const tie = buildStatementPreview({ statement: { ...s, rows: [s.rows[7]] }, accountId: 'tr', categoryHistory: [], existing: ['b', 'a'].map((id) => ({ id, accountId: 'tr', title: 'x', amount: s.rows[7].amount, type: 'expense' as const, transactionDate: s.rows[7].date })) });
    expect(tie.rows[0].duplicateTransactionId).toBe('a');
  });

  test('compares calendar dates by their YYYY-MM-DD prefix', () => {
    const at = (ts: string) => buildStatementPreview({ statement: { ...s, rows: [s.rows[7]] }, accountId: 'tr', categoryHistory: [], existing: [{ id: 'z', accountId: 'tr', title: 'x', amount: s.rows[7].amount, type: 'expense', transactionDate: ts }] }).rows[0].status;
    expect([at('2026-12-03T23:59:59+00:00'), at('2026-12-02T23:59:59+00:00'), at('2026-12-09T00:00:00Z'), at('2026-12-10T00:00:00Z')]).toEqual(['probable_duplicate', 'ready', 'probable_duplicate', 'ready']);
  });

  test('re-analysis after a successful import finds every imported row', () => {
    const imported = p.rows.filter((r) => r.status === 'ready').map((r, i) => ({ id: `i${i}`, accountId: 'tr', title: r.candidate!.title, amount: r.candidate!.amount, type: r.candidate!.type, transactionDate: `${r.candidate!.transactionDate}T00:00:00+00:00`, importFingerprint: r.candidate!.sourceFingerprint }));
    expect(buildStatementPreview({ statement: s, accountId: 'tr', existing: imported, categoryHistory: [] }).counts).toMatchObject({ exact_duplicate: 18, own_transfer: 1, ready: 0 });
  });

  test('keeps fingerprints stable across overlapping statements and whitespace', () => {
    const later = buildStatementPreview({ statement: { ...s, rows: s.rows.slice(5) }, accountId: 'tr', existing: [], categoryHistory: [] });
    expect(later.rows.map((r) => r.candidate!.sourceFingerprint)).toEqual(p.rows.slice(5).map((r) => r.candidate!.sourceFingerprint));
    const spaced = buildStatementPreview({ statement: { ...s, rows: [{ ...s.rows[0], title: 'Saveback  cash\nreward' }] }, accountId: 'tr', existing: [], categoryHistory: [] });
    expect(spaced.rows[0].candidate!.sourceFingerprint).toBe(p.rows[0].candidate!.sourceFingerprint);
  });

  test('computes expected reposition transfers from replenishment runs', () => {
    expect(expectedRepositionTransfers([run()], 'tr')).toEqual([{ runId: 'run1', runTitle: null, sourceAccountId: 'cgd', amount: 284.98, confirmedAt: '2026-12-10T10:00:00Z' }]);
    const mixed = run({ sources: [{ pot_id: null, resolved_account_id: 'cgd', amount: 200.8 }, { pot_id: 'p1', resolved_account_id: 'tr', amount: 84.18 }],
      transactions: five.map((amount, i) => ({ account_id: 'tr', amount, new_sources: [i < 4 ? { source_type: 'account', account_id: 'cgd', pot_id: null, amount } : { source_type: 'pot', account_id: null, pot_id: 'p1', amount }] })) });
    expect(expectedRepositionTransfers([mixed], 'tr').map((e) => e.amount)).toEqual([200.8]);
    const legacy = run({ transactions: five.map((amount) => ({ account_id: 'tr', amount, new_sources: null })) });
    expect(expectedRepositionTransfers([legacy], 'tr').map((e) => e.amount)).toEqual([284.98]);
    expect(expectedRepositionTransfers([{ ...legacy, sources: [...legacy.sources, { pot_id: null, resolved_account_id: 'bpi', amount: 1 }] }], 'tr')).toEqual([]);
  });

  test('recognises repositions by exact amount within 7 days, once each', () => {
    expect(rp.rows.map((r) => [r.status, r.matchedReposition?.runId ?? null])).toEqual([['reposition', 'run1'], ['own_transfer', null], ['own_transfer', null]]);
    expect(buildStatementPreview({ statement: { ...s, rows: [inTransfer(284.98, '2026-12-20', 2)] }, accountId: 'tr', existing: [], categoryHistory: [], repositionRuns: [run()] }).rows[0].status).toBe('own_transfer');
    const run2 = run({ runId: 'run2', confirmedAt: '2026-12-12T10:00:00Z' });
    const twoRuns = buildStatementPreview({ statement: { ...s, rows: [inTransfer(284.98, '2026-12-11', 2), inTransfer(284.98, '2026-12-13', 3), inTransfer(284.98, '2026-12-14', 4)] }, accountId: 'tr', existing: [], categoryHistory: [], repositionRuns: [run2, run()] });
    expect(twoRuns.rows.map((r) => [r.status, r.matchedReposition?.runId ?? null])).toEqual([['reposition', 'run1'], ['reposition', 'run2'], ['own_transfer', null]]);
  });

  test('prefers a reposition over an existing transfer leg with the same amount', () => {
    const withLeg = buildStatementPreview({ statement: { ...s, rows: [inTransfer(284.98, '2026-12-11', 2)] }, accountId: 'tr', categoryHistory: [], repositionRuns: [run()], existing: [{ id: 'leg2', accountId: 'tr', title: 'Transfer', amount: 284.98, type: 'income', transactionDate: '2026-12-11' }] });
    expect(withLeg.rows[0].status).toBe('reposition');
  });

  test('never treats an empty holder name as an own transfer', () => {
    for (const holder of ['', '  ', '—']) {
      expect(buildStatementPreview({ statement: { ...s, accountHolder: holder, rows: [inTransfer(10, '2026-12-01', 2)] }, accountId: 'tr', existing: [], categoryHistory: [] }).rows[0].status).toBe('ready');
    }
  });

  test('treats ETF rows as investments, never income, with no category', () => {
    expect(p.rows.filter((r) => r.candidate?.investment)).toHaveLength(2);
    const sale = { ...s.rows[3], sourceRow: 2, direction: 'in' as const, balanceAfter: 1 };
    const saleP = buildStatementPreview({ statement: { ...s, rows: [sale] }, accountId: 'tr', existing: [], categoryHistory: [] });
    expect(saleP.rows[0]).toMatchObject({ status: 'ready', candidate: { type: 'income', investment: true, categoryId: null } });
    expect(summarizeSelection(saleP.rows, new Set([2]))).toMatchObject({ incomeCents: 0, investmentCents: 146, netCents: 146 });
  });

  test('suggests a high-confidence category from history of the same type only', () => {
    const lidl = { title: 'LIDL AGRADECE', accountId: 'tr', categoryId: 'groceries', categoryName: 'Groceries', transactionDate: '2026-11-01', createdAt: '2026-11-01' };
    const withCategory = buildStatementPreview({ statement: s, accountId: 'tr', existing: [], categoryHistory: [{ ...lidl, transactionType: 'expense' }] });
    expect(withCategory.rows.filter((r) => r.candidate?.title === 'LIDL AGRADECE').map((r) => r.candidate!.categoryId)).toEqual(['groceries', 'groceries']);
    const wrongType = buildStatementPreview({ statement: s, accountId: 'tr', existing: [], categoryHistory: [{ ...lidl, transactionType: 'income' }] });
    expect(wrongType.rows.find((r) => r.candidate?.title === 'LIDL AGRADECE')!.candidate!.categoryId).toBeNull();
  });

  test('summarises the default selection', () => {
    const ready = new Set(p.rows.filter((r) => r.status === 'ready').map((r) => r.sourceRow));
    expect(summarizeSelection(p.rows, ready)).toEqual({ selected: 18, total: 19, incomeCents: 2583, expenseCents: 62522, investmentCents: -5146, transferCents: 0, netCents: -65085 });
  });

  test('validates the selection (Review Focus 4)', () => {
    const all = new Set(p.rows.map((r) => r.sourceRow));
    expect(validateImportSelection({ rows: p.rows, selectedRows: all, investmentAccountId: null, statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'investment_account_required' });
    expect(validateImportSelection({ rows: p.rows, selectedRows: all, investmentAccountId: 'tr', statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'investment_account_same_as_statement' });
    const noInv = new Set(p.rows.filter((r) => !r.candidate?.investment).map((r) => r.sourceRow));
    // A row with the holder's name is an own transfer: it needs the other account (or "not a transfer") first.
    expect(validateImportSelection({ rows: p.rows, selectedRows: noInv, investmentAccountId: null, statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'transfer_account_required' });
    const notTransfers = new Map(p.rows.filter((r) => r.status === 'own_transfer').map((r) => [r.sourceRow, { kind: 'none' as const }]));
    expect(validateImportSelection({ rows: p.rows, selectedRows: noInv, investmentAccountId: null, statementAccountId: 'tr', transferChoices: notTransfers })).toEqual({ ok: true });
    expect(validateImportSelection({ rows: p.rows, selectedRows: new Set(), investmentAccountId: null, statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'nothing_selected' });
    expect(validateImportSelection({ rows: rp.rows, selectedRows: new Set([2]), investmentAccountId: null, statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'locked_row_selected' });
    expect(validateImportSelection({ rows: again.rows, selectedRows: new Set([again.rows[0].sourceRow]), investmentAccountId: null, statementAccountId: 'tr' })).toEqual({ ok: false, reason: 'locked_row_selected' });
  });
});
