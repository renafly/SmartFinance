import { supabase } from '../shared/lib/supabase/client';

export const AuthService = {
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /** Opens the shared demo account. The server returns the session, so the app never holds a password. */
  async signInAsDemo() {
    const { data, error } = await supabase.functions.invoke('demo-session', { method: 'POST' });
    if (error) throw error;
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    if (sessionError) throw sessionError;
  },
};
