import { defineConfig } from "vitest/config"

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "https://app.example.com/" } },
    include: ["test/**/*.test.{ts,tsx}"],
  },
})
