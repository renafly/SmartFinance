/** Animation timings (withTiming configs). Reanimated skips the movement when the system asks for reduced motion. */
export const motion = {
  /** A control answering a press. */
  press: { duration: 120 },
  /** A control changing state: selected, shown, hidden. */
  state: { duration: 200 },
  /** Something moving to another place, or opening. */
  move: { duration: 280 },
  /** A total counting to its new value. */
  count: { duration: 600 },
} as const;
