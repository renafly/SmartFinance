import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { motion } from '@/theme/motion';

type ChevronProps = {
  expanded: boolean;
  size: number;
  color: string;
  /** Where it points while collapsed. Expanded, "down" turns to up and "forward" turns to down. */
  collapsed?: 'down' | 'forward';
};

/** The arrow of an expandable header; it turns instead of swapping icons. */
export function Chevron({ expanded, size, color, collapsed = 'down' }: ChevronProps) {
  const turn = collapsed === 'down' ? 180 : 90;
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(`${expanded ? turn : 0}deg`, motion.state) }],
  }));

  return (
    <Animated.View style={style}>
      <Ionicons name={collapsed === 'down' ? 'chevron-down' : 'chevron-forward'} size={size} color={color} />
    </Animated.View>
  );
}
