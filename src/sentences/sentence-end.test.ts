/** The one sentence end (`./sentence-end.ts`), read by the pitch break of the lines and by the join of
 *  cut paragraphs on the published page. Every case names the value the other reading would give. */

import { describe, expect, it } from "vitest";

import { endsSentence } from "./sentence-end";

describe("endsSentence — a stop, then what may close it", () => {
  it.each(["growth.", "growth?", "growth!", "as follows:", "and;", "and so…", "growth. "])("« %s » ends", (text) => {
    expect(endsSentence(text)).toBe(true);
  });

  it.each(["growth.¹", "growth.12", "growth.[3]", "he said « yes. »", "he said “yes.”", "(see annex.)"])(
    "« %s » ends: closing quotes, brackets and note calls after the stop",
    // Failure value: false, the note call or the closing mark read as the sentence going on.
    (text) => {
      expect(endsSentence(text)).toBe(true);
    },
  );

  it.each(["he said « yes »", "he said “yes”", 'he said "yes"', "click « I have an account » "])(
    "« %s » ends: a closing quote or guillemet alone closes what it quotes (31-Guide-Demarche-AAP p1)",
    // Failure value: false, the step after the quote glued to it.
    (text) => {
      expect(endsSentence(text)).toBe(true);
    },
  );

  it.each(["growth", "growth (see annex)", "the (re)", "l’", "a value of 12", ""])(
    "« %s » does not end: no stop before the closing marks",
    // Failure value: true, a closing bracket or quote read as a stop.
    (text) => {
      expect(endsSentence(text)).toBe(false);
    },
  );

  it("reads the line's tail only: a hostile line of any length is read in bounded time", () => {
    expect(endsSentence(`${"a".repeat(1_000_000)}.`)).toBe(true);
    expect(endsSentence(`growth.${"a".repeat(100)}`)).toBe(false);
  });
});
