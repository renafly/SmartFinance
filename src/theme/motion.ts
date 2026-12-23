/** Animation timings (withTiming configs). Reanimated skips the movement when the system asks for reduced motion. */
export const motion = {
  /** A control answering a press. */
  press: { duration: 120 },
  /** A control changing state: selected, shown, hidden. */
  state: { duration: 200 },
} as const;
