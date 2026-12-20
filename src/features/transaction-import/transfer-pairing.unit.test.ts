import { buildInboxGroups } from '@/features/notification-capture/candidates';
import type { PendingCapture } from '@/features/notification-capture/types';

import { classifyImportCandidates, hasTransferHint } from './preview';
import { summarizeSelection, validateImportSelection } from './statements/preview';
import { defaultSelectedRows, defaultTransferChoice, rowsNeedingTransferDecision, withTransferChoice } from './transfer-choice';
import type { ExistingTransactionMatch, ImportTransactionCandidate } from './types';

const candidate = (over: Partial<ImportTransactionCandidate> = {}): ImportTransactionCandidate => ({
  sourceRow: 2, title: 'Transferencia para poupanca', amount: 100, type: 'expense', transactionDate: '2026-12-10',
  notes: null, categoryName: 'Groceries', categoryId: 'groceries', investment: false, sourceFingerprint: 'fp-2', ...over,
});

const onOther = (over: Partial<ExistingTransactionMatch> = {}): ExistingTransactionMatch => ({
  id: 'x1', accountId: 'savings', title: 'From bank', amount: 100, type: 'income', transactionDate: '2026-12-11', ...over,
});

describe('hasTransferHint', () => {
  it('recognises transfer wording without accents or case', () => {
    expect(hasTransferHint('Transferência enviada')).toBe(true);
    expect(hasTransferHint('TRF P/ Conta 123')).toBe(true);
    expect(hasTransferHint('LIDL AGRADECE')).toBe(false);
  });
});

describe('classifyImportCandidates: own transfers', () => {
  it('pairs one opposite row of the same amount on another account when the title says transfer (high)', () => {
    const [row] = classifyImportCandidates([candidate()], 'bank', [], { counterparts: [onOther()] });
    expect(row.status).toBe('own_transfer');
    expect(row.transferMatch).toMatchObject({ transactionId: 'x1', accountId: 'savings', confidence: 'high' });
  });

  it('only suggests (possible) without a transfer-like title, and stays ready', () => {
    const [row] = classifyImportCandidates([candidate({ title: 'Payment' })], 'bank', [], { counterparts: [onOther()] });
    expect(row.status).toBe('ready');
    expect(row.transferMatch?.confidence).toBe('possible');
  });

  it('is possible, not high, when two rows could be the other leg (similar amounts)', () => {
    const [row] = classifyImportCandidates([candidate()], 'bank', [], { counterparts: [onOther(), onOther({ id: 'x2', accountId: 'cash' })] });
    expect(row.transferMatch?.confidence).toBe('possible');
  });

  it('ignores same-direction rows, other amounts, the same account and rows more than 3 days away', () => {
    const counterparts = [
      onOther({ id: 'same-dir', type: 'expense' }),
      onOther({ id: 'amount', amount: 100.01 }),
      onOther({ id: 'own', accountId: 'bank' }),
      onOther({ id: 'late', transactionDate: '2026-12-14' }),
    ];
    const [row] = classifyImportCandidates([candidate()], 'bank', [], { counterparts });
    expect(row.status).toBe('ready');
    expect(row.transferMatch).toBeUndefined();
  });

  it('claims an existing row once: the second identical transfer is not paired with it too (duplicates)', () => {
    const rows = classifyImportCandidates([candidate(), candidate({ sourceRow: 3, sourceFingerprint: 'fp-3' })], 'bank', [], { counterparts: [onOther()] });
    expect(rows.map((r) => r.status)).toEqual(['own_transfer', 'ready']);
    expect(rows[1].transferMatch).toBeUndefined();
  });

  it('never pairs an investment row', () => {
    const [row] = classifyImportCandidates([candidate({ investment: true })], 'bank', [], { counterparts: [onOther()] });
    expect(row.transferMatch).toBeUndefined();
  });

  it('a duplicate on the same account still wins over a transfer match', () => {
    const existing = [{ id: 'dup', accountId: 'bank', title: 'Something', amount: 100, type: 'expense' as const, transactionDate: '2026-12-10' }];
    const [row] = classifyImportCandidates([candidate()], 'bank', existing, { counterparts: [onOther()] });
    expect(row.status).toBe('probable_duplicate');
  });
});

