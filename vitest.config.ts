import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Subscription tests check the system as it behaves when switched ON; flag.test.ts checks OFF.
  test: { include: ["tests/**/*.test.ts"], environment: "node", env: { NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED: "true" } },
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
});
