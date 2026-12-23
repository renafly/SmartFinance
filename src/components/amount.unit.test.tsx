import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useThemeStore } from '@/stores/themeStore';
import { darkColors } from '@/theme/colors';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { Amount, type AmountTone } from './amount';

jest.setTimeout(60000);

async function renderAmount(props: { value: number; tone?: AmountTone }) {
  await render(
    <ThemeProvider>
      <Amount {...props} />
    </ThemeProvider>,
  );
  const node = screen.getByText(/€/);
  return { text: node.props.children.join(''), style: StyleSheet.flatten(node.props.style) };
}

describe('Amount', () => {
  beforeEach(() => {
    useThemeStore.setState({ mode: 'dark' });
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('signs and colours income and expense from the absolute value', async () => {
    const income = await renderAmount({ value: 2350, tone: 'income' });
    expect(income.text).toBe('+€2,350.00');
    expect(income.style.color).toBe(darkColors.financialPositive);
  });

  it('shows an expense with a minus even when the stored amount is positive', async () => {
    const expense = await renderAmount({ value: 42.9, tone: 'expense' });
    expect(expense.text).toBe('−€42.90');
    expect(expense.style.color).toBe(darkColors.financialNegative);
  });

  it('leaves neutral balances unsigned, keeping a real negative', async () => {
    const balance = await renderAmount({ value: -12.5 });
    expect(balance.text).toBe('-€12.50');
    expect(balance.style.color).toBe(darkColors.text);
  });

  it('uses tabular monospaced digits', async () => {
    const { style } = await renderAmount({ value: 1 });
    expect(style.fontVariant).toEqual(['tabular-nums']);
    expect(style.fontFamily).toBe('GeistMono_500Medium');
  });

  it('masks digits when values are hidden, keeping the sign', async () => {
    usePrivacyStore.setState({ hideValues: true });
    const hidden = await renderAmount({ value: 42.9, tone: 'expense' });
    expect(hidden.text).toBe('−€••.••');
  });

  it('does not count a big total to its new value while hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    const total = (value: number) => (
      <ThemeProvider>
        <Amount value={value} size="hero" />
      </ThemeProvider>
    );
    await render(total(1));
    await screen.rerender(total(1000));
    expect(screen.getByText('€•,•••.••')).toBeTruthy();
  });
});
