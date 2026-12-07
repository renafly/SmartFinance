import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DialogBackdrop } from './dialog-backdrop';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.mock('@/components/migrated-page', () => ({ PrivacyToggle: () => null }));
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ colors: { overlay: 'rgba(0,0,0,0.6)' } }) }));

// The first render loads RN's Modal stack, which is slow on a cold transform cache.
jest.setTimeout(60_000);

describe('DialogBackdrop', () => {
  it('renders its card and closes when the backdrop is tapped', async () => {
    const onClose = jest.fn();
    const view = await render(
      <DialogBackdrop visible onClose={onClose}>
        <Text>card body</Text>
      </DialogBackdrop>,
    );

    expect(view.getByText('card body')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while hidden', async () => {
    const view = await render(
      <DialogBackdrop visible={false} onClose={jest.fn()}>
        <Text>card body</Text>
      </DialogBackdrop>,
    );

    expect(view.queryByText('card body')).toBeNull();
  });
});
