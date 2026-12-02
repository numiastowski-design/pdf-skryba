/** A JPEG's format read from its frame header alone (`jpeg-skryba`'s `readJpegFrame` and `findJpegFormatRefusal`),
 *  without decoding: what the copy of a JPEG as it is and the cause of an unread picture decide on
 *  (`pdf-image-refusal.ts`). On every JPEG of the repository (all decoded, `decode.fixtures.test.ts`) the header gives
 *  no refusal. That the header agrees with the decoder's own refusals on built frames is held by `jpeg-skryba`. */
import { findJpegFormatRefusal, readJpegFrame } from "jpeg-skryba";
import { describe, expect, it } from "vitest";

import { repositoryJpegs } from "./repo-jpegs.test.support";

describe("the format of a JPEG of the repository, from its frame header", () => {
  it("finds no format refusal on any JPEG of the repository", () => {
    const refused = repositoryJpegs()
      .map(([name, jpeg]) => [name, readJpegFrame(jpeg)] as const)
      .filter(([, frame]) => frame === undefined || findJpegFormatRefusal(frame) !== undefined);
    expect(refused).toEqual([]);
  });
});
