import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion } from '@/theme/motion';

type CollapseProps = {
  expanded: boolean;
  /** The parent's `gap`, so the space above the content closes along with it. */
  gap?: number;
  /** Style of the content (its own gap, padding...). */
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** Content that opens and closes by height, moving what is below it. Unmounted while closed. */
export function Collapse({ expanded, gap = 0, style, children }: CollapseProps) {
  const [mounted, setMounted] = useState(expanded);
  if (expanded && !mounted) setMounted(true);

  const progress = useSharedValue(expanded ? 1 : 0);
  const contentHeight = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(expanded ? 1 : 0, motion.move, (finished) => {
      if (finished && !expanded) scheduleOnRN(setMounted, false);
    });
  }, [expanded, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const open = progress.value;
    return {
      height: open === 1 ? ('auto' as const) : contentHeight.value * open,
      marginTop: gap * (open - 1),
      opacity: open,
      // Open content may overflow (menus, focus rings); only clip while it moves.
      overflow: open === 1 ? ('visible' as const) : ('hidden' as const),
    };
  });

  if (!mounted) return null;
  return (
    <Animated.View style={animatedStyle}>
      <View
        style={style}
        onLayout={({ nativeEvent }) => {
          contentHeight.value = nativeEvent.layout.height;
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}
