import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/config/i18n';
import i18n from '@/config/i18n';
import { lightColors } from '@/theme/colors';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { ImportPreviewRow } from '../types';
import { ImportPreviewRowItem } from './ImportPreviewRowItem';

jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.setTimeout(60000);

function row(over: Omit<Partial<ImportPreviewRow>, 'candidate'> & { candidate?: Partial<NonNullable<ImportPreviewRow['candidate']>> }): ImportPreviewRow {
  return {
    sourceRow: 2, status: 'ready', errors: [], duplicateTransactionId: null, duplicateSourceRow: null, matchedTransaction: null, matchedReposition: null,
    ...over,
    candidate: {
      sourceRow: 2, title: 'Savings plan execution', amount: 50, type: 'expense', transactionDate: '2026-12-02', notes: null,
      categoryName: null, categoryId: null, investment: false, sourceFingerprint: 'fp', ...over.candidate,
    },
  };
}

async function renderRow(value: ImportPreviewRow, onToggle = jest.fn()) {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <ImportPreviewRowItem row={value} selected={value.status === 'ready'} onToggle={onToggle} investmentAccountName="ETFs" />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return { view, onToggle };
}

describe('ImportPreviewRowItem', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('shows an ETF sale as a transfer from the investment account, never as income', async () => {
    const { view } = await renderRow(row({ candidate: { investment: true, type: 'income' } }));
    expect(view.getByText('Transfer from ETFs')).toBeTruthy();
    expect(view.queryByText('Income')).toBeNull();
    const amount = view.getByTestId('import-row-amount');
    expect(String(amount.props.children)).not.toMatch(/^\+/);
    expect(StyleSheet.flatten(amount.props.style).color).not.toBe(lightColors.financialPositive);
  });

  it('shows an ETF buy as a transfer to the investment account', async () => {
    const { view } = await renderRow(row({ candidate: { investment: true, type: 'expense' } }));
    expect(view.getByText('Transfer to ETFs')).toBeTruthy();
    expect(view.queryByText('Expense')).toBeNull();
  });

  it('disables the checkbox of an exact duplicate', async () => {
    const { view, onToggle } = await renderRow(row({ status: 'exact_duplicate' }));
    const checkbox = view.getByRole('checkbox');
    expect(checkbox.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
    await fireEvent.press(checkbox);
    expect(onToggle).not.toHaveBeenCalled();
    expect(view.getByText('Already imported')).toBeTruthy();
  });

  it('explains a reposition', async () => {
    const { view } = await renderRow(row({ status: 'reposition', candidate: { type: 'income' }, matchedReposition: { runId: 'r', runTitle: null, sourceAccountId: 'cgd', amount: 50, confirmedAt: '2026-12-10T10:00:00Z' } }));
    expect(view.getAllByText(/Covered by replenishment/).length).toBeGreaterThan(0);
    expect(view.getByRole('checkbox').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('lets a ready row be toggled', async () => {
    const { view, onToggle } = await renderRow(row({}));
    await fireEvent.press(view.getByRole('checkbox'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
