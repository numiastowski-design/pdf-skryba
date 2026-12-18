/** The run-time reach of each module through the files that belong to no module (audit of 11/12/2026: the per-file
 *  boundary of `./module-boundaries.test.support.ts` sees one import at a time, so a module could reach another one, or
 *  share a threshold with it, through a shared file in between, unseen). Two rules:
 *   (1) every other module a module reaches at run time through files of no module is named in its closed list, and
 *       not as a type-only door;
 *   (2) a file of no module that declares its own decisions (SCREAMING_CASE numbers or regular expressions) is reached
 *       at run time by one module at most, but for the reasoned list `SHARED_DECISION_FILES`.
 *  The walk stops at the DECODER STAGE: the reading of the PDF's bytes, glyphs and operators, which every module that
 *  reads a page shares by design. Its caps bound the work on hostile input; they decide no layout. */
import { join } from "node:path";

import type { ModuleBoundary } from "./module-boundaries.test.support";
import {
  byCodePoint,
  fromSource,
  isTest,
  parsedReader,
  type ParsedSource,
  SOURCE_ROOT,
  type SourceReader,
} from "./source-parse.test.support";

/** The decoder's entry: the page source the modules read. */
export const DECODER_ENTRY = "extractor/pdf-source.ts";

/** The rule-less shared files the decoder imports and the modules import directly too: the walk follows them, they are
 *  not the decoder. */
export const BESIDE_DECODER: readonly string[] = [
  "util/index.ts",
  "util/extent.ts",
  "util/mode.ts",
  "util/sorted-window.ts",
];

/** The decoder stage, relative to `src/` (an entry ending in « / » is a whole folder). It is exactly the run-time
 *  closure of `DECODER_ENTRY` without `BESIDE_DECODER`, held by `decoderStageDrift` (64 files on 11/12/2026, 62 once
 *  the circular text and the word gap left it the same day): object and stream parsing (`pdf-objects/`, `codecs/`,
 *  decryption), fonts and their maps (`pdf-fonts/`, the font bridge), the content operators and graphics state
 *  (`pdf-ops*`, forms, paths, colour), the glyphs and the run mechanism (`glyph-*`, hidden text, the writing
 *  direction), the images' pixels, and the document's own declarations (outline, structure, links, layers). A file
 *  enters by being imported by the decoder. It holds NO layout decision: the run cuts, the ring of letters and the
 *  hoist against the tree are the families' (`lines/`, `reading/`), handed down as data
 *  (`extractor/pdf-source.ts#PageReadingRules`); every rule and number it may hold is listed, with its reason, in
 *  `./decoder-stage.test.support.ts`. */
export const DECODER_STAGE: readonly string[] = [
  "extractor/codecs/",
  "extractor/pdf-fonts/",
  "extractor/pdf-objects/",
  "extractor/clamped-byte.ts",
  "extractor/document-cache.ts",
  "extractor/extraction-cost.ts",
  "extractor/font-weight.ts",
  "extractor/glyph-accents.ts",
  "extractor/glyph-boxes.ts",
  "extractor/glyph-colours.ts",
  "extractor/glyph-covers.ts",
  "extractor/glyph-double-draw.ts",
  "extractor/glyph-doubled-words.ts",
  "extractor/glyph-grounds.ts",
  "extractor/glyph-marks.ts",
  "extractor/glyph-overpaint.ts",
  "extractor/glyph-positions.ts",
  "extractor/glyph-runs.ts",
  "extractor/glyph-shelters.ts",
  "extractor/marked-content-stack.ts",
  "extractor/page-rotation.ts",
  "extractor/pdf-ccitt-images.ts",
  "extractor/pdf-colour-operators.ts",
  "extractor/pdf-colour-ours.ts",
  "extractor/pdf-colour-spaces.ts",
  "extractor/pdf-decrypt.ts",
  "extractor/pdf-document-info.ts",
  "extractor/pdf-flate-images.ts",
  "extractor/pdf-font-bridge.ts",
  "extractor/pdf-font-objects.ts",
  "extractor/pdf-form-program.ts",
  "extractor/pdf-form-window.ts",
  "extractor/pdf-glyph-source.ts",
  "extractor/pdf-hidden-text.ts",
  "extractor/pdf-image-opacity.ts",
  "extractor/pdf-image-pixels.ts",
  "extractor/pdf-image-refusal.ts",
  "extractor/pdf-images.ts",
  "extractor/pdf-jpeg-images.ts",
  "extractor/pdf-layers.ts",
  "extractor/pdf-links-ours.ts",
  "extractor/pdf-ops-ours.ts",
  "extractor/pdf-ops.ts",
  "extractor/pdf-outline.ts",
  "extractor/pdf-page-content.ts",
  "extractor/pdf-page-font-readers.ts",
  "extractor/pdf-paths-ours.ts",
  "extractor/pdf-reference-ours.ts",
  "extractor/pdf-shading-ours.ts",
  "extractor/pdf-smask.ts",
  "extractor/pdf-source.ts",
  "extractor/pdf-stencil-images.ts",
  "extractor/pdf-structure.ts",
  "extractor/pdf-symbol-page.ts",
  "extractor/pdf-symbol-verdict.ts",
  "extractor/pdf-text-string.ts",
  "extractor/pdf-visible-marks.ts",
  "extractor/picture-covers.ts",
  "extractor/readable-text.ts",
  "extractor/text-unread-reason.ts",
  "extractor/text-writing-direction.ts",
];

