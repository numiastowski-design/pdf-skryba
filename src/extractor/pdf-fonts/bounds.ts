/** The ceilings of the font layer: how many codes a `/ToUnicode` CMap may map, how long the text of one code may be,
 *  how many advances a `/W` may place and how many table entries a document may keep. They exist so that a hostile
 *  font costs a bounded amount of work and a named refusal, never a huge allocation.
 *  NOT here: the reading itself (`./to-unicode.ts`, `./widths.ts`), the refusal type (`../pdf-objects/refusal.ts`). */

/** Codes one `/ToUnicode` CMap may map. A 2-byte CMap cannot name more (65 536 codes), and §9.7.6.2 allows at
 *  most four bytes per code — but a four-byte CMap that mapped everything would be 4 billion entries, which is
 *  what this ceiling refuses. */
export const MAX_TOUNICODE_ENTRIES = 65_536;

/** UTF-16 units the text of ONE code may take. Starting value to calibrate: the longest real destination is a
 *  ligature or a decomposed accent, two to four units; eight is four times the longest destination measured (2). */
export const MAX_TOUNICODE_UNITS = 8;

/** Advances that a CID font's `/W` may place, the WHOLE array taken together (§9.7.4.3).
 *  A CID fits on two bytes, so a font cannot have more than 65 536; this budget makes the COST independent of the
 *  file size: `0 65535 500` fits in fourteen bytes and places 65 536 advances, as many times as it is repeated. */
export const MAX_CID_WIDTH_ENTRIES = 65_536;

/** Bytes that a CMap WORD may take (`begincmap`, `beginbfrange`, `endcmap`, a number).
 *  WHY: without it, a CMap that decompresses to 64 MB without a single white space, `<` or `[` makes ONE 64 MB copy
 *  and ONE 64 MB latin1 string, only to be compared with "beginbfchar".
 *  ARBITRARY threshold: sixty-four bytes, the same figure as the lexer's and the content stream's; the longest word of
 *  the clause is seventeen (`endcodespacerange`). */
export const MAX_CMAP_TOKEN_BYTES = 64;

/** Entries of `/ToUnicode` and CID `/W` tables a whole DOCUMENT may keep, all its fonts taken together.
 *  WHY: each table is capped at 65 536 entries and shared between fonts naming the same object, but two distinct
 *  objects are two tables, so a hundred fonts with a sixty-byte CMap each would keep about six and a half million
 *  entries (hundreds of megabytes) for a few kilobytes of file.
 *  Starting value to calibrate, two populations measured: 80 files keep at most 202 755 entries in all, 251 others at
 *  most 1 628, none refused. The ceiling is five times the first and six hundred times the second; at 30 to 55 bytes
 *  an entry in a `Map`, it holds about 30 to 100 MB. Accepted price: a document that keeps more than a million entries
 *  is refused (`font-tables-too-many`) instead of attempted. */
export const MAX_FONT_TABLE_ENTRIES_PER_DOCUMENT = 1_000_000;

/** Codes that a `/ToUnicode` CMap may place, ALL its `bfrange` and `bfchar` taken together.
 *  The per-range ceiling does not bound the number of ranges, and `<0000> <FFFF> <0041>` fits in twenty bytes. Four
 *  times the number of codes that a CMap can name lets any honest redefinition through. */
export const MAX_TOUNICODE_PLACED = 4 * MAX_TOUNICODE_ENTRIES;

/** Bytes of a Type 1 font program's CLEARTEXT portion that we read, looking for its built-in `/Encoding`
 *  (`./type1-encoding.ts`). The reading stops at `eexec` — where the encrypted portion starts and where we never go —
 *  so this ceiling only matters for a program that has NO `eexec` at all, honest or hostile: without it, such a file
 *  would be scanned whole, however large.
 *  Starting value to calibrate, measured on three real Type 1 subsets: `eexec` sits at 893, 975 and 1 011 bytes. A
 *  custom encoding that named all 256 codes would take about 4 600 bytes of `dup <code> /<name> put` lines plus its
 *  header. The ceiling is therefore about three times the largest honest cleartext portion we can construct, and
 *  sixteen times those measured. */
export const TYPE1_CLEARTEXT_LIMIT = 16_384;
