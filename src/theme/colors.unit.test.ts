import { darkColors, lightColors } from './colors';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

// The Home blocks use the dark palette in both themes, except Needs you.
describe('Home block colours', () => {
  it.each([
    ['ink on the block', darkColors.background, darkColors.financialNeutral],
    ['ink on attention', darkColors.background, darkColors.financialAttention],
    ['light text on ink', darkColors.foreground, darkColors.background],
    ['muted text on a block', darkColors.textSecondary, darkColors.surface],
    ['ink on a budget over its limit', darkColors.background, darkColors.financialNegative],
    ['muted text on Transfers', '#C6CBD4', '#1A2340'],
    ['muted text on a transfer', '#C6CBD4', '#26325A'],
    ['muted text on Needs you, dark', '#545964', darkColors.foreground],
    ['muted text on Needs you, light', '#545964', lightColors.surfaceSelected],
  ])('keeps %s readable', (_name, text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
