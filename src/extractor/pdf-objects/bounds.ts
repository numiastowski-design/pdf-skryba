/** Every ceiling of the PDF object reader: the lexer's (nesting, token, name, string), the cross-reference
 *  section's (chain, tail searched, entries, field width), the streams' (decoded bytes, object-stream members,
 *  containers cached), the document's (reference hops, page-tree depth, pages) and the content stream's
 *  (operands, operators).
 *  They exist so that hostile bytes cost a bounded, linear amount of work and a named refusal, never a stack
 *  overflow, a huge allocation or a walk that never ends. Each is a starting value to calibrate: far above what
 *  real files carry and far below what an attack needs (names: ISO 32000-1 Annex C gives 127 bytes; the others
 *  are our own choice, and each says what population it was measured on, most of them none yet).
 *  NOT here: the values' meaning (each reader), the refusal type (`refusal.ts`).
 *
 *  A guard that has not been seen biting is not a guard: each of these is held by a test that fails when the guard
 *  is removed. Two needed a special hook: the object-stream members ceiling is seen in the fact that it refuses
 *  BEFORE decompressing (the test passes a decoder that fails if it is called), and the object-stream cache is a
 *  COST guard, so it is the eviction itself that is observed (`document.ts#remember`).
 *  TWO NO TEST CAN TELL APART, written rather than disguised:
 *  - `MIN_ENTRY_BYTES` (in `xref.ts`): without it, the loop runs out of bytes and refuses the same way — it is a cost
 *    guard, not a verdict;
 *  - `MAX_DOCUMENT_BYTES`: making it really bite would take 200 MB of real work in the suite. What IS tested is that
 *    every expense reaches it — the reference reading receives the budget injected into it, and the stream tests
 *    check that it charges it and that it refuses when it is exhausted.
 *  ⚠️ WHAT `MAX_DOCUMENT_BYTES` DOES NOT BOUND: it counts SOURCE bytes, not HEAP bytes. A dense array costs about
 *  48 heap bytes per source byte, so this budget does not on its own prevent a large heap — `MAX_VALUE_NODES` (per
 *  value) and `MAX_CONTENT_NODES` (per content stream) bound what is retained, and that is their reason for being. */

/** Levels of arrays and dictionaries one value may nest (the explicit stack of `parse.ts`, not the call stack). */
export const MAX_NESTING_DEPTH = 64;
/** Bytes of a number or bare-word token. */
export const MAX_TOKEN_BYTES = 64;
/** Bytes of a name once its `#xx` escapes are expanded (ISO 32000-1 Annex C). */
export const MAX_NAME_BYTES = 127;
/** Decoded bytes of a literal or hexadecimal string. */
export const MAX_STRING_BYTES = 1_048_576;

/** Sections of one `Prev` chain (ISO 32000-1 §7.5.6: one per incremental update, the newest first).
 *  Starting value to calibrate: no population measured yet. A file saved sixty-four times by a real editor is
 *  already extraordinary; a hostile file chains them to make us walk forever, and the visited-offset set
 *  already refuses a loop, so this only bounds a chain that never repeats an offset. */
export const MAX_XREF_SECTIONS = 64;

/** Bytes at the END of the file the last `startxref` is looked for in (§7.5.5 puts it there).
 *  Starting value to calibrate: twice the 1 024 bytes other readers search, because a linearized file's tail also
 *  carries `/Prev`, `/ID` and sometimes a long `%%EOF` run. No population measured yet. */
export const STARTXREF_SEARCH_BYTES = 2_048;

/** Bytes one stream may decode to (`inflateSync`'s own ceiling, so a zlib bomb costs a refusal and not memory).
 *  Starting value to calibrate: a single dense page measured 3.3 MB decompressed, and the largest structure stream
 *  measured is far below that; 64 MB matches the ceiling of the package readers, so that the readers refuse at the
 *  same scale. */
export const MAX_DECODED_STREAM_BYTES = 64_000_000;

