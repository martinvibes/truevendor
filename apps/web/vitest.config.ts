import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    testTimeout: 120_000,
    hookTimeout: 60_000,
    // The fork suites share one seller, its forwarder nonce and trade count: run files one at a time.
    fileParallelism: false,
  },
});
