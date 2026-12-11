/** The decoder stage holds no layout decision (seal of 11/12/2026): every rule and every number its files hold is listed,
 *  with its reason, in `./decoder-stage.test.support.ts`, and the list is exactly what the files hold. The guard's own
 *  behaviour on in-memory files first, then the tree. */
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DECODER_DECISIONS, decoderDecisionDrift, type DecoderDecision } from "./decoder-stage.test.support";
import { DECODER_STAGE } from "./module-closure.test.support";
import { fromSource, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

/** In-memory sources, keyed by their path relative to `src/`. */
const inMemory = (sources: Record<string, string>): { files: string[]; read: (path: string) => string } => ({
  files: Object.keys(sources).map((file) => join(SOURCE_ROOT, file)),
  read: (path) => sources[fromSource(path)] ?? "",
});

describe("the guard of the decoder stage's decisions", () => {
  const listed: DecoderDecision[] = [
    { file: "extractor/pdf-ops.ts", reason: "cap against hostile input", items: ["MAX_DEPTH", "256"] },
  ];
  const verdict = (source: string, decisions = listed): string[] => {
    const { files, read } = inMemory({ "extractor/pdf-ops.ts": source });
    return decoderDecisionDrift(files, read, decisions);
  };

  it("🔴 a layout threshold written in a decoder file, unlisted, is refused, by its name and by its number", () => {
    expect(verdict(`const MAX_DEPTH = 256;`)).toEqual([]);
    expect(verdict(`const MAX_DEPTH = 256;\nconst RUN_GAP_EM = 0.6;`)).toEqual([
      "extractor/pdf-ops.ts: holds 0.6, not listed: a layout decision belongs to its family",
      "extractor/pdf-ops.ts: holds RUN_GAP_EM, not listed: a layout decision belongs to its family",
    ]);
    // A threshold written inline, with no name, is caught by its number.
    expect(verdict(`const MAX_DEPTH = 256;\nexport const f = (gap: number): boolean => gap > 0.6;`)).toHaveLength(1);
  });

  it("🔴 a listed rule or number the file no longer holds asks to leave the list", () => {
    expect(verdict(`const MAX_DEPTH = 300;`)).toEqual([
      "extractor/pdf-ops.ts: holds 300, not listed: a layout decision belongs to its family",
      "extractor/pdf-ops.ts: lists 256, not held: take it out of DECODER_DECISIONS",
    ]);
  });

  it("🔴 an entry for a file outside the decoder stage, or a file twice, is refused", () => {
    expect(verdict(`const MAX_DEPTH = 256;`, [...listed, { file: "lines/rules.ts", reason: "x", items: [] }])).toEqual([
      "lines/rules.ts: listed, but not a decoder file: DECODER_DECISIONS lists the decoder stage only",
    ]);
    expect(verdict(`const MAX_DEPTH = 256;`, [...listed, ...listed])).toEqual([
      "extractor/pdf-ops.ts: lists 256 twice",
      "extractor/pdf-ops.ts: lists MAX_DEPTH twice",
    ]);
  });

  // Seal review of 11/12/2026: the shared files the decoder imports are read too, or a run cut comes back through them.
  it("🔴 a threshold put in a shared file the decoder imports is refused like one in the decoder", () => {
    const { files, read } = inMemory({ "layout/geometry.ts": `export const PROBE_RUN_GAP_EM = 0.6;` });
    expect(decoderDecisionDrift(files, read, [])).toEqual([
      "layout/geometry.ts: holds 0.6, not listed: a layout decision belongs to its family",
      "layout/geometry.ts: holds PROBE_RUN_GAP_EM, not listed: a layout decision belongs to its family",
    ]);
  });

  it("every entry carries a reason", () => {
    expect(DECODER_DECISIONS.filter((decision) => decision.reason.trim().length < 12)).toEqual([]);
  });
});

describe("the decisions of the decoder stage", () => {
  it("🔴 every rule and number the decoder stage holds is listed with its reason, and nothing more", () => {
    expect(decoderDecisionDrift(sourceFiles(SOURCE_ROOT))).toEqual([]);
  });

  it("every entry of DECODER_STAGE still names a file: a moved file leaves no stale entry", () => {
    const files = sourceFiles(SOURCE_ROOT).map(fromSource);
    const names = (entry: string): boolean =>
      files.some((file) => (entry.endsWith("/") ? file.startsWith(entry) : file === entry));
    expect(DECODER_STAGE.filter((entry) => !names(entry))).toEqual([]);
  });
});
