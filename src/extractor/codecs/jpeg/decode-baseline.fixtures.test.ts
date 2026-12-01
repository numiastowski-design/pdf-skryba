/** Parity with the vendored decoder on the repository's own JPEGs: `fixtures/jpeg/*.jpg` and every DCT image of the
 *  PDFs in `fixtures/pdf/` (page XObjects, and those of their forms), sequential and progressive (5 of the 70 are
 *  progressive, 01/12/2026). For each, our decoder gives the vendored `decodeRaw` bytes and flags at the native size and
 *  at half size, or both refuse it. None is handed back (`JpegNotHandledError`): every picture here is one our decoder
 *  takes. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { openPdfObjects } from "../../pdf-objects/document";
import type { PdfDictionary } from "../../pdf-objects/objects";
import { decodeRaw } from "../vendor/jpeg-js-decoder.cjs";
import { decodeBaselineJpeg } from "./decode-baseline";
import { JpegNotHandledError } from "./errors";

const FIXTURES = join(__dirname, "../../../../fixtures");
const LIMITS = { maxResolutionInMP: 25, maxMemoryUsageInMB: 256 };

/** The DCT streams of a PDF's pages, forms followed to depth 3, each stream once. */
function dctStreamsOf(file: string): Uint8Array[] {
  const doc = openPdfObjects(new Uint8Array(readFileSync(file)));
  const seen = new Set<number>();
  const found: Uint8Array[] = [];
  const visit = (resources: PdfDictionary | undefined, depth: number): void => {
    const xobjects = doc.resolveDictionary(resources?.get("XObject"));
    if (xobjects === undefined || depth > 3) return;
    for (const [, value] of xobjects) {
      const stream = doc.resolve(value);
      if (stream?.kind !== "stream" || seen.has(stream.start)) continue;
      seen.add(stream.start);
      const subtype = doc.resolve(stream.dictionary.get("Subtype"));
      if (subtype?.kind === "name" && subtype.value === "Form")
        visit(doc.resolveDictionary(stream.dictionary.get("Resources")), depth + 1);
      else if (doc.readImageStream(stream).imageFilter === "DCTDecode") found.push(doc.readImageStream(stream).data);
    }
  };
  for (const page of doc.readPages()) visit(page.resources, 0);
  return found;
}

function allJpegs(): [string, Uint8Array][] {
  const jpegs: [string, Uint8Array][] = readdirSync(join(FIXTURES, "jpeg"))
    .filter((name) => name.endsWith(".jpg"))
    .map((name) => [name, new Uint8Array(readFileSync(join(FIXTURES, "jpeg", name)))]);
  for (const name of readdirSync(join(FIXTURES, "pdf")).filter((entry) => entry.endsWith(".pdf"))) {
    let streams: Uint8Array[] = [];
    try {
      streams = dctStreamsOf(join(FIXTURES, "pdf", name));
    } catch {
      continue; // a document the object reader refuses (encrypted without a password): no picture to compare
    }
    streams.forEach((stream, index) => jpegs.push([`${name}#${index}`, stream]));
  }
  return jpegs;
}

type Outcome = { readonly summary: string; readonly data: Uint8Array } | { readonly error: unknown };

function attempt(
  decode: () => {
    width: number;
    height: number;
    numComponents: number;
    ycck: boolean;
    transform: boolean;
    data: Uint8Array;
  },
): Outcome {
  try {
    const raw = decode();
    return { summary: `${raw.width}x${raw.height}x${raw.numComponents} ${raw.ycck} ${raw.transform}`, data: raw.data };
  } catch (error) {
    return { error };
  }
}

/** "identical", "both refuse", "handed back", or a description of the difference. */
function compare(jpeg: Uint8Array): string {
  const native = attempt(() => decodeRaw(jpeg, LIMITS));
  const sizes: { width?: number; height?: number }[] = [{}];
  if ("summary" in native) {
    const [width, height] = native.summary.split(/[x ]/).map(Number);
    sizes.push({ width: Math.max(1, width! >> 1), height: Math.max(1, height! >> 1) });
  }
  for (const size of sizes) {
    const reference = attempt(() => decodeRaw(jpeg, { ...LIMITS, ...size }));
    const ours = attempt(() => decodeBaselineJpeg(jpeg, { ...LIMITS, ...size }));
    if ("error" in ours && ours.error instanceof JpegNotHandledError) return "handed back";
    if ("error" in ours && "error" in reference) return "both refuse";
    if (!("summary" in ours) || !("summary" in reference)) return `one refuses at ${JSON.stringify(size)}`;
    if (ours.summary !== reference.summary) return `${ours.summary} != ${reference.summary}`;
    if (!Buffer.from(ours.data).equals(Buffer.from(reference.data))) return `bytes differ at ${JSON.stringify(size)}`;
  }
  return "identical";
}

describe("our baseline decoder on the repository's JPEGs", () => {
  const jpegs = allJpegs();

  it("has pictures to compare (an empty population would prove nothing)", () => {
    expect(jpegs.length).toBeGreaterThanOrEqual(6);
  });

  it("gives the vendored decoder's bytes on each, or refuses it as the vendored decoder does", () => {
    const verdicts = jpegs.map(([name, jpeg]) => [name, compare(jpeg)] as const);
    const wrong = verdicts.filter(([, verdict]) => !["identical", "both refuse"].includes(verdict));
    expect(wrong).toEqual([]);
    expect(verdicts.filter(([, verdict]) => verdict === "identical").length).toBeGreaterThanOrEqual(70);
  }, 120_000);
});
