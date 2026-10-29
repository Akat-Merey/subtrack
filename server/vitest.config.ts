import { defineConfig } from "vitest/config";

// Only run the TypeScript sources, not the compiled copies in dist/.
export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
