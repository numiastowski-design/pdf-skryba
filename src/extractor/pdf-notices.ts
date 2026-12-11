/** THE NOTICES OF WHAT A PDF READING COULD NOT PUBLISH, composed from what the reading counted: the images lost
 *  (`pdf-image-unread`), the pages whose text could not be built (`pdf-text-unread`, one per closed reason), the objects
 *  that could not be read (`pdf-part-unread`). Decides the folding: page order, ranges of pages, the caps of a notice,
 *  and that a page another reading replaced lost nothing. Moved from `./pdf.ts` on 11/12/2026 (counter-review: the
 *  wiring of the PDF path composed them).
 *  NOT here: what was lost (`./pdf-image-loss.ts`, `./pdf.ts`, the reader), nor the composition of the document's
 *  notices (`./pdf-reading.ts`, which calls these). */
import type { DocumentNotice, PdfTextUnreadReason, PictureRefusal } from "doc-ir";
import { MAX_NOTICE_IMAGE_PLACES, MAX_NOTICE_PAGE_RANGES } from "doc-ir/internal";

import type { ImageLoss } from "./pdf-image-loss";

/** ONE `pdf-image-unread` notice for the images lost on the pages kept as digital, or none. `replaced`: the pages whose
 *  digital blocks another reading replaced: their images were never to be published, so their losses are not losses. */
export function pdfImageUnreadNotices(
  lossByPage: ReadonlyMap<number, ImageLoss>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  let slow = 0;
  let unreadable = 0;
  const places: { page: number; id: string; why: PictureRefusal }[] = [];
  for (const [pageIndex, loss] of lossByPage) {
    if (replaced.has(pageIndex)) continue;
    slow += loss.slow;
    unreadable += loss.unreadable;
    for (const place of loss.places) places.push({ page: pageIndex + 1, id: place.id, why: place.why });
  }
  // Page order, always: the map is keyed by page but filled in the order the pages were read, and a notice that moves
  // from one run to the next would be a difference with no cause (determinism).
  places.sort((left, right) => left.page - right.page);
  if (slow + unreadable === 0) return undefined;
  return [
    {
      kind: "pdf-image-unread",
      slow,
      unreadable,
      places: places.slice(0, MAX_NOTICE_IMAGE_PLACES),
      more: Math.max(0, places.length - MAX_NOTICE_IMAGE_PLACES),
    },
  ];
}

/** The closed reasons, in the order their notices are listed: a fixed order, so two runs give the same list. */
const TEXT_UNREAD_REASONS: readonly PdfTextUnreadReason[] = ["limit", "unsupported", "damaged", "unexpected", "font"];

/** Pages (0-based, sorted) folded into 1-based inclusive ranges. */
const pageRangesOf = (sorted: readonly number[]): { from: number; to: number }[] => {
  const ranges: { from: number; to: number }[] = [];
  for (const pageIndex of sorted) {
    const last = ranges.at(-1);
    if (last !== undefined && last.to === pageIndex) last.to = pageIndex + 1;
    else ranges.push({ from: pageIndex + 1, to: pageIndex + 1 });
  }
  return ranges;
};

/** One `pdf-text-unread` notice per reason for the pages whose glyphs could not be built, or none. `replaced`: the pages
 *  another reading replaced — their text is on the page after all, so they are not losses (as `pdfImageUnreadNotices`). */
export function pdfTextUnreadNotices(
  unreadByPage: ReadonlyMap<number, PdfTextUnreadReason>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  const notices: DocumentNotice[] = [];
  for (const reason of TEXT_UNREAD_REASONS) {
    const pages = [...unreadByPage]
      .filter(([pageIndex, why]) => why === reason && !replaced.has(pageIndex))
      .map(([pageIndex]) => pageIndex);
    if (pages.length === 0) continue;
    const ranges = pageRangesOf([...pages].sort((left, right) => left - right));
    const kept = ranges.slice(0, MAX_NOTICE_PAGE_RANGES);
    const shown = kept.reduce((sum, range) => sum + range.to - range.from + 1, 0);
    notices.push({ kind: "pdf-text-unread", reason, count: pages.length, pages: kept, more: pages.length - shown });
  }
  return notices.length > 0 ? notices : undefined;
}

/** ONE `pdf-part-unread` notice for the XObjects that could not be read, or none: `count` the objects, `pages` their
 *  pages folded into ranges counted from 1, at most `MAX_NOTICE_PAGE_RANGES`, as `pdfTextUnreadNotices`. `replaced`: the
 *  pages another reading replaced lost nothing of their own. */
export function pdfPartUnreadNotices(
  unreadByPage: ReadonlyMap<number, number>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  const kept = [...unreadByPage].filter(([pageIndex, count]) => count > 0 && !replaced.has(pageIndex));
  if (kept.length === 0) return undefined;
  const pages = kept.map(([pageIndex]) => pageIndex).sort((left, right) => left - right);
  const ranges = pageRangesOf(pages).slice(0, MAX_NOTICE_PAGE_RANGES);
  const shown = ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0);
  const count = kept.reduce((sum, [, objects]) => sum + objects, 0);
  return [{ kind: "pdf-part-unread", count, pages: ranges, more: pages.length - shown }];
}
