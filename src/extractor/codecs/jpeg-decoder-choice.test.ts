/** The choice of JPEG decoder for the raw components: the vendored decoder while the switch is off (the default); with
 *  it on, our baseline decoder, and the vendored one for what ours hands back. Our decoder is replaced by a recording
 *  stand-in here, so the test sees which decoder answered. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { JpegNotHandledError } from "./jpeg/errors";
import { decodeJpegComponents, setJpegRendering, setOwnJpegDecoder } from "./jpeg-decoder-choice";
import { decodeRaw } from "./vendor/jpeg-js-decoder.cjs";

type Behaviour = "decode" | "not-handled" | "bug";
const ours = vi.hoisted((): { behaviour: Behaviour; calls: number } => ({ behaviour: "decode", calls: 0 }));

vi.mock("./jpeg/decode-baseline", async (importOriginal) => {
  const original = await importOriginal<typeof import("./jpeg/decode-baseline")>();
  return {
    ...original,
    decodeBaselineJpeg: (data: Uint8Array, options: Parameters<typeof original.decodeBaselineJpeg>[1]) => {
      ours.calls += 1;
      if (ours.behaviour === "not-handled") throw new JpegNotHandledError("progressive");
      if (ours.behaviour === "bug") throw new TypeError("a fault of ours");
      return { ...original.decodeBaselineJpeg(data, options), marked: "ours" };
    },
  };
});

const JPEG = new Uint8Array(readFileSync(join(__dirname, "../../../fixtures/jpeg/ours-420-64x48.jpg")));

afterEach(() => {
  setOwnJpegDecoder(false);
  setJpegRendering({});
  ours.behaviour = "decode";
  ours.calls = 0;
});

describe("the choice of JPEG decoder", () => {
  it("🔴 is OURS by default, rendered like libjpeg (01/12/2026, the owner's « ok » after the parity proof)", async () => {
    // The module's state at load, read in a fresh copy: the tests below change it.
    vi.resetModules();
    const fresh = await import("./jpeg-decoder-choice");
    expect(fresh.isOwnJpegDecoderEnabled()).toBe(true);
    expect(fresh.jpegRendering()).toEqual({ idct: "islow", upsampling: "fancy", colour: "libjpeg" });
  });

  it("is the vendored decoder when the switch is off", () => {
    setOwnJpegDecoder(false);
    const raw = decodeJpegComponents(JPEG, {});
    expect(ours.calls).toBe(0);
    expect(Buffer.from(raw.data).equals(Buffer.from(decodeRaw(JPEG, {}).data))).toBe(true);
  });

  it("is ours when the switch is on", () => {
    setOwnJpegDecoder(true);
    const raw = decodeJpegComponents(JPEG, {});
    expect([ours.calls, (raw as unknown as { marked?: string }).marked]).toEqual([1, "ours"]);
  });

  it("hands what ours does not take to the vendored decoder", () => {
    setOwnJpegDecoder(true);
    ours.behaviour = "not-handled";
    const raw = decodeJpegComponents(JPEG, {});
    expect(ours.calls).toBe(1);
    expect(Buffer.from(raw.data).equals(Buffer.from(decodeRaw(JPEG, {}).data))).toBe(true);
  });

  it("lets a fault of ours through instead of hiding it behind the vendored decoder", () => {
    setOwnJpegDecoder(true);
    ours.behaviour = "bug";
    expect(() => decodeJpegComponents(JPEG, {})).toThrow(TypeError);
  });
});
