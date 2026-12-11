import { defineConfig } from "vitest/config";

// The devnet integration tests share one faucet wallet, and a top-up fails
// while another is still in flight, so test files run one at a time.
export default defineConfig({
  test: { fileParallelism: false },
});
