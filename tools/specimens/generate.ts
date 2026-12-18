/** Writes the specimen store: `specimens/<decision>.jsonl`, every case re-read by the reader (`./measure.ts`), and
 *  removes a decision file no case fills any more. Development only.
 *    npx tsx tools/specimens/generate.ts
 *  `./specimens.fixtures.test.ts` checks that the files are what this writes. */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { specimenLines } from "./measure";
import { fileTexts } from "./schema";

const STORE = join(import.meta.dirname, "..", "..", "specimens");

const texts = fileTexts(await specimenLines());
mkdirSync(STORE, { recursive: true });
for (const name of existsSync(STORE) ? readdirSync(STORE) : [])
  if (name.endsWith(".jsonl") && !texts.has(name.slice(0, -".jsonl".length))) rmSync(join(STORE, name));
for (const [decision, text] of texts) {
  writeFileSync(join(STORE, `${decision}.jsonl`), text);
  process.stdout.write(`${decision}: ${text.split("\n").length - 1} lines\n`);
}
