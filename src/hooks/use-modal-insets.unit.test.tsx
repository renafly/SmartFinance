import { renderHook } from '@testing-library/react-native';

import { useModalInsets } from './use-modal-insets';

const mockInsets = { top: 24, right: 0, bottom: 0, left: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
  initialWindowMetrics: { insets: { top: 24, right: 0, bottom: 48, left: 0 } },
}));

test('a dialog opened above the demo bar still clears the system bar', async () => {
  mockInsets.bottom = 0; // what the demo tells the screens above its bar
  expect((await renderHook(() => useModalInsets())).result.current).toEqual({ top: 24, right: 0, bottom: 48, left: 0 });
});
