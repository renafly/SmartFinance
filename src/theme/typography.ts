import type { TextStyle } from 'react-native';

// Redesign 2026-08: consolidated on the numeric scale — the old semantic
// aliases (xs/sm/md/lg/base/xl/2xl/3xl/4xl/5xl, tight/normal/relaxed) were
// unused everywhere except one call site (now migrated) and duplicated the
// numeric keys 1:1, so they've been dropped rather than kept in sync.
export const typography = {
  // Family names are the keys loaded by useFonts in src/app/_layout.tsx.
  fontFamily: {
    regular: 'Geist_400Regular',
    medium: 'Geist_500Medium',
    semibold: 'Geist_600SemiBold',
    mono: 'GeistMono_400Regular',
    monoMedium: 'GeistMono_500Medium',
  },
  fontWeight: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    extraBold: 800,
    black: 900,
  },
  fontSize: {
    12: 12,
    13: 13,
    14: 14,
    15: 15,
    16: 16,
    18: 18,
    20: 20,
    22: 22,
    24: 24,
    28: 28,
    30: 30,
    32: 32,
    34: 34,
    40: 40,
    48: 48,
    56: 56,
  },
  lineHeight: {
    16: 16,
    17: 17,
    18: 18,
    20: 20,
    22: 22,
    24: 24,
    28: 28,
    30: 30,
    32: 32,
    36: 36,
    38: 38,
    40: 40,
    44: 44,
    48: 48,
    52: 52,
    60: 60,
  },
  letterSpacing: {
    0: 0,
    10: 1,
    11: 1.1,
    16: 1.6,
  },
} as const;

// Design system v2 (2026-12): named text roles so screens stop picking
// size/weight pairs ad hoc. Sentence case everywhere; `overline` is the only
// uppercase role. `tabular` keeps columns of amounts aligned.
export const textStyles: Record<
  | 'display' | 'displayCompact' | 'title' | 'titleCompact' | 'heading' | 'subheading'
  | 'body' | 'label' | 'caption' | 'overline' | 'tabular',
  TextStyle
> = {
  display: { fontSize: 40, lineHeight: 48, fontWeight: 700 },
  displayCompact: { fontSize: 32, lineHeight: 38, fontWeight: 700 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
  titleCompact: { fontSize: 24, lineHeight: 30, fontWeight: 700 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: 600 },
  subheading: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
  overline: { fontSize: 11, lineHeight: 16, fontWeight: 600, letterSpacing: 0.6, textTransform: 'uppercase' },
  tabular: { fontVariant: ['tabular-nums'] },
};
