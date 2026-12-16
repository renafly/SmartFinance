import { runCaptureSync } from './background';

const mockCapture = { readCaptured: jest.fn(), removeCaptured: jest.fn() };
jest.mock('../../../modules/kintally-notification-capture/src', () => ({
  get NotificationCapture() {
    return mockCapture;
  },
}));
jest.mock('./registry', () => ({
  notificationParsers: [{
    id: 'fake', version: 1, label: 'Fake', packages: ['pt.bank'],
    parse: (n: { text: string }) => {
      const m = /^(in|out) ([\d.]+) (\w+) (.+)$/.exec(n.text);
      return m ? { direction: m[1], amount: Number(m[2]), currency: m[3], title: m[4] } : null;
    },
  }],
}));
const mockGetSession = jest.fn();
jest.mock('@/shared/lib/supabase/client', () => ({ supabase: { auth: { getSession: () => mockGetSession() } } }));
const mockLoad = jest.fn();
jest.mock('@/shared/session/session.service', () => ({ sessionService: { loadProfileAndHousehold: (id: string) => mockLoad(id) } }));
const mockAccounts = jest.fn();
jest.mock('@/repositories', () => ({ repositories: { accounts: { listForHousehold: (h: string) => mockAccounts(h) } } }));
const mockRepo = {
  listMappings: jest.fn(async () => ({ data: [{ package_name: 'pt.bank', account_ref: '', account_id: 'shared' }], error: null })),
  uploadCandidates: jest.fn(async () => ({ data: null, error: null as unknown })),
};
jest.mock('@/repositories/notification-capture.repository', () => ({
  get notificationCaptureRepository() {
    return mockRepo;
  },
}));
const mockSchedule = jest.fn(async (_request: unknown) => 'id');
jest.mock('expo-notifications', () => ({ scheduleNotificationAsync: (request: unknown) => mockSchedule(request) }));
jest.mock('@/config/i18n', () => ({ __esModule: true, default: { t: (key: string, options: { count: number }) => `${key}:${options.count}` } }));

const entry = (text: string, key = text) => ({ packageName: 'pt.bank', title: 'Bank', text, postedAt: Date.now(), key });

beforeEach(() => {
  jest.clearAllMocks();
  mockCapture.readCaptured.mockReturnValue([entry('out 5.07 EUR LIDL'), entry('out 2.00 EUR CAFE')]);
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
  mockLoad.mockResolvedValue({ profile: { id: 'u1' }, householdId: 'h1' });
  mockAccounts.mockResolvedValue({
    data: [{ id: 'shared', owner_profile_id: null }, { id: 'mine', owner_profile_id: 'u1' }, { id: 'theirs', owner_profile_id: 'u2' }],
    error: null,
  });
});

describe('runCaptureSync (Android background job)', () => {
  it('does nothing without a signed-in session, and keeps the log', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    expect(await runCaptureSync()).toBe(0);
    expect(mockRepo.uploadCandidates).not.toHaveBeenCalled();
    expect(mockCapture.removeCaptured).not.toHaveBeenCalled();
  });

  it('does nothing for a user without a household', async () => {
    mockLoad.mockResolvedValue({ profile: { id: 'u1' }, householdId: null });
    expect(await runCaptureSync()).toBe(0);
    expect(mockRepo.uploadCandidates).not.toHaveBeenCalled();
  });

  it('uploads with the mapped account, drains the log, and posts one review alert', async () => {
    expect(await runCaptureSync()).toBe(2);
    expect(mockRepo.uploadCandidates).toHaveBeenCalledWith([
      expect.objectContaining({ household_id: 'h1', title: 'LIDL', account_id: 'shared' }),
      expect.objectContaining({ title: 'CAFE', account_id: 'shared' }),
    ]);
    expect(mockCapture.removeCaptured).toHaveBeenCalledTimes(1);
    expect(mockSchedule).toHaveBeenCalledWith({
      content: { title: 'common:notificationInbox.reviewAlert:2', data: { url: '/notification-inbox' } },
      trigger: { channelId: 'default' },
    });
  });

  it('never maps to another member\'s personal account', async () => {
    mockRepo.listMappings.mockResolvedValueOnce({ data: [{ package_name: 'pt.bank', account_ref: '', account_id: 'theirs' }], error: null });
    await runCaptureSync();
    expect(mockRepo.uploadCandidates).toHaveBeenCalledWith([expect.objectContaining({ account_id: null }), expect.objectContaining({ account_id: null })]);
  });

  it('posts no alert and keeps the log when the upload fails', async () => {
    mockRepo.uploadCandidates.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await runCaptureSync()).toBe(0);
    expect(mockCapture.removeCaptured).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('posts no alert when nothing new was captured', async () => {
    mockCapture.readCaptured.mockReturnValue([]);
    expect(await runCaptureSync()).toBe(0);
    expect(mockSchedule).not.toHaveBeenCalled();
  });
});
