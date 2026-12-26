import { supabase } from '@/shared/lib/supabase/client';

import { AuthService } from './AuthService';

jest.mock('@/shared/lib/supabase/client', () => ({
  supabase: { functions: { invoke: jest.fn() }, auth: { setSession: jest.fn() } },
}));

const invoke = supabase.functions.invoke as jest.Mock;
const setSession = supabase.auth.setSession as jest.Mock;
const tokens = { access_token: 'access', refresh_token: 'refresh' };

test('signs in to the demo with the session the server returns', async () => {
  invoke.mockResolvedValue({ data: tokens, error: null });
  setSession.mockResolvedValue({ error: null });

  await AuthService.signInAsDemo();

  expect(invoke).toHaveBeenCalledWith('demo-session', { method: 'POST' });
  expect(setSession).toHaveBeenCalledWith(tokens);
});

test('leaves the current session alone when the server cannot open the demo', async () => {
  invoke.mockResolvedValue({ data: null, error: new Error('demo_unavailable') });

  await expect(AuthService.signInAsDemo()).rejects.toThrow('demo_unavailable');
  expect(setSession).not.toHaveBeenCalled();
});

test('fails when the returned session is not accepted', async () => {
  invoke.mockResolvedValue({ data: tokens, error: null });
  setSession.mockResolvedValue({ error: new Error('bad session') });

  await expect(AuthService.signInAsDemo()).rejects.toThrow('bad session');
});
