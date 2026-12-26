import { AUTH_ACCESS_ALLOWLIST, isAuthEmailAllowed, isDemoEmail } from './access';

test('recognises the demo address whatever its case or spacing', () => {
  expect(isDemoEmail(' Demo@Kintally.invalid ')).toBe(true);
});

test('does not take a missing or real address for the demo', () => {
  expect(isDemoEmail(null)).toBe(false);
  expect(isDemoEmail(undefined)).toBe(false);
  expect(isDemoEmail(AUTH_ACCESS_ALLOWLIST[1])).toBe(false);
});

test('lets the demo address in', () => {
  expect(isAuthEmailAllowed('demo@kintally.invalid')).toBe(true);
  expect(isAuthEmailAllowed('someone@example.com')).toBe(false);
});