/** Files of no module, outside the decoder, that hold decisions and are reached by two modules or more: each names
 *  the numbers it may hold, for a stated reason (a number that decides nothing). Any other number or rule in the file
 *  fails (seal review of 11/12/2026: an allowance of the whole file let a threshold back in). A new entry is a
 *  decision, not a fix. */
export const SHARED_DECISION_FILES: Readonly<Record<string, readonly string[]>> = {
  // `/ 2`: the centre of a glyph, geometry, no threshold. Reached by the links and the letter-spaced runs, each naming
  // its own window and baseline reach since 11/12/2026.
  "layout/glyph-window.ts": ["2"],
  // `/ 2`: the centre of a box, geometry, no threshold.
  "layout/grid-band.ts": ["2"],
  // `/\s/g`: the blanks a character count leaves out, no threshold.
  "layout/text-size.ts": ["a regular expression"],
};

export const isDecoder = (file: string): boolean =>
  DECODER_STAGE.some((entry) => (entry.endsWith("/") ? file.startsWith(entry) : file === entry));

/** The shared libraries (11/12/2026): `util/`, `layout/` and `model/` have an entry, like a module, but they are no
 *  family and own no decision. For the closure they stay files of no module: the decoder may read them (rule-free
 *  helpers, `BESIDE_DECODER`), and a decision put in one of them and reached by two families is refused by rule (2). */
export const SHARED_LIBRARIES: readonly string[] = ["util", "layout", "model"];

/** The modules that are families: every listed module but the shared libraries. */
export const familiesOf = (boundaries: readonly ModuleBoundary[]): ModuleBoundary[] =>
  boundaries.filter((boundary) => !SHARED_LIBRARIES.includes(boundary.folder));

const moduleOf = (boundaries: readonly ModuleBoundary[], file: string): string | undefined =>
  boundaries.find((boundary) => file.startsWith(`${boundary.folder}/`))?.folder;

type Parse = (path: string) => ParsedSource;

/** The source files a file loads at run time, relative to `src/`. */
const runTimeTargets = (parse: Parse, file: string): string[] =>
  parse(join(SOURCE_ROOT, file))
    .imports.filter((found) => !found.typeOnly && found.target !== undefined && found.target.endsWith(".ts"))
    .map((found) => found.target!)
    .filter((target) => !target.startsWith("../"));

interface Reach {
  /** Each other module reached through a file of no module, with the chain that reached it. */
  readonly modules: Map<string, string>;
  /** The files of no module and outside the decoder reached at run time. */
  readonly outside: Set<string>;
}

/** What a module's production files reach at run time: the walk crosses the module and the files of no module; it
 *  stops at another module and at the decoder stage. */
function reachOf(
  folder: string,
  boundaries: readonly ModuleBoundary[],
  starts: readonly string[],
  parse: Parse,
): Reach {
  const reach: Reach = { modules: new Map(), outside: new Set() };
  const seen = new Set(starts);
  const queue: [string, string][] = starts.map((file) => [file, file]);
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const [file, chain] = next;
    const fromOutside = moduleOf(boundaries, file) !== folder;
    for (const target of runTimeTargets(parse, file)) {
      const owner = moduleOf(boundaries, target);
      if (owner !== undefined && owner !== folder) {
        if (fromOutside && !reach.modules.has(owner)) reach.modules.set(owner, `${chain} -> ${target}`);
        continue;
      }
      if (seen.has(target) || isDecoder(target)) continue;
      seen.add(target);
      if (owner === undefined) reach.outside.add(target);
      queue.push([target, owner === undefined ? `${chain} -> ${target}` : target]);
    }
  }
  return reach;
}

