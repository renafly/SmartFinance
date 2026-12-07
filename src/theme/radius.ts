// Redesign 2026-08: tighter, flatter scale — controls converge around 10-12,
// cards around 12-14, pills stay fully round. Kept the same key set so
// existing usages don't need to change, just the values they resolve to.
export const radius = {
  none: 0,
  sm: 6,
  md: 10,
  base: 12,
  mdPlus: 12,
  lg: 14,
  // DS v2: cards, sheets and dialogs (the xl/xxl users) round to 16.
  xxl: 16,
  xl: 16,
  full: 9999,
};
