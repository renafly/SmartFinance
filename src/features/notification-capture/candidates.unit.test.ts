import type { CapturedNotification } from '../../../modules/kintally-notification-capture/src';
import { buildInboxGroups, localDate, notificationFingerprint, pendingFromCaptured } from './candidates';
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
