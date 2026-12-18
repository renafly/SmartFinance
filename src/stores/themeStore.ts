import { Platform } from "react-native";
import { create } from "zustand";
import { isPreferenceStorageAllowed } from "@/features/cookie-consent/core/storage";

export type ThemeMode = "light" | "dark" | "system";

type ThemeState = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
};

const THEME_STORAGE_KEY = "kintally.theme";

type ThemeStorage = {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
};

let themeStorage: ThemeStorage | null = null;

function getNativeStorage() {
  if (!themeStorage) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MMKV } = require("react-native-mmkv") as {
      MMKV: new () => ThemeStorage;
    };

    themeStorage = new MMKV();
  }

  return themeStorage;
}

export function normalizeTheme(value: string | null | undefined): ThemeMode | null {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }

  // The "blue" and "ultra" themes were retired in the 2026-12 redesign; keep
  // their users on a dark theme instead of resetting them to the default.
  if (value === "blue" || value === "ultra") return "dark";

  return null;
}

function getStoredTheme(): ThemeMode | null {
  try {
    if (Platform.OS === "web") {
      if (!isPreferenceStorageAllowed()) return null;
      return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    }

    return normalizeTheme(
      getNativeStorage()?.getString(THEME_STORAGE_KEY) ?? null,
    );
  } catch {
    return null;
  }
}

function setStoredTheme(mode: ThemeMode) {
  try {
    if (Platform.OS === "web") {
      if (!isPreferenceStorageAllowed()) return;
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
      return;
    }

    getNativeStorage()?.set(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage failures and keep the in-memory preference.
  }
}

const fallbackTheme: ThemeMode = getStoredTheme() ?? "dark";

export const useThemeStore = create<ThemeState>((set) => ({
  mode: fallbackTheme,
  setMode: (mode) => {
    setStoredTheme(mode);
    set({ mode });
  },
}));
