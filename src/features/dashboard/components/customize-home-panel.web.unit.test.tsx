/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react';

import { DEFAULT_HOME_CONFIG } from '../home-config';
import { CustomizeHomePanel } from './customize-home-panel';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
// jsdom teardown reads the lazy global fetch, which would log after the tests end.
Object.defineProperty(globalThis, 'fetch', { value: undefined, configurable: true });
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock('@/components/selection-shell', () => ({
  SelectionShell: ({ children }: { children: unknown }) => children,
}));

const { createRoot } = jest.requireActual('react-dom/client');

jest.setTimeout(60000);

async function pressSpaceOnExpectedIncome(canEdit: boolean, repeat = false) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const onChange = jest.fn();
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(CustomizeHomePanel, {
        visible: true,
        onClose: jest.fn(),
        config: DEFAULT_HOME_CONFIG,
        canEdit,
        available: [],
        accounts: [],
        onChange,
      }),
    );
  });
  const row = container.querySelector('[aria-label="dashboard.home.customize.countExpectedIncome"]')!;
  const down = new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, cancelable: true });
  await act(async () => {
    row.dispatchEvent(down);
    row.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
  });
  await act(async () => root.unmount());
  container.remove();
  return { onChange, prevented: down.defaultPrevented };
}

describe('CustomizeHomePanel on web', () => {
  it('toggles once with Space without scrolling the panel', async () => {
    const { onChange, prevented } = await pressSpaceOnExpectedIncome(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_HOME_CONFIG, countExpectedIncome: true });
    expect(prevented).toBe(true);
  });

  it('does not flip again while Space is held', async () => {
    const { onChange, prevented } = await pressSpaceOnExpectedIncome(true, true);
    expect(onChange).not.toHaveBeenCalled();
    expect(prevented).toBe(true);
  });

  it('ignores Space on a disabled row', async () => {
    const { onChange } = await pressSpaceOnExpectedIncome(false);
    expect(onChange).not.toHaveBeenCalled();
  });
});
