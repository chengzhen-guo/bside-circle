import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: { "server-only": path.resolve(__dirname, "tests/helpers/empty.ts") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { SHOW_SYNTHETIC_CONTENT: "true", FEATURE_EXTERNAL_CONNECTORS: "false", FEATURE_MEMBERSHIP: "false", TZ: "UTC" },
  },
});
