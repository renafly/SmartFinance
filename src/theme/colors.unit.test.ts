import { darkColors } from './colors';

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

// The spending card uses the dark palette in both themes.
describe('spending card colours', () => {
  it.each([
    ['ink on the block', darkColors.background, darkColors.financialNeutral],
    ['ink on attention', darkColors.background, darkColors.financialAttention],
    ['light text on ink', darkColors.foreground, darkColors.background],
  ])('keeps %s readable', (_name, text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
