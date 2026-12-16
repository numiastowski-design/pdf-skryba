/** `isAddressCutAcrossLines`: a web address or an e-mail address the layout broke across two lines is joined with no
 *  space (`./cut-address.ts`). Lines measured on 12-orn p10 and p30 (16/12/2026): margin 540. */
import { describe, expect, it } from "vitest";

import { isAddressCutAcrossLines } from "./cut-address";

const URL_LINE = "(https://www.javacoeapp.lrc.gov.on.ca/geonetwork/srv/en/main.home?uuid=c7c7202d-";
const upper = (text: string, right = 530.8) => ({ text, right });
const lower = (text: string, firstWordWidth = 175.5) => ({ text, firstWordWidth });

describe("isAddressCutAcrossLines", () => {
  it("12-orn p10: an address ending on its own hyphen goes on with the next line's first word", () => {
    // FAILS WITH (16/12/2026): Error: Cannot find module './cut-address' (published « uuid=c7c7202d- 942d-… »)
    expect(isAddressCutAcrossLines(upper(URL_LINE), lower("942d-47dc-bb15-259eb71f2551)."), 540)).toBe(true);
    // After other words on its line (12-orn p30 « GO-ITS 29 Ontario Road Network (https://…/go-its-29- »).
    const after = upper("GO-ITS 29 Ontario Road Network (https://www.ontario.ca/government/go-its-29-", 534.5);
    expect(isAddressCutAcrossLines(after, lower("ontario-road-network)", 114.8), 540)).toBe(true);
  });

  it("12-orn p30: an address longer than its line, cut between two characters, goes on with the next line", () => {
    const whole = upper("(https://www.javacoeapp.lrc.gov.on.ca/geonetwork/srv/en/main.home?uuid=290b", 537);
    expect(isAddressCutAcrossLines(whole, lower("fd40-0c8b-46d0-9a6c-0c648d096515)", 201.7), 540)).toBe(true);
    expect(
      isAddressCutAcrossLines(upper("SPAC.DGSGCHHubinfo-HCMSBHubinfo.PSPC@tpsgc", 537), lower("-pwgsc.gc.ca", 60), 540),
    ).toBe(true);
  });

  it("10-lpc p19: an address alone on its line that ENDS on its sentence's full stop keeps its space", () => {
    // The line « https://www.gov.uk/government/publications/cyber-essentials-scheme-overview. » ends 1.3 pt before
    // the margin, and « Suppliers » opens the next sentence. FAILS WITH (16/12/2026): expected true to be false
    const alone = upper("https://www.gov.uk/government/publications/cyber-essentials-scheme-overview.", 521.8);
    expect(isAddressCutAcrossLines(alone, lower("Suppliers shall hold", 49.4), 523.2)).toBe(false);
    expect(isAddressCutAcrossLines(upper("(https://example.org/a)", 521.8), lower("Then", 49.4), 523.2)).toBe(false);
  });

  it("an address ending its line WITHOUT a hyphen, after other words, keeps its space: the next word starts there", () => {
    const sentence = upper("Read the record at https://www.example.org/record", 537);
    expect(isAddressCutAcrossLines(sentence, lower("and the guide.", 30), 540)).toBe(false);
    expect(isAddressCutAcrossLines(sentence, lower("2024-report", 60), 540)).toBe(false);
  });

  it("the next line's first word would have fit after the address: the break is the author's, the space stays", () => {
    expect(isAddressCutAcrossLines(upper(URL_LINE, 400), lower("942d-47dc", 60), 540)).toBe(false);
  });

  it("no address, a blank at the line's end, a next line opening on a blank or a bracket: the space stays", () => {
    expect(isAddressCutAcrossLines(upper("A well-"), lower("known case"), 540)).toBe(false);
    expect(isAddressCutAcrossLines(upper(`${URL_LINE} `), lower("942d"), 540)).toBe(false);
    expect(isAddressCutAcrossLines(upper(URL_LINE), lower(" 942d"), 540)).toBe(false);
    expect(isAddressCutAcrossLines(upper(URL_LINE), lower("(942d"), 540)).toBe(false);
    // Without the first word's width (no glyphs), the geometry cannot be read: abstain.
    expect(isAddressCutAcrossLines(upper(URL_LINE), lower("942d-47dc", 0), 540)).toBe(false);
  });
});
