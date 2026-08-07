import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 1,
  workers: 1,
  fullyParallel: false,
  outputDir: "e2e/results/",
  ignoreSnapshots: true,
  reporter: [["html", { open: "never", outputFolder: "e2e/report" }]],
  use: {
    baseURL: "http://localhost:3001",
  },
  webServer: {
    command: "pnpm dev",
    port: 3001,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    ...(["admin", "hr", "manager", "employee"] as const).map((role) => ({
      name: role,
      use: {
        storageState: `e2e/.auth/${role}.json`,
      },
    })),
  ],
});
