# pdf-skryba

Reads a PDF into a structured document, and checks that no word was lost.
The PDF reader of [Miksumia Publisher](https://marketplace.atlassian.com/apps/2647582831/miksumia-publisher-for-confluence).

## Install

```sh
npm install pdf-skryba
```

ES modules, Node.js 24 or later, types included; `require` works too.

## A complete example

```ts
// read.ts: node read.js report.pdf
import { readFileSync } from "node:fs";
import { extractPdf } from "pdf-skryba";
import type { ReaderError } from "pdf-skryba/light";

const path = process.argv[2];
if (path === undefined) throw new Error("usage: node read.js <file.pdf>");

// A refusal is told by its name: that holds whichever entry, and whichever copy of the package, threw it.
const isRefusal = (error: unknown): error is ReaderError => error instanceof Error && error.name === "ReaderError";

try {
  const { document, pageCount, notices } = await extractPdf(new Uint8Array(readFileSync(path)));
  console.log(`pages: ${pageCount}`);
  const [pages] = document.blocks;
  if (pages?.kind === "tabs") console.log(`blocks on page 1: ${pages.tabs[0]?.blocks.length ?? 0}`);
  console.log(`notices: ${notices?.length ?? 0}`);
} catch (error) {
  if (!isRefusal(error)) throw error;
  console.error(`refused: ${error.code}`);
  process.exitCode = 1;
}
```

## Read a PDF

```js
import { readFileSync } from "node:fs";
import { extractPdf } from "pdf-skryba";

const bytes = new Uint8Array(readFileSync("report.pdf"));
const { document, pageCount, notices } = await extractPdf(bytes);

pageCount; // 12
const [pages] = document.blocks;
pages.kind; // "tabs" — one tab per page
if (pages.kind === "tabs") pages.tabs[0]; // its blocks: headings, paragraphs, lists, tables, images
notices; // every part it could not read, each with a named reason
```

## Scanned pages

A page with no text is counted (`scannedPages`); a full scan is refused (`SCANNED_PDF`).
To read scans, see [pdf-vizyr](https://www.npmjs.com/package/pdf-vizyr).

```js
// Hand back the page pictures instead of refusing a full scan:
await extractPdf(bytes, { shouldReturnScansAsImages: true });
```

## Your own ceilings

No ceiling by default but the reader's own safety bounds, which you can only lower.

```js
await extractPdf(bytes, {
  limits: { pageLimit: 50, tableRows: 200, tableCols: 20 },
});
```

## Refusals carry a code

A refusal is an `Error` named `ReaderError`; its type comes from `pdf-skryba/light`.

```ts
import type { ReaderError } from "pdf-skryba/light";

const isRefusal = (error: unknown): error is ReaderError => error instanceof Error && error.name === "ReaderError";

try {
  await extractPdf(bytes);
} catch (error) {
  if (isRefusal(error)) {
    error.code; // "SCANNED_PDF", "FILE_UNSAFE", "EXTRACT_FAILED"…
    error.pageCount; // what it knew before refusing
  }
}
```

## Check what you published

Hand `pdf-skryba/light` the text you published, block by block: it names what was lost, invented, glued or split.

```js
import { textConservation } from "pdf-skryba/light";

const { conservationSource } = await extractPdf(bytes);
const verdict = textConservation(conservationSource.runs, { blocks: myPublishedTexts });

verdict.decision; // "ok" | "lost" | "glued" | "abstain"
verdict.lostLetters; // how many, and
verdict.lostPassages; // where: each passage, with the page it came from
verdict.pages; // the pages concerned
```

## Principles

- **One page, one tab.**
- **It abstains instead of inventing**: an unidentified glyph publishes nothing.
- **Silence is never an answer**: every ceiling hit and unread part comes back as a `notice`.
- **Unreadable is not scanned**: a file with no readable text is refused (`EXTRACT_FAILED`).
- **It can check itself** (`pdf-skryba/light`).
- **Deterministic.** Same bytes, same document.
- **Every input is hostile**: each bound refuses with a named reason.
- **It talks to nobody.** No network, no filesystem, no credentials, no AI.

## Prior work

Side Liu, Jiangpeng Liu, Jinwen Xin, Guojun Peng and Jiang Ming, **"Beyond the Editing Canvas:
Evidence Divergence in OOXML-to-LLM Ingestion"**, arXiv:2608.25880 — <https://arxiv.org/abs/2608.25880>.
Its lesson: the extraction path, not the model, decides what a language model sees.

## API

- `pdf-skryba` — `extractPdf(bytes, options?)`, `detectLanguage`, and their types.
- `pdf-skryba/light` — loads no reader: `textConservation`, `lostWords`, `placeLostPassages`, `gluedWordEdits`,
  `cutParagraphEdits`, `isGluedRepairNoWorse`, `isParagraphJoinNoWorse`, `wordKeysOf`, `conservationKey`,
  `ReaderError`, `MAX_PAYLOAD_BYTES`, and the document types (`IRDoc`, `IRBlock`, `TableData`, `PageLanguage`…).
- `pdf-skryba/pages` — `readPdfPages`, `planPdfReading`, `composePdfReading`, `copyPdfPages`, `openPdfPageCopier`.
- `pdf-skryba/min` and `pdf-skryba/light/min` — the same code, minified.

## Publisher-only entries

`pdf-skryba/first-party/*` serves the publisher's own app: **not a public API**, outside Semantic Versioning.

## Versioning

[Semantic Versioning](https://semver.org); each release in `CHANGELOG.md`.

## Contributing and security

`CONTRIBUTING.md` and `SECURITY.md` in the [repository](https://github.com/numiastowski-design/pdf-skryba).
Author: Miksumia.

## Licence

MIT from 0.9.0 (AGPL-3.0-or-later up to 0.8.0). Third-party notices: `THIRD-PARTY.md`. Test documents keep their own
licences (`fixtures/**/SOURCES.md`). Source of each release: <https://github.com/numiastowski-design/pdf-skryba>.
