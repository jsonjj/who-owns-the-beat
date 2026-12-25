import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: [
    {
      command: "npm run build && npm start",
      url: "http://127.0.0.1:3100/api/health",
      timeout: 120000,
      reuseExistingServer: false,
      env: {
        PORT: "3100",
        HOST: "127.0.0.1",
        HOST_SETUP_SECRET: "test-host-secret",
        DATA_DIR: ".data/e2e",
        PUBLIC_JOIN_URL: "http://127.0.0.1:3100/",
      },
    },
    {
      command:
        "npm run build:pages -- --outDir .data/e2e-pages && npm exec -- vite preview --bypass-lock --host 127.0.0.1 --port 3101 --strictPort --base=/who-owns-the-beat/ --outDir .data/e2e-pages",
      url: "http://127.0.0.1:3101/who-owns-the-beat/",
      timeout: 120000,
      reuseExistingServer: false,
    },
  ],
});
