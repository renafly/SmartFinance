import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { NotificationCaptureModule } from '../../../../modules/kintally-notification-capture/src';
import { CaptureDebugSection } from './CaptureDebugSection';

jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.setTimeout(60000);

function fakeCapture(): jest.Mocked<NotificationCaptureModule> {
  return {
    isAccessGranted: jest.fn(() => false),
    openAccessSettings: jest.fn(),
    getAllowedPackages: jest.fn(() => []),
    setAllowedPackages: jest.fn(),
    getSeenPackages: jest.fn(() => ['pt.bank']),
    getStatus: jest.fn(() => ({ accessGranted: false, connectedAt: null, lastEventAt: null, captured: 1 })),
    readCaptured: jest.fn(() => [{ packageName: 'pt.bank', title: 'Compra', text: '5,07 € LIDL', postedAt: 1, key: 'k' }]),
    clearCaptured: jest.fn(),
  } as unknown as jest.Mocked<NotificationCaptureModule>;
}

async function renderSection(capture: NotificationCaptureModule | null) {
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <CaptureDebugSection capture={capture} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CaptureDebugSection', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders nothing when the native module is unavailable (web, iOS)', async () => {
    const view = await renderSection(null);
    expect(view.queryByText('Bank notification capture')).toBeNull();
  });

  it('lets the user grant access, pick a bank app, read and clear samples', async () => {
    const capture = fakeCapture();
    const view = await renderSection(capture);

    fireEvent.press(view.getByText('Open notification access'));
    expect(capture.openAccessSettings).toHaveBeenCalled();

    await act(async () => fireEvent.press(view.getByText('pt.bank')));
    expect(capture.setAllowedPackages).toHaveBeenCalledWith(['pt.bank']);

    expect(view.getByText('5,07 € LIDL')).toBeTruthy();

    await act(async () => fireEvent.press(view.getByText('Clear captured')));
    expect(capture.clearCaptured).toHaveBeenCalled();
  });
});
