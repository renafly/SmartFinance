import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';

import { supabase } from '@/shared/lib/supabase/client';
import { consumePendingRedirectTo, storePendingRedirectTo } from '../redirects';

/**
 * Sign in with Apple (iOS only; the App Store asks for it next to Google).
 * Needs the Apple provider enabled in Supabase with this app's bundle id
 * under Client IDs, and the Sign in with Apple capability on the App ID.
 */
export function AppleSignInButton({ redirectTo }: { redirectTo?: string | string[] }) {
  const { t } = useTranslation('common');
  const router = useRouter();
  const [available, setAvailable] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAvailable, () => setAvailable(false));
  }, []);

  async function signIn() {
    if (isSigningIn) return;
    setIsSigningIn(true);
    storePendingRedirectTo(redirectTo);
    try {
      // Apple gets the hash of a one-time nonce and Supabase the raw value, so a replayed token is rejected.
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) throw new Error('Apple did not return an identity token.');

      const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
      if (error) throw error;

      // Apple sends the name only on the first sign-in, and never inside the token.
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      if (fullName) {
        await supabase.auth.updateUser({
          data: { full_name: fullName, given_name: credential.fullName?.givenName, family_name: credential.fullName?.familyName },
        });
      }
      router.replace(consumePendingRedirectTo() as any);
    } catch (error: any) {
      if (error?.code === 'ERR_REQUEST_CANCELED') return;
      console.error('[AppleSignInButton] Apple sign-in failed.', error);
      Alert.alert(t('auth.appleSignInErrorTitle'), t('auth.appleSignInErrorMessage'));
    } finally {
      setIsSigningIn(false);
    }
  }

  if (!available) return null;

  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={12}
      style={{ width: 240, height: 44 }}
      onPress={() => void signIn()}
    />
  );
}
