import { render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/theme/ThemeProvider';

import { BugReportFab } from './bug-report-fab';

let mockIsDemo = false;
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ isDemo: mockIsDemo }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => '/settings' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

test.each([[false, 1], [true, 0]])('in the demo: %s, bug buttons shown: %i', async (isDemo, shown) => {
  mockIsDemo = isDemo;
  await render(<ThemeProvider><BugReportFab /></ThemeProvider>);
  expect(screen.queryAllByRole('button', { name: 'feedback.reportBugButton' })).toHaveLength(shown);
});
