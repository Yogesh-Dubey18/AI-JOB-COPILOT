import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Vite 8 (Vitest 5) transforms with oxc instead of esbuild.
  oxc: {
    jsx: { runtime: "automatic", importSource: "react" }
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    exclude: ["e2e/**", "node_modules/**"]
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, ".")
    }
  }
});