const productionOf = (files: readonly string[]): string[] => files.map(fromSource).filter((file) => !isTest(file));

const reachOfEach = (
  boundaries: readonly ModuleBoundary[],
  files: readonly string[],
  parse: Parse,
): Map<string, Reach> =>
  new Map(
    boundaries.map((boundary) => {
      const starts = productionOf(files).filter((file) => moduleOf(boundaries, file) === boundary.folder);
      return [boundary.folder, reachOf(boundary.folder, boundaries, starts, parse)];
    }),
  );

/** Rule (1): the modules each module reaches through files of no module and does not name, and the decoder files that
 *  import a module at run time (the walk does not follow the decoder, so the decoder must reach no module). */
export function closureViolations(
  boundaries: readonly ModuleBoundary[],
  files: readonly string[],
  read?: SourceReader,
): string[] {
  const parse = parsedReader(files, read);
  const violations: string[] = [];
  for (const [folder, reach] of reachOfEach(boundaries, files, parse)) {
    const boundary = boundaries.find((candidate) => candidate.folder === folder)!;
    for (const [other, chain] of reach.modules) {
      const entry = `${other}/index.ts`;
      if (!boundary.sharedLowLevel.includes(entry) || (boundary.typeOnlyDoors ?? []).includes(entry))
        violations.push(`${folder}: reaches ${entry} at run time through ${chain}; name it in its closed list`);
    }
  }
  for (const file of productionOf(files).filter(isDecoder))
    for (const target of runTimeTargets(parse, file).filter((found) => moduleOf(boundaries, found) !== undefined))
      violations.push(`${file}: the decoder stage imports ${target} at run time; it reads no module`);
  return violations;
}

/** Rule (2): the files of no module, outside the decoder, that declare decisions and are reached at run time by two
 *  modules or more, but for `allowed`. */
export function sharedDecisionViolations(
  boundaries: readonly ModuleBoundary[],
  files: readonly string[],
  read?: SourceReader,
  allowed: Readonly<Record<string, readonly string[]>> = SHARED_DECISION_FILES,
): string[] {
  const parse = parsedReader(files, read);
  const reachedBy = new Map<string, string[]>();
  for (const [folder, reach] of reachOfEach(boundaries, files, parse))
    for (const file of reach.outside) reachedBy.set(file, [...(reachedBy.get(file) ?? []), folder]);
  return [...reachedBy]
    .filter(([, by]) => by.length >= 2)
    .map(([file, by]) => {
      const { rules, numbers } = parse(join(SOURCE_ROOT, file));
      const allowedHere = new Set(allowed[file] ?? []);
      return { file, by, rules: [...numbers, ...rules].filter((item) => !allowedHere.has(item)).sort(byCodePoint) };
    })
    .filter(({ rules }) => rules.length > 0)
    .map(
      ({ file, by, rules }) =>
        `${file}: holds ${rules.join(", ")} and is reached by ${[...by].sort(byCodePoint).join(", ")}`,
    )
    .sort(byCodePoint);
}

/** The gap between `DECODER_STAGE` and the run-time closure of `DECODER_ENTRY` without `BESIDE_DECODER`. */
export function decoderStageDrift(files: readonly string[]): string[] {
  const parse = parsedReader(files);
  const closure = new Set([DECODER_ENTRY]);
  const queue = [DECODER_ENTRY];
  for (let file = queue.pop(); file !== undefined; file = queue.pop())
    for (const target of runTimeTargets(parse, file))
      if (!closure.has(target) && !BESIDE_DECODER.includes(target)) {
        closure.add(target);
        queue.push(target);
      }
  const listed = new Set(productionOf(files).filter(isDecoder));
  return [
    ...[...closure].filter((file) => !listed.has(file)).map((file) => `${file}: reached by the decoder, not listed`),
    ...[...listed].filter((file) => !closure.has(file)).map((file) => `${file}: listed, not reached by the decoder`),
  ].sort(byCodePoint);
}
