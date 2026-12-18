/** The specimen store is what the reader measures today: every case re-read, its file rewritten, compared byte for
 *  byte (`npx tsx tools/specimens/generate.ts` rewrites them). Heavy: reads every case's document, whole and cut, about
 *  four minutes; not in `npm test` but in `npm run test:heavy` (`../../vitest.config.ts`). */
import { describe, expect, it } from "vitest";

import { specimenLines } from "./measure";
import { fileTexts } from "./schema";
import { storedTexts } from "./store";

describe("the specimen store, re-measured", () => {
  it("🔴 the files are exactly what the reader measures today", async () => {
    // FAILS WITH (18/12/2026): « expected 0 to be greater than 0 »: the generator measured nothing yet.
    const generated = fileTexts(await specimenLines());
    expect(generated.size).toBeGreaterThan(0);
    expect(storedTexts()).toEqual(generated);
  }, 900_000);
});
