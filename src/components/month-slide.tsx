import { useLayoutEffect, useRef, type ReactNode } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { spacing } from '@/theme/spacing';
import { motion } from '@/theme/motion';

const TRAVEL = spacing(8);

/** Content of one "YYYY-MM" month: a later month comes in from the right, an earlier one from the left. */
export function MonthSlide({ month, children }: { month: string; children: ReactNode }) {
  const offset = useSharedValue(0);
  const shownMonth = useRef(month);

  useLayoutEffect(() => {
    if (shownMonth.current === month) return;
    offset.value = month > shownMonth.current ? 1 : -1;
    offset.value = withTiming(0, motion.move);
    shownMonth.current = month;
  }, [month, offset]);

  const style = useAnimatedStyle(() => ({
    opacity: 1 - Math.abs(offset.value),
    transform: [{ translateX: offset.value * TRAVEL }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}
