import type { CapturedNotification } from '../../../modules/kintally-notification-capture/src';
import { accountKey, buildInboxGroups, localDate, notificationFingerprint, pendingFromCaptured } from './candidates';
import type { TransactionRule } from '@/features/transactions/automation/types';

import type { NotificationParser, PendingCapture } from './types';

const NOON_14_DEC = Date.UTC(2026, 11, 14, 12, 0, 0);

const captured = (text: string, over: Partial<CapturedNotification> = {}): CapturedNotification => ({
  packageName: 'pt.bank', title: 'Bank', text, postedAt: NOON_14_DEC, key: `k-${text}`, ...over,
});

// Test-only parser: real bank parsers are built from captured samples, never invented.
const fakeParser: NotificationParser = {
  id: 'fake', version: 1, label: 'Fake bank', packages: ['pt.bank'],
  parse: (n) => {
    if (n.text.startsWith('OTP')) return 'ignore';
    const m = /^(in|out) ([\d.]+) (\w+) (.+)$/.exec(n.text);
    return m ? { direction: m[1] as 'in' | 'out', amount: Number(m[2]), currency: m[3], title: m[4] } : null;
  },
};

const pending = (over: Partial<PendingCapture> = {}): PendingCapture => ({
  id: 'k|1', packageName: 'pt.bank', parserId: 'fake', date: '2026-12-14', postedAt: NOON_14_DEC,
  direction: 'out', amount: 5.07, currency: 'EUR', title: 'LIDL', ...over,
});

describe('localDate', () => {
  it('uses the calendar date of the device', () => {
    expect(localDate(NOON_14_DEC)).toBe('2026-12-14');
  });
});

describe('pendingFromCaptured', () => {
  it('keeps movements, drops ignored ones from the log, and leaves unrecognised ones for sampling', () => {
    const buy = captured('out 5.07 EUR LIDL');
    const otp = captured('OTP 123456');
    const unknown = captured('Your statement is ready');
    const other = captured('out 1 EUR X', { packageName: 'com.other' });
    const result = pendingFromCaptured([buy, otp, unknown, other], [fakeParser]);
    expect(result.pending).toEqual([pending({ id: `${buy.key}|${NOON_14_DEC}` })]);
    expect(result.handled).toEqual([buy, otp]);
  });
});

describe('notificationFingerprint', () => {
  it('is frozen as v1', () => {
    expect(notificationFingerprint('acc', pending())).toBe(`notif-v1|acc|2026-12-14|5.07|expense|lidl|${NOON_14_DEC}`);
  });

  it('keeps two identical same-day purchases apart', () => {
    expect(notificationFingerprint('acc', pending())).not.toBe(notificationFingerprint('acc', pending({ postedAt: NOON_14_DEC + 60_000 })));
  });
});

describe('buildInboxGroups', () => {
  it('groups by mapped account, flags unmapped packages and already imported items', () => {
    const first = pending();
    const second = pending({ id: 'k2|2', postedAt: NOON_14_DEC + 1, title: 'CONTINENTE', amount: 20 });
    const orphan = pending({ id: 'k3|3', packageName: 'pt.unmapped' });
    const result = buildInboxGroups({
      pending: [second, first, orphan],
      accountByPackage: { 'pt.bank': 'acc' },
      currencyByAccount: { acc: 'EUR' },
      existingByAccount: {
        acc: [{ id: 't1', accountId: 'acc', title: 'LIDL', amount: 5.07, type: 'expense', transactionDate: '2026-12-14T00:00:00Z', importFingerprint: notificationFingerprint('acc', first) }],
      },
    });
    expect(result.unmapped).toEqual([orphan]);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].items).toEqual([first, second]);
    expect(result.groups[0].rows.map((row) => [row.sourceRow, row.status])).toEqual([[2, 'exact_duplicate'], [3, 'ready']]);
    expect(result.groups[0].rows[1].candidate).toMatchObject({ title: 'CONTINENTE', amount: 20, type: 'expense', transactionDate: '2026-12-14', investment: false });
  });

  it('never imports an amount in another currency than the account', () => {
    const result = buildInboxGroups({
      pending: [pending({ currency: 'USD' })],
      accountByPackage: { 'pt.bank': 'acc' },
      currencyByAccount: { acc: 'EUR' },
      existingByAccount: {},
    });
    expect(result.groups[0].rows[0]).toMatchObject({ status: 'invalid', errors: ['currency_mismatch'] });
  });
});

