import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    projects: ["src/frontend", "src/backend", "packages/shared"],
  },
})
