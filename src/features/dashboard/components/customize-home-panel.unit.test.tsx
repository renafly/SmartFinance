import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { DEFAULT_HOME_CONFIG, type HomeConfig } from '../home-config';
import { CustomizeHomePanel } from './customize-home-panel';

// The shell's floating bug button needs auth and navigation, which this panel does not use.
jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.setTimeout(60000);

const onChange = jest.fn();

function Harness({ canEdit, initial }: { canEdit: boolean; initial: HomeConfig }) {
  const [config, setConfig] = useState(initial);
  return (
    <ThemeProvider>
      <CustomizeHomePanel
        visible
        onClose={jest.fn()}
        config={config}
        canEdit={canEdit}
        available={['spend', 'wealth', 'needs', 'latest']}
        accounts={[{ id: 'main', name: 'Main account', type: 'bank', owner_profile_id: null }]}
        onChange={(next) => {
          onChange(next);
          setConfig(next);
        }}
      />
    </ThemeProvider>
  );
}

const renderPanel = (canEdit = true, initial: HomeConfig = DEFAULT_HOME_CONFIG) =>
  render(<Harness canEdit={canEdit} initial={initial} />);
const toggle = (name: string) => screen.getByRole('switch', { name });
const button = (name: string) => screen.getByRole('button', { name });

describe('CustomizeHomePanel', () => {
  beforeEach(() => onChange.mockClear());

  it('saves each switch at once', async () => {
    await renderPanel();
    expect(toggle('Expected income').props.accessibilityState).toMatchObject({ checked: false });

    await fireEvent.press(toggle('Expected income'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_HOME_CONFIG, countExpectedIncome: true });
    expect(toggle('Expected income').props.accessibilityState).toMatchObject({ checked: true });
  });

  it('hides and shows a section', async () => {
    await renderPanel();

    await fireEvent.press(toggle('Show Latest'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_HOME_CONFIG, hiddenSections: ['latest'] });

    await fireEvent.press(toggle('Show Latest'));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_HOME_CONFIG);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('stores the accounts left out, not those counted', async () => {
    await renderPanel();

    await fireEvent.press(toggle('Main account'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_HOME_CONFIG, excludedAccountIds: ['main'] });

    await fireEvent.press(toggle('Main account'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_HOME_CONFIG, excludedAccountIds: [] });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('keeps the excluded accounts that are no longer listed', async () => {
    await renderPanel(true, { ...DEFAULT_HOME_CONFIG, excludedAccountIds: ['gone'] });

    await fireEvent.press(toggle('Main account'));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_HOME_CONFIG, excludedAccountIds: ['gone', 'main'] });
  });

  it('moves a section and names what the buttons do', async () => {
    await renderPanel();
    expect(button('Move Spending up').props.accessibilityState).toMatchObject({ disabled: true });
    expect(button('Move Latest down').props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(button('Move Spending up'));
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.press(button('Move Latest up'));

    expect(onChange).toHaveBeenCalledTimes(1);
    // swaps with `needs`, skipping the sections that do not exist yet
    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_HOME_CONFIG,
      sectionOrder: ['spend', 'wealth', 'latest', 'budgets', 'transfers', 'needs', 'invest', 'goals'],
    });
  });

  it('cannot be changed when the settings did not load', async () => {
    await renderPanel(false);

    expect(screen.getByText("Your settings could not be loaded, so they can't be changed right now.")).toBeTruthy();
    const controls = [...screen.getAllByRole('switch'), ...screen.getAllByRole('button', { name: /^Move / })];
    // 4 sections + 3 card + 3 counting + 1 account switches, 8 move buttons
    expect(controls).toHaveLength(19);
    for (const control of controls) {
      expect(control.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(control);
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