describe('buildInboxGroups suggestions', () => {
  const history = (title: string, categoryId: string, categoryName: string, transactionType: 'income' | 'expense' = 'expense') => ({
    title, accountId: 'acc', categoryId, categoryName, transactionDate: '2026-12-01', createdAt: '2026-12-01', transactionType,
  });
  const base = {
    accountByPackage: { 'pt.bank': 'acc' },
    currencyByAccount: { acc: 'EUR' },
    existingByAccount: {},
    categoryNames: { groceries: 'Groceries', food: 'Food' },
  };

  it('fills the category of a previous matching transaction', () => {
    const result = buildInboxGroups({
      ...base,
      pending: [pending()],
      categoryHistory: [history('LIDL', 'groceries', 'Groceries'), history('LIDL', 'groceries', 'Groceries')],
    });
    expect(result.groups[0].rows[0].candidate).toMatchObject({ categoryId: 'groceries', categoryName: 'Groceries' });
  });

  it('lets a transaction rule win over history', () => {
    const rule = { id: 'r1', is_active: true, priority: 1, created_at: '2026-01-01', match_type: 'contains', normalized_pattern: 'lidl', account_id: null, transaction_type: null, category_id: 'food', merchant_name: null } as unknown as TransactionRule;
    const result = buildInboxGroups({
      ...base,
      pending: [pending()],
      categoryHistory: [history('LIDL', 'groceries', 'Groceries'), history('LIDL', 'groceries', 'Groceries')],
      rules: [rule],
    });
    expect(result.groups[0].rows[0].candidate).toMatchObject({ categoryId: 'food', categoryName: 'Food' });
  });

  it('ignores archived categories and history of the other direction', () => {
    const result = buildInboxGroups({
      ...base,
      pending: [pending()],
      categoryHistory: [history('LIDL', 'old', 'Old'), history('LIDL', 'old', 'Old'), history('LIDL', 'food', 'Food', 'income'), history('LIDL', 'food', 'Food', 'income')],
    });
    expect(result.groups[0].rows[0].candidate).toMatchObject({ categoryId: null, categoryName: null });
  });

});

describe('real samples (2026-12-16)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const samples = require('./parsers/__fixtures__/samples-2026-12-16.json') as CapturedNotification[];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { notificationParsers } = require('./registry') as typeof import('./registry');
  const LATER = Date.UTC(2026, 11, 31);

  it('turns 13 bank notifications into 10 pending movements, merging MB WAY into ActivoBank', () => {
    const { pending, handled } = pendingFromCaptured(samples, notificationParsers, LATER);
    expect(pending).toHaveLength(10);
    expect(handled).toHaveLength(13); // everything except the XTB alert (no parser)
    expect(pending.some((p) => p.packageName === 'pt.sibs.android.mbway')).toBe(false);
    expect(pending.find((p) => p.amount === 16.8)).toMatchObject({ packageName: 'wit.android.bcpBankingApp.activoBank', title: 'CANTINHO S JOSE', genericTitle: false });
    expect(pending.filter((p) => p.amount === 5 && p.direction === 'in')).toHaveLength(1);
  });

  it('keeps an MB WAY notification waiting for its bank partner, then imports it alone after 2 minutes', () => {
    const qr = samples.find((n) => n.text.includes('CANTINHO'))!;
    expect(pendingFromCaptured([qr], notificationParsers, qr.postedAt + 30_000)).toEqual({ pending: [], handled: [] });
    const later = pendingFromCaptured([qr], notificationParsers, qr.postedAt + 3 * 60_000);
    expect(later.handled).toEqual([qr]);
    expect(later.pending).toEqual([expect.objectContaining({ packageName: 'pt.sibs.android.mbway', title: 'CANTINHO S JOSE', amount: 16.8 })]);
  });
});

describe('category suggestions on generic titles and withdrawals', () => {
  const history = (title: string) => [1, 2].map((n) => ({
    title, accountId: 'acc', categoryId: 'food', categoryName: 'Food', transactionDate: `2026-12-0${n}`, createdAt: `2026-12-0${n}`, transactionType: 'expense' as const,
  }));
  const base = { accountByPackage: { 'pt.bank': 'acc' }, currencyByAccount: { acc: 'EUR' }, existingByAccount: {}, categoryNames: { food: 'Food' } };

  it('never suggests a category for a cash withdrawal, even with a matching rule and history', () => {
    const rule = { id: 'r', is_active: true, priority: 1, created_at: '2026-01-01', match_type: 'contains', normalized_pattern: 'levantamento', account_id: null, transaction_type: null, category_id: 'food', merchant_name: null } as unknown as TransactionRule;
    const withdrawal = pending({ title: 'Levantamento', kind: 'withdrawal', genericTitle: true });
    const result = buildInboxGroups({ ...base, pending: [withdrawal], categoryHistory: history('Levantamento'), rules: [rule] });
    expect(result.groups[0].rows[0].candidate).toMatchObject({ categoryId: null, categoryName: null });
  });

  it('does not suggest from a generic title, but does once MB WAY gave the merchant', () => {
    const generic = buildInboxGroups({ ...base, pending: [pending({ title: 'Pagamento', genericTitle: true })], categoryHistory: history('Pagamento') });
    expect(generic.groups[0].rows[0].candidate?.categoryId).toBeNull();
    const named = buildInboxGroups({ ...base, pending: [pending({ title: 'Pagamento' })], categoryHistory: history('Pagamento') });
    expect(named.groups[0].rows[0].candidate?.categoryId).toBe('food');
  });
});

