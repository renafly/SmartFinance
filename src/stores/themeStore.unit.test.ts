import { normalizeTheme } from "./themeStore";

describe("normalizeTheme", () => {
  it.each(["light", "dark", "system"] as const)("keeps the supported theme %s", (mode) => {
    expect(normalizeTheme(mode)).toBe(mode);
  });

  it.each(["blue", "ultra"])("moves the retired %s theme to dark", (mode) => {
    expect(normalizeTheme(mode)).toBe("dark");
  });

  it.each([null, undefined, "", "sepia"])("rejects %p", (value) => {
    expect(normalizeTheme(value)).toBeNull();
  });
});
