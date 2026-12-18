import { useState, useEffect } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { usePrivacyStore } from '@/stores/privacyStore';

import type { ManualRow } from '../../algorithm/manual-allocation';
import { UnitSplitEditor } from './UnitSplitEditor';

jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.setTimeout(60000);

const ACCOUNTS = [
  { id: 'activo', name: 'Activo Bank', type: 'bank', owner_profile_id: null },
  { id: 'bebe', name: 'Bebe', type: 'savings', owner_profile_id: null },
  { id: 'saude', name: 'Saude', type: 'savings', owner_profile_id: null },
];
const UNIT = { unitKey: 't1', title: 'Prenda do Pai', accountId: 'saude', accountName: 'Saude', amount: 64.15 };

let latest: ManualRow[] = [];
let seq = 0;

function Harness({ initial }: { initial: ManualRow[] }) {
  const [rows, setRows] = useState(initial);
  useEffect(() => {
    latest = rows;
  });
  return (
    <UnitSplitEditor
      unit={UNIT}
      rows={rows}
      onChangeRows={setRows}
      newKey={() => `new-${++seq}`}
      accounts={ACCOUNTS}
      members={[]}
      excludedAccountIds={['saude']}
    />
  );
}

function renderEditor(initial: ManualRow[]) {
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <Harness initial={initial} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('UnitSplitEditor', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('pt');
  });
  beforeEach(() => usePrivacyStore.setState({ hideValues: false }));
  afterAll(() => usePrivacyStore.setState({ hideValues: true }));

  it('shows what is still missing and splits the rest into a new row', async () => {
    const view = await renderEditor([{ key: 'a', accountId: 'activo', amount: '40' }]);
    expect(view.getByText(/Faltam .*24[.,]15/)).toBeTruthy();

    await fireEvent.press(view.getByText('Dividir por outra conta'));
    expect(latest).toHaveLength(2);
    expect(latest[1]).toMatchObject({ accountId: '', amount: '24.15' });
  });

  it('removes a row', async () => {
    const view = await renderEditor([
      { key: 'a', accountId: 'activo', amount: '40' },
      { key: 'b', accountId: 'bebe', amount: '24.15' },
    ]);
    await fireEvent.press(view.getAllByLabelText('Remover esta conta')[1]);
    expect(latest.map((row) => row.key)).toEqual(['a']);
  });

  it('explains a repeated account', async () => {
    const view = await renderEditor([
      { key: 'a', accountId: 'activo', amount: '40' },
      { key: 'b', accountId: 'activo', amount: '24.15' },
    ]);
    expect(view.getByText('A mesma conta aparece duas vezes.')).toBeTruthy();
  });

  it('shows no status once the rows add up', async () => {
    const view = await renderEditor([
      { key: 'a', accountId: 'activo', amount: '40' },
      { key: 'b', accountId: 'bebe', amount: '24,15' },
    ]);
    expect(view.queryByText(/Faltam|a mais/)).toBeNull();
  });
});
