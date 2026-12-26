import { initialWindowMetrics, useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

/**
 * Safe-area insets for a Modal, which covers the whole window. In the demo the
 * screens have no bottom inset, because the demo bar sits below them.
 */
export function useModalInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  return { ...insets, bottom: Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0) };
}
