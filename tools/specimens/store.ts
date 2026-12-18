/** The specimen store on disk: `specimens/<decision>.jsonl` at the repository's root.
 *  Decides: where the store is, and how its files are read (line ends folded: a checkout may hand CRLF). */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { parseLines, type SpecimenLine } from "./schema";

export const STORE = join(import.meta.dirname, "..", "..", "specimens");

/** The files of the store, by decision. */
export const storedTexts = (): Map<string, string> =>
  new Map(
    existsSync(STORE)
      ? readdirSync(STORE)
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => [
            name.slice(0, -".jsonl".length),
            readFileSync(join(STORE, name), "utf8").replaceAll("\r\n", "\n"),
          ])
      : [],
  );

export const storedLines = (): SpecimenLine[] => [...storedTexts().values()].flatMap(parseLines);
