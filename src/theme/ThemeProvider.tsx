import {
    createContext,
    useContext,
    useMemo,
    type PropsWithChildren,
} from "react";
import { useColorScheme } from "react-native";
import { useThemeStore } from "../stores/themeStore";
import { darkColors, lightColors, type ThemeColors } from "./colors";
import { radius } from "./radius";
import { shadows } from "./shadows";
import { spacing } from "./spacing";
import { typography } from "./typography";

type ResolvedThemeMode = "light" | "dark";

type ThemeContextValue = {
  colors: ThemeColors;
  typography: typeof typography;
  radius: typeof radius;
  shadows: typeof shadows;
  spacing: typeof spacing;
  isDark: boolean;
  mode: ResolvedThemeMode;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Resolves the stored theme choice ('light' | 'dark' | 'system') via the
// Zustand theme store. 'system' defers to the OS via useColorScheme().
export function ThemeProvider({ children }: PropsWithChildren) {
  const mode = useThemeStore((s) => s.mode);
  const systemScheme = useColorScheme();

  const resolvedMode: ResolvedThemeMode =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;
  const isDark = resolvedMode === "dark";

  const value = useMemo<ThemeContextValue>(
    () => ({
      colors: isDark ? darkColors : lightColors,
      typography,
      radius,
      shadows,
      spacing,
      isDark,
      mode: resolvedMode,
    }),
    [isDark, resolvedMode],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

const darkTheme: ThemeContextValue = { colors: darkColors, typography, radius, shadows, spacing, isDark: true, mode: "dark" };

/** For blocks that are dark in both themes: shared controls inside, and the pickers they open, use the dark colours. */
export function DarkTheme({ children }: PropsWithChildren) {
  return <ThemeContext.Provider value={darkTheme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider.");
  return ctx;
}
