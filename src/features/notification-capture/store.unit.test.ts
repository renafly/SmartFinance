import { loadCaptureState, mergePending, removePending, saveCaptureState } from './store';
import type { PendingCapture } from './types';

const mockMemory = new Map<string, string>();
jest.mock('@/shared/lib/persistent-storage', () => ({
  getPersistentString: (key: string) => mockMemory.get(key) ?? null,
  setPersistentString: (key: string, value: string) => mockMemory.set(key, value),
}));

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 14, 12);
const item = (id: string, postedAt = NOW): PendingCapture => ({
  id, packageName: 'pt.bank', parserId: 'fake', date: '2026-12-14', postedAt, direction: 'out', amount: 1, currency: 'EUR', title: 'X',
});

beforeEach(() => mockMemory.clear());

describe('capture store', () => {
  it('starts empty and round-trips per profile and household', () => {
    expect(loadCaptureState('p1:h1', NOW)).toEqual({ consentAt: null, accounts: {}, pending: [] });
    saveCaptureState('p1:h1', { consentAt: 1, accounts: { 'pt.bank': 'acc' }, pending: [item('a')] });
    expect(loadCaptureState('p1:h1', NOW).accounts).toEqual({ 'pt.bank': 'acc' });
    expect(loadCaptureState('p1:h2', NOW).pending).toEqual([]);
  });

  it('drops pending items older than 30 days', () => {
    saveCaptureState('s', { consentAt: null, accounts: {}, pending: [item('old', NOW - 31 * DAY), item('new', NOW - 29 * DAY)] });
    expect(loadCaptureState('s', NOW).pending.map((p) => p.id)).toEqual(['new']);
  });

  it('survives corrupt storage', () => {
    mockMemory.set('kintally.notificationCapture.s', '{nope');
    expect(loadCaptureState('s', NOW).pending).toEqual([]);
  });

  it('merges a synced item only once and removes by id', () => {
    const state = mergePending(mergePending(loadCaptureState('s', NOW), [item('a')]), [item('a'), item('b')]);
    expect(state.pending.map((p) => p.id)).toEqual(['a', 'b']);
    expect(removePending(state, ['a']).pending.map((p) => p.id)).toEqual(['b']);
  });
});
