import { fireEvent, render, screen } from '@testing-library/react-native';

import { shouldShowBugReportFab } from './bug-report-fab';
import { MainSidebar, ProtectedMenu } from './protected-navigation';

const mockPush = jest.fn();
const mockLogout = jest.fn();
let mockIsAdmin = false;
let mockIsDemo = false;
let mockPathname = '/menu';

jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href) },
  usePathname: () => mockPathname,
  Stack: () => null,
  Link: ({ children }: any) => children,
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
    isDemo: mockIsDemo,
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
    mockIsDemo = false;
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

  it('has no bug report in the shared demo', async () => {
    mockIsDemo = true;
    await render(<ProtectedMenu />);
    expect(screen.queryByText('feedback.reportBugButton')).toBeNull();
    expect(screen.getByText('drawer.settings')).toBeTruthy();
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

describe('MainSidebar', () => {
  const places = ['drawer.dashboard', 'drawer.transactions', 'transactions.addTransaction', 'drawer.accounts', 'drawer.monthlyBudget'];

  it.each([['/category-budgets', null], ['/', 'drawer.dashboard'], ['/budget', 'drawer.monthlyBudget']])(
    'lists every main place on %s and marks the current one',
    async (path, current) => {
      mockPathname = path;
      await render(<MainSidebar />);
      for (const place of places) expect(screen.getByText(place)).toBeTruthy();
      const marked = screen.root!.queryAll((node) => node.props['aria-current'] === 'page');
      expect(marked).toHaveLength(current ? 1 : 0);
    },
  );
});

describe('shouldShowBugReportFab', () => {
  it.each(['/', '/transactions', '/accounts', '/budget', '/feedback', '/add'])('hides it on %s', (path) => {
    expect(shouldShowBugReportFab(path)).toBe(false);
  });

  it.each(['/settings', '/savings', '/members', '/menu', '/replenishments'])('shows it on %s', (path) => {
    expect(shouldShowBugReportFab(path)).toBe(true);
  });
});
