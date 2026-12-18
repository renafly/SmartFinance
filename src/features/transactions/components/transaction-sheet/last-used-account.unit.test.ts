import { getDefaultAccountId, rememberAccount } from './last-used-account';

const mockStore = new Map<string, string>();
let mockConsent = true;

jest.mock('@/shared/lib/persistent-storage', () => ({
  getPersistentString: (key: string) => mockStore.get(key) ?? null,
  setPersistentString: (key: string, value: string) => mockStore.set(key, value),
}));
jest.mock('@/features/cookie-consent/core/storage', () => ({
  isPreferenceStorageAllowed: () => mockConsent,
}));

describe('last-used account', () => {
  beforeEach(() => {
    mockStore.clear();
    mockConsent = true;
  });

  it('starts on the first account when nothing is remembered', () => {
    expect(getDefaultAccountId('u1', ['a', 'b'])).toBe('a');
    expect(getDefaultAccountId('u1', [])).toBe('');
  });

  it('starts on the remembered account, per user', () => {
    rememberAccount('u1', 'b');
    expect(getDefaultAccountId('u1', ['a', 'b'])).toBe('b');
    expect(getDefaultAccountId('u2', ['a', 'b'])).toBe('a');
  });

  it('ignores a remembered account that no longer exists', () => {
    rememberAccount('u1', 'gone');
    expect(getDefaultAccountId('u1', ['a', 'b'])).toBe('a');
  });

  it('remembers nothing without a user or an account', () => {
    rememberAccount('', 'b');
    rememberAccount('u1', '');
    expect(mockStore.size).toBe(0);
  });
});
