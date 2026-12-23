import type { CapturedNotification } from './types';
import { fromCandidateRow, syncCaptures, type CandidateRow } from './sync';
import type { NotificationParser } from './types';

const parser: NotificationParser = {
  id: 'fake', version: 3, label: 'Fake', packages: ['pt.bank'],
  parse: (n) => {
    if (n.text.startsWith('promo')) return 'ignore';
    const m = /^(in|out) ([\d.]+) (\w+) (.+?)( #(\d{4}))?$/.exec(n.text);
    return m ? { direction: m[1] as 'in' | 'out', amount: Number(m[2]), currency: m[3], title: m[4], ...(m[6] ? { accountRef: m[6] } : {}) } : null;
  },
};
const POSTED = Date.UTC(2026, 11, 16, 9, 30);
const entry = (text: string, key = text): CapturedNotification => ({ packageName: 'pt.bank', title: 'Bank', text, postedAt: POSTED, key });

function fakeCapture(entries: CapturedNotification[]) {
  return { readCaptured: jest.fn(() => entries), removeCaptured: jest.fn() };
}

describe('syncCaptures', () => {
  it('uploads parsed movements with the mapped account, then removes handled entries from the log', async () => {
    const capture = fakeCapture([entry('out 16.80 EUR CANTINHO #9161'), entry('promo'), entry('statement ready')]);
    const upload = jest.fn(async () => ({ data: null, error: null }));
    const result = await syncCaptures({
      householdId: 'h1', capture, parsers: [parser], upload,
      accountByKey: { 'pt.bank#9161': 'acc' }, usableAccountIds: new Set(['acc']),
    });
    expect(upload).toHaveBeenCalledWith([expect.objectContaining({
      household_id: 'h1', capture_id: `out 16.80 EUR CANTINHO #9161|${POSTED}`, parser_id: 'fake', parser_version: 3,
      package_name: 'pt.bank', account_ref: '9161', account_id: 'acc', type: 'expense', amount: 16.8, currency: 'EUR',
      title: 'CANTINHO', occurred_on: '2026-12-16', posted_at: new Date(POSTED).toISOString(), generic_title: false, kind: null,
    })]);
    // The unrecognised one stays for the Diagnostics sampler.
    expect(capture.removeCaptured).toHaveBeenCalledWith([`out 16.80 EUR CANTINHO #9161|${POSTED}`, `promo|${POSTED}`]);
    expect(result).toEqual({ uploaded: 1 });
  });

  it('keeps everything in the log when the upload fails (offline, no session)', async () => {
    const capture = fakeCapture([entry('out 1 EUR X')]);
    const upload = jest.fn(async () => ({ data: null, error: new Error('offline') }));
    const result = await syncCaptures({ householdId: 'h1', capture, parsers: [parser], upload, accountByKey: {}, usableAccountIds: new Set() });
    expect(capture.removeCaptured).not.toHaveBeenCalled();
    expect(result).toEqual({ uploaded: 0, error: expect.any(Error) });
  });

  it('never uploads an account the user can no longer use (archived or not theirs)', async () => {
    const capture = fakeCapture([entry('out 1 EUR X')]);
    const upload = jest.fn(async () => ({ data: null, error: null }));
    await syncCaptures({ householdId: 'h1', capture, parsers: [parser], upload, accountByKey: { 'pt.bank': 'gone' }, usableAccountIds: new Set() });
    expect(upload).toHaveBeenCalledWith([expect.objectContaining({ account_id: null })]);
  });

  it('does nothing without the native module or a household', async () => {
    const upload = jest.fn();
    expect(await syncCaptures({ householdId: 'h1', capture: null, parsers: [parser], upload, accountByKey: {}, usableAccountIds: new Set() })).toEqual({ uploaded: 0 });
    const capture = fakeCapture([entry('out 1 EUR X')]);
    expect(await syncCaptures({ householdId: '', capture, parsers: [parser], upload, accountByKey: {}, usableAccountIds: new Set() })).toEqual({ uploaded: 0 });
    expect(upload).not.toHaveBeenCalled();
    expect(capture.removeCaptured).not.toHaveBeenCalled();
  });
});

describe('fromCandidateRow', () => {
  it('rebuilds the pending item with the same fingerprint inputs', () => {
    const row: CandidateRow = {
      id: 'row-1', household_id: 'h1', created_by: 'u1', capture_id: 'k|1', parser_id: 'activobank', parser_version: 1, package_name: 'pt.bank',
      account_ref: '9161', account_id: 'acc', kind: 'withdrawal', generic_title: true, type: 'expense', amount: '20.00', currency: 'EUR',
      title: 'Levantamento', occurred_on: '2026-12-16', posted_at: '2026-12-16T09:30:00.123+00:00', category_id: null, category_cleared: false,
      tag_ids: [], status: 'pending', import_batch_id: null,
    };
    expect(fromCandidateRow(row)).toEqual({
      id: 'row-1', packageName: 'pt.bank', parserId: 'activobank', date: '2026-12-16', postedAt: Date.UTC(2026, 11, 16, 9, 30, 0, 123),
      direction: 'out', amount: 20, currency: 'EUR', title: 'Levantamento', genericTitle: true, kind: 'withdrawal', accountRef: '9161', accountId: 'acc',
      createdBy: 'u1',
    });
  });

  it('carries the reviewer\'s category and tags; "no category" is null, no choice is absent', () => {
    const row = { category_id: null, category_cleared: false, tag_ids: [] } as unknown as CandidateRow;
    const base = { id: 'r', package_name: 'p', parser_id: 'x', occurred_on: '2026-12-16', posted_at: '2026-12-16T00:00:00Z', type: 'expense', amount: 1, currency: 'EUR', title: 'T', generic_title: false, kind: null, account_ref: '', account_id: null };
    expect(fromCandidateRow({ ...row, ...base } as CandidateRow)).not.toHaveProperty('categoryOverride');
    expect(fromCandidateRow({ ...row, ...base, category_cleared: true } as CandidateRow).categoryOverride).toBeNull();
    expect(fromCandidateRow({ ...row, ...base, category_id: 'home', tag_ids: ['t1'] } as CandidateRow)).toMatchObject({ categoryOverride: 'home', tagIds: ['t1'] });
  });
});
