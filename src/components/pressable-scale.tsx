import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { motion } from '@/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = Omit<PressableProps, 'style' | 'onPressIn' | 'onPressOut'> & {
  style?: StyleProp<ViewStyle>;
};

/** Pressable that shrinks and fades slightly while held, and dims while disabled. */
export function PressableScale({ style, disabled, ...props }: PressableScaleProps) {
  const [held, setHeld] = useState(false);
  const pressed = held && !disabled;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(disabled ? 0.5 : pressed ? 0.85 : 1, motion.press),
    transform: [{ scale: withTiming(pressed ? 0.97 : 1, motion.press) }],
  }));

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={() => setHeld(true)}
      onPressOut={() => setHeld(false)}
      style={[style, animatedStyle]}
    />
  );
}