/** Objects one object stream may hold (§7.5.7).
 *  Starting value to calibrate: no population measured yet. Real writers pack a few hundred objects per stream;
 *  this bounds the pair table a hostile `/N` can ask us to build before any member is read. */
export const MAX_OBJECT_STREAM_MEMBERS = 65_536;

/** Bytes one field of a cross-reference stream's `/W` may take (§7.5.8.2).
 *  Eight bytes already overflow what a byte offset can mean in a file we would accept. */
export const MAX_XREF_FIELD_BYTES = 8;

/** In-use entries one document's whole chain may place, all sections together.
 *  Starting value to calibrate: Annex C caps an object number at 8 388 607, which would be a 160 MB table on its own;
 *  this ceiling bounds the memory a hostile `/Size` can ask for. No population measured yet. */
export const MAX_XREF_ENTRIES = 1_048_576;

/** Hops of `N 0 R` → `M 0 R` one value may be followed through (`/Length`, `/SMask`, a colour space, an ICC
 *  profile). A real file needs one or two, and a hostile one chains them to make us walk. The set of objects being
 *  read refuses a cycle on its own. */
export const MAX_REFERENCE_HOPS = 8;

/** Levels of the page tree (§7.7.3.1). Starting value to calibrate: no population measured yet; a real writer
 *  balances the tree, so depth grows as the logarithm of the page count. */
export const MAX_PAGE_TREE_DEPTH = 64;

/** Pages one document may have. Starting value to calibrate: the largest document measured has 76 pages; this is
 *  three orders of magnitude above it and bounds the walk. */
export const MAX_PAGES = 50_000;

/** Object streams kept decompressed at once. Starting value to calibrate, measured on two populations: 244 documents
 *  with object streams read 835 distinct containers in 851 reads (4 re-inflations at worst in one document), 36 others
 *  177 containers in 180 reads. The first reads of a real document come in container order, so a FIFO of 8 re-inflates
 *  almost nothing, and a document whose objects are spread over hundreds of containers does not keep them all in
 *  memory. */
export const MAX_OBJECT_STREAM_CACHE = 8;

/** Operands one operator of a content stream may be given (§7.8.2). 64 is twice the largest any operator of the
 *  clause takes (`d0`, `sh`, `TJ` take one array), so nothing real is near it. */
export const MAX_CONTENT_OPERANDS = 64;

/** Nodes (operators AND operands) that a content stream may make us RETAIN.
 *  WHY: the operators ceiling alone does not bound memory. A million operators carrying up to 64 operands each are 64
 *  million retained values, and a stream of `1 1 1 1 1 1 cm ` repeated — a zlib bomb of a few tens of kilobytes —
 *  passes under the operator and operand ceilings while retaining hundreds of megabytes.
 *  WHY TWO MILLION: a bare operator retains three things — the `ContentOperator` object, its operands array and its string
 *  taken from the stream — of the order of 110 bytes, not the 48 of a value node (`HEAP_BYTES_PER_OPERATOR`). Two million
 *  bound the retained heap at ~160 MB in the worst mix of operators and operands; the densest page measured needs
 *  less than fifty thousand. */
export const MAX_CONTENT_NODES = 2_000_000;

/** Operators one content stream may hold.
 *  ARBITRARY THRESHOLD, chosen as a clear refusal rather than for memory (`MAX_CONTENT_NODES` bounds that): one
 *  million is about one hundred and forty-five times the densest page measured (6 907 operators). The accepted price is
 *  that a page carrying more than one million drawing operators is refused instead of being attempted.
 *  `PDF_MAX_OPERATORS_PER_PAGE` (`extractor/pdf-source.ts`) is DELIBERATELY the same number, so that the two readers refuse
 *  the same page; the two go down together or not at all. */
export const MAX_CONTENT_OPERATORS = 1_000_000;

