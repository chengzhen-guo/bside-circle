import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // PGlite is single-connection and all specs share one dev server + DB: run serially.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "zh-CN",
    timezoneId: "America/Toronto",
    trace: "retain-on-failure",
    navigationTimeout: 90_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Start from an empty embedded DB. Done here (not in globalSetup) because Playwright starts the
    // webServer before globalSetup, and the readiness probe already opens the database.
    command: `node -e "require('fs').rmSync('.data/e2e',{recursive:true,force:true})" && pnpm dev --port ${PORT}`,
    url: baseURL,
    timeout: 600_000,
    // Locally, a pre-started e2e server (same env, fresh .data/e2e) may be reused to skip a cold compile.
    reuseExistingServer: !process.env.CI,
    stdout: "pipe",
    env: {
      PGLITE_DIR: ".data/e2e",
      SEED_ADMIN_PASSWORD: "e2e-admin-password-123",
      FEATURE_EXTERNAL_CONNECTORS: "true",
      SHOW_SYNTHETIC_CONTENT: "true",
    },
  },
});
