import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { motion } from '@/theme/motion';

type CountUpProps = {
  /** null while still loading: the first real value then shows at once instead of counting up from zero. */
  value: number | null;
  format: (value: number) => string;
};

/** Text that counts from the previous value to the new one. Render it inside a `<Text>`. */
export function CountUp({ value, format }: CountUpProps) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const show = (next: number | null) => {
      shownRef.current = next;
      setShown(next);
    };
    const from = shownRef.current;
    if (from === null || value === null || reduceMotion) {
      show(value);
      return;
    }
    if (from === value) return;

    const start = Date.now();
    let frame = requestAnimationFrame(function step() {
      const progress = Math.min(1, (Date.now() - start) / motion.count.duration);
      if (progress === 1) {
        show(value);
        return;
      }
      show(from + (value - from) * (1 - (1 - progress) ** 3));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduceMotion]);

  return <>{format((shown === null || value === null || reduceMotion ? value : shown) ?? 0)}</>;
}
