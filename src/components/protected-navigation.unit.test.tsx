import { fireEvent, render, screen } from '@testing-library/react-native';

import { shouldShowBugReportFab } from './bug-report-fab';
import { ProtectedMenu } from './protected-navigation';

const mockPush = jest.fn();
const mockLogout = jest.fn();
let mockIsAdmin = false;

jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href) },
  usePathname: () => '/menu',
  Stack: () => null,
}));
jest.mock('expo-router/tabs', () => ({ Tabs: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }) }),
}));
jest.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    logout: mockLogout,
    profile: { full_name: 'Rita Silva', email: 'rita@example.com' },
    session: { user: { email: 'rita@example.com' } },
  }),
}));
jest.mock('@/constants/admin-access', () => ({ isSystemAdminEmail: () => mockIsAdmin }));
jest.mock('@/components/notification-center', () => ({ NotificationCenter: () => null }));
jest.mock('@/components/bug-report-fab', () => ({
  ...jest.requireActual('@/components/bug-report-fab'),
  BugReportFab: () => null,
}));
jest.mock('@/features/onboarding', () => ({
  useOnboarding: () => ({ isLoading: true, openGuide: jest.fn(), shouldShowGuide: () => false }),
}));

jest.setTimeout(60000);

describe('ProtectedMenu', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockLogout.mockClear();
    mockIsAdmin = false;
  });

  it('lists the destinations that are not tabs', async () => {
    await render(<ProtectedMenu />);
    for (const key of ['drawer.savings', 'drawer.categoryBudgets', 'drawer.replenishments', 'drawer.tags', 'drawer.notes', 'drawer.members', 'drawer.categories', 'drawer.settings', 'feedback.reportBugButton']) {
      expect(screen.getByText(key)).toBeTruthy();
    }
    for (const tab of ['drawer.dashboard', 'drawer.accounts', 'drawer.transactions', 'drawer.monthlyBudget']) {
      expect(screen.queryByText(tab)).toBeNull();
    }
  });

  it('shows diagnostics to system admins only', async () => {
    await render(<ProtectedMenu />);
    expect(screen.queryByText('drawer.diagnostics')).toBeNull();
    mockIsAdmin = true;
    await render(<ProtectedMenu />);
    expect(screen.getByText('drawer.diagnostics')).toBeTruthy();
  });

  it('opens a destination and signs out', async () => {
    await render(<ProtectedMenu />);
    await fireEvent.press(screen.getByText('drawer.members'));
    expect(mockPush).toHaveBeenCalledWith('/(protected)/members');
    await fireEvent.press(screen.getByText('feedback.reportBugButton'));
    expect(mockPush).toHaveBeenCalledWith('/(protected)/feedback?kind=bug');
    await fireEvent.press(screen.getByLabelText('logout'));
    expect(mockLogout).toHaveBeenCalled();
  });
});

describe('shouldShowBugReportFab', () => {
  it.each(['/', '/transactions', '/accounts', '/budget', '/feedback', '/replenishments'])('hides it on %s', (path) => {
    expect(shouldShowBugReportFab(path)).toBe(false);
  });

  it.each(['/settings', '/savings', '/members', '/menu'])('shows it on %s', (path) => {
    expect(shouldShowBugReportFab(path)).toBe(true);
  });
});
