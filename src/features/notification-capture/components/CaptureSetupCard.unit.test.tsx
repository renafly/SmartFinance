import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { NotificationCaptureModule } from '../../../../modules/kintally-notification-capture/src';
import type { NotificationParser } from '../types';
import { CaptureSetupCard } from './CaptureSetupCard';

jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.setTimeout(60000);

const parser: NotificationParser = { id: 'fake', version: 1, label: 'Fake Bank', packages: ['pt.bank'], parse: () => null };

function fakeCapture(allowed: string[] = []) {
  return {
    isAccessGranted: jest.fn(() => false),
    openAccessSettings: jest.fn(),
    getAllowedPackages: jest.fn(() => allowed),
    setAllowedPackages: jest.fn(),
    clearCaptured: jest.fn(),
  } as unknown as jest.Mocked<NotificationCaptureModule>;
}

function renderCard(props: Partial<Parameters<typeof CaptureSetupCard>[0]> & { capture: NotificationCaptureModule }) {
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <CaptureSetupCard consented={false} onConsent={jest.fn()} onTurnOff={jest.fn()} parsers={[parser]} {...props} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CaptureSetupCard', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('shows the disclosure and only asks for access after the user allows it', async () => {
    const capture = fakeCapture();
    const onConsent = jest.fn();
    const view = await renderCard({ capture, onConsent });
    expect(view.queryByText('Open notification access')).toBeNull();
    expect(capture.openAccessSettings).not.toHaveBeenCalled();

    await act(async () => fireEvent.press(view.getByText('Allow')));
    expect(onConsent).toHaveBeenCalled();
    expect(capture.openAccessSettings).toHaveBeenCalled();
  });

  it('turns a bank on and everything off', async () => {
    const capture = fakeCapture();
    const onTurnOff = jest.fn();
    const view = await renderCard({ capture, consented: true, onTurnOff });

    await act(async () => fireEvent.press(view.getByText('Fake Bank')));
    expect(capture.setAllowedPackages).toHaveBeenCalledWith(['pt.bank']);

    await act(async () => fireEvent.press(view.getByText('Turn off automatic tracking')));
    expect(capture.setAllowedPackages).toHaveBeenLastCalledWith([]);
    expect(capture.clearCaptured).toHaveBeenCalled();
    expect(onTurnOff).toHaveBeenCalled();
  });
});