describe('transfer choices', () => {
  const [high] = classifyImportCandidates([candidate()], 'bank', [], { counterparts: [onOther()] });
  const [holder] = classifyImportCandidates([candidate({ title: 'RENATO PEREIRA', type: 'income' })], 'bank', [], { accountHolder: 'Renato Pereira' });

  it('defaults a high match to pairing, and leaves a holder-name row without a decision', () => {
    expect(defaultTransferChoice(high)).toEqual({ kind: 'pair', transactionId: 'x1', accountId: 'savings' });
    expect(defaultTransferChoice(holder)).toBeUndefined();
    expect(defaultSelectedRows([high, holder])).toEqual(new Set([2]));
  });

  it('sends the pairing to the import and drops the income/expense category', () => {
    expect(withTransferChoice(high.candidate!, defaultTransferChoice(high))).toMatchObject({
      pairTransactionId: 'x1', counterpartAccountId: 'savings', categoryId: null,
    });
    expect(withTransferChoice(high.candidate!, { kind: 'new', accountId: 'cash' })).toMatchObject({ pairTransactionId: null, counterpartAccountId: 'cash' });
    expect(withTransferChoice(high.candidate!, { kind: 'none' })).toMatchObject({ pairTransactionId: null, counterpartAccountId: null, categoryId: 'groceries' });
  });

  it('refuses to import a holder-name row until the other account (or "not a transfer") is chosen', () => {
    expect(rowsNeedingTransferDecision([holder], new Set([2]), new Map())).toEqual([holder]);
    expect(rowsNeedingTransferDecision([high], new Set([2]), new Map())).toEqual([]);
    expect(validateImportSelection({ rows: [holder], selectedRows: new Set([2]), investmentAccountId: null, statementAccountId: 'bank' }))
      .toEqual({ ok: false, reason: 'transfer_account_required' });
    expect(validateImportSelection({
      rows: [holder], selectedRows: new Set([2]), investmentAccountId: null, statementAccountId: 'bank',
      transferChoices: new Map([[2, { kind: 'new', accountId: 'savings' }]]),
    })).toEqual({ ok: true });
  });

  it('counts a transfer neither as income nor as spending', () => {
    expect(summarizeSelection([high], new Set([2]))).toMatchObject({ expenseCents: 0, incomeCents: 0, transferCents: -10000 });
    expect(summarizeSelection([high], new Set([2]), new Map([[2, { kind: 'none' }]]))).toMatchObject({ expenseCents: 10000, transferCents: 0 });
  });
});

describe('buildInboxGroups: two pending notifications of one transfer', () => {
  const pending = (over: Partial<PendingCapture>): PendingCapture => ({
    id: 'id', packageName: 'pt.bank', parserId: 'fake', date: '2026-12-14', postedAt: 1, direction: 'out', amount: 50,
    currency: 'EUR', title: 'Transferencia enviada', ...over,
  });
  const base = { currencyByAccount: { bank: 'EUR', savings: 'EUR' }, existingByAccount: {} };

  it('the expense side creates the other leg; the income side is marked as covered (out of order is fine)', () => {
    const { groups } = buildInboxGroups({
      ...base,
      accountByPackage: {},
      pending: [
        pending({ id: 'in', accountId: 'savings', direction: 'in', title: 'Transferencia recebida', postedAt: 1 }),
        pending({ id: 'out', accountId: 'bank', postedAt: 2, date: '2026-12-13' }),
      ],
    });
    const bank = groups.find((g) => g.accountId === 'bank')!.rows[0];
    const savings = groups.find((g) => g.accountId === 'savings')!.rows[0];
    expect(bank.status).toBe('own_transfer');
    expect(bank.transferMatch).toMatchObject({ accountId: 'savings', captureId: 'in', transactionId: null, confidence: 'high' });
    expect(defaultTransferChoice(bank)).toEqual({ kind: 'new', accountId: 'savings' });
    expect(savings.status).toBe('transfer_counterpart');
    expect(defaultSelectedRows([savings]).size).toBe(0);
  });

  it('only suggests when neither notification reads like a transfer', () => {
    const { groups } = buildInboxGroups({
      ...base,
      accountByPackage: {},
      pending: [
        pending({ id: 'in', accountId: 'savings', direction: 'in', title: 'Recebido' }),
        pending({ id: 'out', accountId: 'bank', title: 'Pagamento' }),
      ],
    });
    const bank = groups.find((g) => g.accountId === 'bank')!.rows[0];
    expect(bank.status).toBe('ready');
    expect(bank.transferMatch?.confidence).toBe('possible');
    expect(groups.find((g) => g.accountId === 'savings')!.rows[0].status).toBe('ready');
  });
});
