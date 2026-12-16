// Typed flags - the single source of truth for which flag keys exist in
// Kintally. Add new flags here first so both the provider and
// every call site stay in sync via TypeScript.
export type FeatureFlagKey = 'exampleFeature' | 'notificationCapture';

export const DEFAULT_FLAGS: Record<FeatureFlagKey, boolean> = {
  exampleFeature: false,
  // Android bank-notification capture (Settings → Automatic tracking). Off until bank parsers ship.
  notificationCapture: false,
};
