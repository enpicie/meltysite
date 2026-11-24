import { defineConfig } from "vitest/config";

// Tests run from the package root (vite.config.ts sets root to web/ for the page).
export default defineConfig({
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
