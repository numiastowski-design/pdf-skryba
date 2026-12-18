/** How this package's tests run: one project, every test file under `src/`, and those of the development tools under
 *  `tools/` (the specimen store, `tools/specimens/`). The HEAVY tests (`*.heavy.test.ts`: minutes of whole documents
 *  each) run apart, in the mode `heavy` (`npm run test:heavy`, and the CI once per push on one Node), never in
 *  `npm test`.
 *  Decides: which tests run, the deadline of a test, the share of the machine the run takes, and the setup every
 *  worker loads. NOT here: the tests. Called by: `npm test`, `npm run test:heavy`. */

import { defineConfig } from "vitest/config";

const HEAVY = ["src/**/*.heavy.test.ts", "tools/**/*.heavy.test.ts"];

export default defineConfig(({ mode }) => ({
  test: {
    // Vitest 5 defaults `clearMocks` to true; the suite was written for the v4 default (calls and results kept
    // between tests).
    clearMocks: false,
    include: mode === "heavy" ? HEAVY : ["src/**/*.test.ts", "tools/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", ...(mode === "heavy" ? [] : HEAVY)],
    // Half the cores: with more workers the files that read whole documents contend, and their deadlines fire on the
    // load, not on the code.
    maxWorkers: "50%",
    // 30 s, not vitest's 5 s: some tests read real documents end to end, and a loaded machine doubles their time. A
    // deadline that fires on load tells nothing about the code.
    testTimeout: 30_000,
    setupFiles: ["./scripts/no-native-canvas-setup.ts"],
  },
}));
