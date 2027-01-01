import { defineConfig, devices } from "@playwright/test";
import { localSupabaseEnv } from "./e2e/helpers/local-supabase";

const signedIn = process.env.SS_LOCAL_SUPABASE === "1";
const local = signedIn ? localSupabaseEnv() : undefined;
const port = signedIn ? 3345 : 3333;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: signedIn ? "**/*.signed-in.spec.ts" : undefined,
  testIgnore: signedIn ? undefined : "**/*.signed-in.spec.ts",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: signedIn ? "signed-in-desktop" : "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: signedIn ? "signed-in-mobile" : "mobile",
      ...(signedIn ? { testMatch: "**/smoke.signed-in.spec.ts" } : {}),
      use: {
        ...devices["iPhone 13"],
        defaultBrowserType: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start -p ${port} -H 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      SS_FIXTURES: "1",
      NEXT_PUBLIC_AUTH_PROVIDERS: "",
      DOCUMENTS_ENABLED: signedIn ? "1" : "0",
      NEXT_PUBLIC_SUPABASE_URL: local?.url ?? "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local?.publishableKey ?? "",
      SUPABASE_SECRET_KEY: local?.secretKey ?? "",
    },
  },
});
