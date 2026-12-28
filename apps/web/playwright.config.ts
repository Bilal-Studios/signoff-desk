import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: "http://127.0.0.1:3950/signoff-desk/", channel: "chrome" },
  webServer: {
    command: "node scripts/serve-static.mjs 3950",
    url: "http://127.0.0.1:3950/signoff-desk/",
    reuseExistingServer: false,
  },
});