describe('accounts by bank and last account digits', () => {
  const base = { currencyByAccount: { a1: 'EUR', a2: 'EUR', all: 'EUR' }, existingByAccount: {} };

  it('maps each set of digits to its own account and falls back to the bank-wide account', () => {
    const one = pending({ id: '1', accountRef: '1111' });
    const two = pending({ id: '2', accountRef: '2222', postedAt: NOON_14_DEC + 1 });
    const other = pending({ id: '3', accountRef: '3333', postedAt: NOON_14_DEC + 2 });
    const noRef = pending({ id: '4', postedAt: NOON_14_DEC + 3 });
    const result = buildInboxGroups({
      ...base,
      pending: [one, two, other, noRef],
      accountByPackage: { 'pt.bank#1111': 'a1', 'pt.bank#2222': 'a2', 'pt.bank': 'all' },
    });
    expect(Object.fromEntries(result.groups.map((g) => [g.accountId, g.items.map((i) => i.id)]))).toEqual({ a1: ['1'], a2: ['2'], all: ['3', '4'] });
    expect(result.unmapped).toEqual([]);
  });

  it('leaves items unmapped when neither the digits nor the bank have an account', () => {
    const result = buildInboxGroups({ ...base, pending: [pending({ accountRef: '1111' })], accountByPackage: {} });
    expect(result.unmapped).toHaveLength(1);
    expect(accountKey(result.unmapped[0])).toBe('pt.bank#1111');
  });

  it('drops anything but exactly 4 digits from a parser, so a full number can never be stored', () => {
    const leaky: NotificationParser = { ...fakeParser, parse: () => ({ direction: 'out', amount: 1, currency: 'EUR', title: 'X', accountRef: '12345678901' }) };
    const { pending: items } = pendingFromCaptured([captured('x')], [leaky]);
    expect(items[0].accountRef).toBeUndefined();
  });
});

describe('a direct debit announced ahead', () => {
  it('is dated on the day it will be charged', () => {
    const parser: NotificationParser = { ...fakeParser, parse: () => ({ direction: 'out', amount: 1, currency: 'EUR', title: 'Gym', date: '2026-12-20' }) };
    expect(pendingFromCaptured([captured('x')], [parser]).pending[0].date).toBe('2026-12-20');
  });
});

describe('a payment named by the reviewer', () => {
  it('shows the new name but keeps the fingerprint and transfer match of the captured title', () => {
    const sent = pending({ id: 'out', title: 'Transferência enviada', genericTitle: true, amount: 50 });
    const received = pending({ id: 'in', packageName: 'pt.other', direction: 'in', title: 'Transferência recebida', genericTitle: true, amount: 50 });
    const named = { ...sent, title: 'Rent', bankTitle: sent.title, genericTitle: false };
    const { groups } = buildInboxGroups({
      pending: [named, received],
      accountByPackage: { 'pt.bank': 'a', 'pt.other': 'b' }, currencyByAccount: { a: 'EUR', b: 'EUR' }, existingByAccount: {},
    });
    const row = groups.find((group) => group.accountId === 'a')!.rows[0];
    expect(row).toMatchObject({ status: 'own_transfer', candidate: { title: 'Rent', sourceFingerprint: notificationFingerprint('a', sent) } });
  });
});

describe('category chosen on the row', () => {
  const history = (title: string) => [1, 2].map((n) => ({
    title, accountId: 'acc', categoryId: 'food', categoryName: 'Food', transactionDate: `2026-12-0${n}`, createdAt: `2026-12-0${n}`, transactionType: 'expense' as const,
  }));
  const rule = { id: 'r', is_active: true, priority: 1, created_at: '2026-01-01', match_type: 'contains', normalized_pattern: 'lidl', account_id: null, transaction_type: null, category_id: 'food', merchant_name: null } as unknown as TransactionRule;
  const base = { accountByPackage: { 'pt.bank': 'acc' }, currencyByAccount: { acc: 'EUR' }, existingByAccount: {}, categoryNames: { food: 'Food', home: 'Home' } };
  const categoryOf = (item: PendingCapture) => buildInboxGroups({ ...base, pending: [item], categoryHistory: history(item.title), rules: [rule] }).groups[0].rows[0].candidate;

  it('beats both a matching rule and history', () => {
    expect(categoryOf(pending({ title: 'LIDL', categoryOverride: 'home' }))).toMatchObject({ categoryId: 'home', categoryName: 'Home' });
  });

  it('sets a category on a withdrawal', () => {
    expect(categoryOf(pending({ title: 'Levantamento', kind: 'withdrawal', genericTitle: true, categoryOverride: 'home' }))?.categoryId).toBe('home');
  });

  it('"no category" wins over a history match', () => {
    expect(categoryOf(pending({ title: 'LIDL', categoryOverride: null }))?.categoryId).toBeNull();
  });

  it('falls back to the suggestion when the chosen category is gone', () => {
    expect(categoryOf(pending({ title: 'LIDL', categoryOverride: 'archived' }))?.categoryId).toBe('food');
  });
});
