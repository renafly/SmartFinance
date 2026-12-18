// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    // supabase/.temp is CLI output; database.types.ts is generated (UTF-16).
    ignores: ["dist/*", "_to_delete/*", "graphify-out/*", "test-results/*", "supabase/.temp/*", "src/types/database.types.ts"],
  },
  {
    // Edge functions run on Deno, which resolves npm: imports itself.
    files: ["supabase/functions/**"],
    rules: { "import/no-unresolved": "off" },
  },
]);
