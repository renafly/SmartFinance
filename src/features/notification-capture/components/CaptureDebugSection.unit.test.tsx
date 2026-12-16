import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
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
    getSeenPackages: jest.fn(() => [{ packageName: 'pt.bank', label: 'Bank' }]),
    getStatus: jest.fn(() => ({ accessGranted: false, connectedAt: null, lastEventAt: null, captured: 1 })),
    readCaptured: jest.fn(() => [
      { packageName: 'pt.bank', title: 'Compra', text: '5,07 € LIDL', postedAt: 1, key: 'k' },
      { packageName: 'com.xtb.xmobile2', title: 'US30 desce', text: 'O índice quebra os 48 000 pontos', postedAt: 2, key: 'noise' },
      { packageName: 'de.traderepublic.app', title: 'Decathlon', text: '19,90 € gastos a Decathlon.', postedAt: 3, key: 'tr' },
    ]),
    removeCaptured: jest.fn(),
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

    await act(async () => fireEvent.press(view.getByText('Open notification access')));
    expect(capture.openAccessSettings).toHaveBeenCalled();

    // The app's name from its notification, with the package so it can be told apart.
    await act(async () => fireEvent.press(view.getByText('Bank (pt.bank)')));
    expect(capture.setAllowedPackages).toHaveBeenCalledWith(['pt.bank']);

    expect(view.getByText('5,07 € LIDL')).toBeTruthy();

    await act(async () => fireEvent.press(view.getByText('Clear captured')));
    expect(capture.clearCaptured).toHaveBeenCalled();
  });

  it('drops noise from the log and shows only unrecognised notifications until asked for all', async () => {
    const capture = fakeCapture();
    const view = await renderSection(capture);
    await waitFor(() => expect(capture.removeCaptured).toHaveBeenCalledWith(['noise|2']));
    expect(view.getByText('5,07 € LIDL')).toBeTruthy();
    expect(view.queryByText('19,90 € gastos a Decathlon.')).toBeNull();

    await act(async () => fireEvent.press(view.getByText('Show all (2)')));
    await waitFor(() => expect(view.getByText('19,90 € gastos a Decathlon.')).toBeTruthy());
  });
});
