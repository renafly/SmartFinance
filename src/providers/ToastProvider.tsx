import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/motion';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

/** How long a toast with an action stays: an action needs time to be reached. */
export const TOAST_ACTION_MS = 5000;

export type ToastAction = { label: string; onPress: () => void };

type Toast = { id: number; message: string; action?: ToastAction };

type ToastContextValue = {
  show: (message: string, action?: ToastAction) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

// Simple auto-dismissing toast, one at a time. See UX extras (item 37)
// for where a design system might replace this with a nicer animated
// version - this establishes the hook API (useToast().show(...)) that
// the rest of the app should keep using either way.
export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  // Toasts render above everything (including whatever screen/Modal is on
  // top), so a fixed bottom offset has to account for the iOS home
  // indicator and the Android system nav bar itself - a flat `bottom: 48`
  // put the toast under gesture-nav pills on some Android devices and
  // right on top of the home indicator on others.
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const show = useCallback((message: string, action?: ToastAction) => {
    const id = Date.now();
    setToast({ id, message, action });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, action ? TOAST_ACTION_MS : 2500);
  }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast && (
        <Animated.View
          key={toast.id}
          entering={FadeInDown.duration(motion.move.duration)}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            bottom: spacing(6) + insets.bottom,
            left: spacing(6),
            right: spacing(6),
            alignSelf: 'center',
            maxWidth: 480,
            marginHorizontal: 'auto',
            // Inverted surface so the toast stands out in light and dark mode
            // (a fixed #111 vanished against the dark theme's background).
            backgroundColor: colors.text,
            borderRadius: radius.md,
            paddingVertical: spacing(3),
            paddingHorizontal: spacing(4),
            overflow: 'hidden',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(3) }}>
            <Text style={{ flex: 1, color: colors.background, textAlign: toast.action ? 'left' : 'center', fontSize: typography.fontSize[14] }}>
              {toast.message}
            </Text>
            {toast.action ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const action = toast.action;
                  setToast(null);
                  action?.onPress();
                }}
                hitSlop={8}
                style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing(2) }}
              >
                <Text style={{ color: colors.background, fontWeight: '700', fontSize: typography.fontSize[14] }}>
                  {toast.action.label}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {toast.action ? <TimeLeft color={colors.background} /> : null}
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

/** The line along the toast's edge that runs out as its action does. */
function TimeLeft({ color }: { color: string }) {
  const left = useSharedValue(100);
  useEffect(() => {
    left.value = withTiming(0, { duration: TOAST_ACTION_MS, easing: Easing.linear });
  }, [left]);
  const style = useAnimatedStyle(() => ({ width: `${left.value}%` }));

  return <Animated.View style={[{ position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: color, opacity: 0.6 }, style]} />;
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider.');
  return ctx;
}