/** Form XObject expansions ONE PAGE may make (§8.10), counted across every reader that unrolls them
 *  (`pdf-ops-ours.ts`, `pdf-glyph-source.ts`, `pdf-font-bridge.ts`).
 *  WHY: the nesting depth alone does not bound the number of calls. A form that calls the next one a hundred times is
 *  10^16 expansions at depth 8 from a few hundred bytes, each one re-reading a stream the document budget charges a
 *  handful of bytes for. Starting value to calibrate, two populations measured: 342 pages make at most 16 expansions,
 *  55 others at most 12; the ceiling is about six hundred times the first. Accepted price: a page that draws more
 *  than ten thousand forms is refused (`forms-too-many`) instead of attempted. */
export const MAX_FORM_CALLS_PER_PAGE = 10_000;

/** Entries an inline image dictionary may carry (§8.9.7, Table 93 names twelve).
 *  WHY: the whole `BI` operator counts as ONE content node, so its dictionary is bounded by nothing else. A stream of
 *  `BI /Aaaaaa 0 /Aaaaab 0 … ID x EI` — ten bytes and a new key per entry — would otherwise retain millions of Map
 *  entries while the node counter read 1. The dictionary's nodes are counted TOO, and this ceiling bounds the number of
 *  keys: sixty-four is five times the table of the clause. */
export const MAX_INLINE_IMAGE_ENTRIES = 64;

/** Filters a stream may chain (§7.4). Two suffice for any honest file (`[/ASCII85Decode /FlateDecode]`); beyond
 *  eight, it is an input trying to make the reader work — a `/Filter` of a hundred thousand names fits in half a
 *  megabyte. */
export const MAX_FILTER_CHAIN = 8;

/** Nodes (numbers, names, strings, array elements, dictionary entries) that ONE value may carry.
 *  WHY: bounding the depth does not bound the number. An object containing `[1 1 1 …]` costs about 48 heap bytes per
 *  number, so 20 MB of file would make 480 MB — and through an object stream, 64 KB compressed as much. One million
 *  nodes lets the largest real arrays through (a CID font `/W`, a `/Differences`) and caps the heap at a few tens of
 *  megabytes. Starting value to calibrate: the largest object of a real file has not been measured. */
export const MAX_VALUE_NODES = 1_000_000;

/** Bytes that ONE document may have parsed and decompressed in all — the sum of the objects read and of the streams
 *  decoded, the same stream counted at each read.
 *  WHY: every other ceiling is LOCAL. An object stream may name the same member thousands of times, each one parsed
 *  then kept apart, so the work is worth members × member size (50 000 × 100 KB = 5 GB) without the members ceiling
 *  seeing it; and a chain of 64 cross-reference sections could decompress 64 MB each. This budget is the only
 *  CUMULATIVE one, and it bounds the whole document — the reading of the cross-reference chain included: the budget
 *  is created before that reading and passed to it (`xref.ts#SpendBytes`), and a stream marked `/Type /XRef` — a type
 *  the FILE chooses, on any stream — pays too.
 *  Starting value to calibrate: four times the largest file the publisher's application accepts (50 MB), which lets
 *  through a PDF whose whole content is compressed to a quarter. */
export const MAX_DOCUMENT_BYTES = 200_000_000;

/** What a retained value node costs in heap, in bytes — the order of magnitude of a `PdfValue` and of its array
 *  slot. It counts nodes WITHIN the document budget, which is in bytes: without it, two bytes of source could retain
 *  one node, and 200 MB of budget would allow a hundred million nodes, that is gigabytes. ARBITRARY value: not
 *  measured.
 *  ⚠️ WHAT IT DOES NOT COVER: a content stream OPERATOR is not a 48-byte node (`HEAP_BYTES_PER_OPERATOR`). The node counter
 *  bills it only one, so `MAX_CONTENT_OPERATORS` bounds that expense; a single figure for the two families of nodes would be
 *  false for one of them. */
export const HEAP_BYTES_PER_NODE = 48;

/** What a content stream OPERATOR retains once tokenized: the `ContentOperator`, its operands array and its string, of the
 *  order of 110 bytes (not a 48-byte node, see `HEAP_BYTES_PER_NODE`). ARBITRARY starting value, not measured; the cache of
 *  tokenized forms prices an operator with it. */
export const HEAP_BYTES_PER_OPERATOR = 110;
