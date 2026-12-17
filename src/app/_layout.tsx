import "../global.css";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono/500Medium";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { VercelSpeedInsights } from "@/components/vercel-speed-insights";
import { RootProvider } from "../providers/RootProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { CookieConsentBanner } from "@/features/cookie-consent";

// NOTE: Provider composition (Theme, Query, Auth, Localization, Feature
// Flags, Modal, Toast - see item 31) is wired in providers/RootProvider.tsx
// once that item has run. If it hasn't, this layout still renders fine
// unwrapped.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Keys are the font family names used in theme/typography.ts.
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });
  const fontsSettled = fontsLoaded || !!fontError;

  useEffect(() => {
    // A font that fails to load falls back to the system font; never block the app on it.
    if (fontsSettled) void SplashScreen.hideAsync();
  }, [fontsSettled]);

  if (!fontsSettled) return null;

  return (
    <RootProvider>
      <RootStack />
      <CookieConsentBanner />
      <VercelSpeedInsights />
    </RootProvider>
  );
}

function RootStack() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(public)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(protected)" />
    </Stack>
  );
}
