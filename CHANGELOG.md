# Changelog

All notable changes to `pdf-skryba` are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html): since 1.0.0, only a major version may break the
published surface (`pdf-skryba`, `pdf-skryba/light` and their minified twins); before 1.0, a minor version could.
The `pdf-skryba/first-party` entries are not covered (see the README). Dates are the publication dates on the npm
registry (UTC).

The package was named `skryba` from 0.1.0 to 0.6.2; `skryba` stays frozen at 0.6.2 and is deprecated
with the message « Renamed to pdf-skryba ». Before 0.1.0 the same reader was published as
`@miksumia/reader`, which the registry no longer serves; those versions are not reconstructed here.

## [4.26.0] - 2026-12-18

### Added

- Bold text keeps its mark in table cells.
- A lowered, smaller character is published with the `sub` mark: « CO₂ », « H₂O », in a paragraph and in a cell.
- A stacked fraction stays in its sentence, written on one line: « (c − a)/(b − a) ».
- A diagonal watermark drawn as letter shapes opens its page in bold when the shapes are the outlines of a TrueType font
  the document embeds; no word otherwise.

### Changed

- The running foot of a page is read apart, its pieces side by side as drawn, on every page that carries it.

### Fixed

- Text painted in the colour of the cell under it is no longer published.
- A raised call drawn glyph by glyph in a table cell moves whole; a note's number is joined to its note; a date or a
  range cut at its hyphen is joined without a space.
- A column that splits under a label two rows high is kept; rules of neighbouring tables no longer move a grid's own; a
  text highlight no longer cuts its cell; a block under a full-width title is a table like its neighbours.
- A subtitle under a list item is a paragraph; aligned « label: number » lines, an open bracket and a line of code keep
  their line ends; a running header whose size the document does not rank is never a heading.
- Typed « o » bullets removed by a list are declared as deliberate removals, and an exponent no longer gives the
  conservation source a space (« m³/an »).

### Security

- The character map of an embedded font, the outlines compared with a watermark, text highlights and partial column
  separators are read within fixed work bounds; past them, the page is published without the refinement.

## [4.25.1] - 2026-12-18

### Fixed

- A picture hidden by a solid opaque rectangle filled over it (at least 99 % of its area) is no longer published: a
  cover page painted over the footer picture of the other pages showed both.
- A small picture lying on the one that opens its table cell is no longer reported as unread: a calendar painted twice,
  the second squeezed over the first, gave a `pdf-image-unread` notice on a whole page.
- Text in an optional-content group named by a membership dictionary with a single `/OCGs` reference, no group at all, or a
  `/VE` expression is no longer dropped; a damaged group or `/OCProperties` no longer costs the page or the document.
- A picture painted in a switched-off layer is no longer published.
- Words under a fill whose clip has a curved side, or that a form with its own `/OC` paints, are no longer taken as hidden.

### Security

- An optional-content group is read once per document, however many sections and pages name it, and a membership
  dictionary of more than 1 000 members is shown unread.

## [4.25.0] - 2026-12-18

### Added

- Stat cards (a large number then a sentence, on equal filled panels in a grid of at least 2 × 2) are published as one
  table flagged `cards` (doc-ir 0.9.0), one card per cell.
- Dashed items (« - », « – ») open list items when at least two align, never a minus before a number; « ⮚ » and « · »
  are bullets; painted bullet discs are read inside table cells; a lone number before its list starts a list at that
  number.
- A framed or shaded block of at least two lines is published as a framed one-cell table, bold kept.
- Double-struck letters (ℂ 𝕌 ℤ ℕ ℝ) are kept when the font's ToUnicode and its own cmap agree on the painted glyph.
- Vector charts whose labels are drawn as glyph outlines, charts stored as one picture in their frame, and level bars
  in table cells are published as pictures; logos on rotated pages are published.
- Pictures side by side on one line are published as one row; two framed blocks side by side as a 1 × 2 table.
- Table families: shading painted by a wide stroke between rules, thin empty rows, rows lower than their font, a foot
  row past its frame, rules cut at cells; pages with `/Rotate` read upright.

### Changed

- Paragraphs: a paragraph narrower than its segment is not cut before a capital; one sentence per line when every line
  ends a sentence; a number standing left of its title stays with it; letterhead lines in capitals and short address
  lines stay one per line, with the alignment of their block.
- Headings: flat one-column regions keep bold and heading sizes; a regular subtitle under a bold title on page 1, a
  contents block repeating later headings, and a centred sentence ending with a full stop become paragraphs.
- Links: rectangles of one target are read together, so a link split by Word into overlapping rectangles stays one
  link; blanks and a closing bracket between its runs take the link.
- Cost bounds on hostile input: drawn-frame lookup on non-finite positions, shading strokes and rules per side, row
  bands, link indexes, TrueType cmap subtables, card panels per page.
- Requires doc-ir 0.9.0.

## [4.24.0] - 2026-12-17

### Added

- A picture standing alone on its line carries the alignment it has on the page (`align` on the `image` block,
  doc-ir 0.8.0): right or centre when the text area and the page agree, left otherwise; never inside a table cell, a
  list or columns. A screenshot starting at a list's text indent stays left (family « single line at the text edge »).

### Changed

- A lone line at the top of one side of a column band (a right-aligned running header), with nothing facing it and a
  white of at least 1.25 em under it, sits above the columns instead of opening one.
- A painted cut that falls between two words of one line no longer splits the page into columns.
- A table cell that encloses exactly one cell stands for it, so a highlight inside a drawn box no longer drops its
  grid.
- On a page holding a table, a column zone holding a picture is read as on a page without a table.
- Requires doc-ir 0.8.0.

## [4.23.0] - 2026-12-17

### Changed

- Lists inside table cells and bordered boxes are rebuilt like the page's: « o » items nested under « • », several
  lists in one cell, numbered clauses as an ordered list from their first number, a lone tabbed bullet as a one-item
  list, and bullets set flush with the cell's prose (family « flush cell bullets »).
- Bullets and numbers typed into the same text run as their words become a list when two or more consecutive blocks
  share one marker x, one glyph or exact numbering, and one wrap x (family « typed marker run »).
- Right-aligned roman numerals start their own item; a table-of-contents entry is never an item of an indented list;
  a lone item that repeats a list kept on the same page joins it.
- A table continued from the previous page keeps its empty leading columns and is published as a table (family
  « empty leading columns »); its first row is no longer a header when only one column label stands beside an empty
  corner.
- Forms: a one-column frame gives way to the grids drawn inside it; rows of labels with lines to write on get a blank
  column; an answer column at the foot of a frame becomes a label | blank table (family « form to fill » widened).
- Paragraphs: in a framed box a full line that ends a sentence and sits below the pitch opens a new paragraph; the
  line pitch is read beside the gap; numbered clauses (4.29, 4.15.1, (c)) after a clause end open a paragraph
  (family « numbered clauses »); a table-of-contents entry with a shortened leader is split from the next.
- A text run closes where the stroke mode changes, so fake bold no longer spreads over the rest of the line.
- Merged cells: a text highlight no longer cuts a merged cell row by row; Word's empty shading strips no longer add
  rows; a straddled column pair folds onto its painted rule.

### Documented limits

- Links follow the file's annotations only, never the paint; checkbox glyphs without a character, roman items kept
  as text after a bullet, side-by-side signature labels without lines, a bar chart with turned labels and an axis
  crossing a paragraph.

## [4.22.0] - 2026-12-17

### Changed

- A table's first row is published as a header only when the page marks it: a fill no body row has, every word bold
  (by the font or by stroked glyphs) while the body is not, a text colour the body lacks, or an empty top-left corner
  over labelled rows and columns. A continued table, a key-value table or a form no longer opens on a header row; a
  table bold throughout keeps its header (the readings abstain). A one-row table has no header.
- A sentence is no longer cut before a number, a date or a quoted word that a no-break space keeps with the word
  after it (the PDF draws that space as an ordinary one).
- Literal bullets become list items: « ➢ » is read, « o » and the dashes count when the text starts a tab after them,
  an item cut across several blocks stays one item, a lone item at the top or foot of a page is a list, a deeper
  marker opens a nested level.
- Ruled tables: outer borders of different heights still bound the table, rules win over cell fills group by group,
  and a partial vertical rule becomes a column boundary when every row it spans has a word on each side.
- A form keeps its blank fields as columns, banners aside; only its leading rows with no blank are header rows.
- Lines « Label: value » set at one left edge, regular label and bold value, each open their own paragraph.
- A running header or footer is never a list item.
- A small picture at marker height with no word after it is a block; a chart's frame bounds its labels; bars on an
  axis are drawn as a chart; an opaque white fill painted over a mark inside a figure is drawn.
- Text hidden under an opaque picture is not published; a glyph whose middle is off the page is dropped; a word
  painted twice at the same place (a shadow copy) is published once; a web or e-mail address cut at a line end is
  joined; a punctuation run between two runs of the same link takes the link.

## [4.21.0] - 2026-12-16

### Changed

- A framed box beside body text (family « framed side box ») comes out as a `columns` block, the box alone in a
  one-cell framed table, the text beside it free, instead of one two-cell table holding both.
- A cover picture loses the plain band where only the title text is laid over it (family « plain band under the
  title »); the cut picture is re-encoded as lossless PNG.
- A row of pictograms beside big numbers and their labels (family « key figures ») comes out as one SVG picture.
- A small pictogram beside a one- or two-line note (family « pictogram note ») comes out as a `columns` block,
  picture and note side by side, instead of a one-row table; a heading set apart under a picture is no longer taken
  for its caption (family « heading apart under image »).
- A one-column grid whose every row is a closed box (family « ruled list ») stays a table.
- Signature blocks — two signature lines side by side, drawn or typed as underscores, with the name, titles and
  « Date » around them (family « signature block ») — come out as one two-column table per block.
- Financial statements: a single space of 1.6 em or more is read as a tab and no longer blocks a column; a table
  region as thin as a rule is a rule, not a wall; two lines whose boxes touch are two rows; a flat bar up to 6 pt
  thick is a rule. Three statements that came out as prose now come out as tables.

- A small pictogram before the first word of a table cell comes out as an inline image at the start of that cell;
  one that cannot be placed is counted as lost. A small picture painted twice on the same box with the same pixels is
  one picture.

### Fixed

- A page drawing many thin marks that never join no longer costs time in the square of their number.

## [4.20.0] - 2026-12-16

### Added

- Tables of contents: entries that step right by level become nested bullet lists, as in the PDF ("4.3 Reporting
  Officer" a bullet, "4.3.1 Length of Service" a bullet inside it); the shallowest level stays paragraphs. Applied
  only when the left edge and the depth of the section number agree; otherwise the contents stay as they were.

## [4.19.0] - 2026-12-15

### Fixed

- Table cells: a line the PDF merely wrapped is joined to the next one (the first word of the next line would not
  have fit), so a cell reads as sentences; a list, a leading figure, a new paragraph or a size change above 1 pt
  keeps its break.
- Paragraphs: a note call touching the end of its line stays on its word as a superscript; a centred caption and a
  paragraph beside a wider caption are no longer cut in two; stacked facts of the same shape ("English: …",
  "21.5% …") are no longer run together.
- Lists: arrow bullets ("→") and hand-typed numbers ("1.", "1)") at the text's left edge make lists, keeping the
  document's numbers; a hanging-indent list is no longer read as a two-column table; contents entries never make
  lists.
- Tables: two tables side by side, each closed by its own rules, are read as two tables; a title between stacked
  tables of figures is read as a title, not as a row.
- Text a later opaque rectangle paints over (a cover's background) is not published; a chart's axis labels are no
  longer published as a stray paragraph under the chart.
- Vector figures keep their strokes' colour, width and opacity; a frame keeps its four sides.
- A heading may be 1.15 times the body text size (was 1.2): sub-headings set at 14 pt on 12 pt are headings.
- A text column beside a picture is measured against the picture's edge; the reading order beside a raised picture
  stops at the next region.
- Families added: a contents line with short leaders or none is never set right; a term, a tab and its definition
  wrapping back under the term is one paragraph.

### Changed

- `withoutFigureGrids` and `isSimpleRunMarker` added to the first-party entries.

## [4.18.0] - 2026-12-15

### Added

- Paragraphs and headings carry the alignment the page shows: `align: "center"` or `"right"`, measured on the page
  against the column or the document's body text area, by comparison and without a threshold (the gap on each side
  against the offset of the line's centre; ties stay left). A block is aligned only when every one of its lines is;
  table cells and list items keep none. Measured on the 79 PDFs of the bench: 368 blocks centred and 150 set right,
  out of 10 111.
- Four alignment families, applied before the general rule: a table-of-contents line (leader dots) is never set right;
  lines sharing a left edge are never centred; a single line on the text's left edge is never centred; rotated text
  gets no alignment. A line that sticks out of its container by 1 pt or more gets none either.

### Changed

- `withoutAlignmentInTablesAndLists` and `createAlignmentContainerReader` added to the first-party paragraph
  entries.

## [4.17.0] - 2026-12-15

### Added

- A vector figure draws its marks and its words in the order the page painted them: a chart's gridlines under its
  bars, a word a later shape covers under it (before: every fill, then every stroke, then every word).
- A vector figure draws the page's pictures it holds with their own pixels (a PNG in a `data:` URL), and the page no
  longer publishes those pictures beside it.
- Axial gradients (shading pattern type 2, functions of type 2 or 3) are read from fill patterns and drawn in a
  figure's SVG as a `linearGradient`.
- A family of figures, « shapes painted with pictures »: Word shapes whose shadows and glows are exported as pictures
  (at least two pictures each lying within 14 pt of a shape's sides, at most one other) are drawn as one figure. A word
  painted before the drawing, under it, stays text. Measured on the 193 public PDFs of the repository: one document,
  two pages.

### Fixed

- A fill whose colour is in a space this reader does not convert no longer inherits the previous colour of the
  graphics state (Word shapes came out black); a figure draws it light grey.
- A glyph cut by its clip is judged by its ink, up to the top of its font's `/FontBBox`, not by its em box: a word a
  page's clip hides by 0.6 pt is no longer kept.

## [4.16.2] - 2026-12-14

### Fixed

- A Flate picture written with a PNG predictor (`/DecodeParms << /Predictor 10-15 >>`) is read again when its rows are
  the picture's own (`/Colors`, `/Columns` and `/BitsPerComponent` agree with the image): such pictures, clipped on
  the page, were lost (six charts of a 20-picture report). Other row shapes are still refused.

### Changed

- The test suite no longer builds PDFs with `@cantoo/pdf-lib`, which leaves the development dependencies: the 113
  documents its tests built are frozen under `fixtures/pdf-built/` (listed in `fixtures/PUBLIC.tsv`), and the
  decryption tests read the encryption dictionary with this reader's own object reader.

## [4.16.1] - 2026-12-14

### Fixed

- A curve's chords are cut for fills only, from curves with all their operands, and shared (frozen) by every call of
  a form: a form drawn many times no longer multiplies them.
- Curved fills over a figure are grouped once, under the page's work bound; past it, only that figure is refused.
- A light label keeps its colour only inside a drawn shape (a ring's hole and a slice's empty corner are outside); a
  dark one keeps it everywhere.
- A frame of 3 to 6 times its chart's ink no longer bounds the figure when it holds a paragraph (three lines that are
  not labels, or two lines of prose): the paragraph stays text.
- A sentence cut into runs a hundredth of a point apart in height is still read as one line.
- A row of equal rounded boxes holding words is read box by box, not taken for bars.

## [4.16.0] - 2026-12-14

### Changed

- A vector chart drawn with curves is published as one SVG picture: pie charts (rings and exploded slices too),
  point markers, a line on a scale, rounded bars, a diagram of rounded boxes. Each is a family with dated specimens;
  a logo or a watermark drawn in curves is still no figure.
- A filled shape with a hole keeps its hole (even-odd rule read).
- A chart's label keeps its own fill colour in the picture (white labels on a slice).
- Charts side by side in their own frames, and the boxes of a diagram, are read one after the other in the
  picture's alternative text, no longer line by line across them.

## [4.15.0] - 2026-12-14

### Changed

- A contents line's run of leader dots becomes one « … » before its page number, so a long line no longer wraps.
- A framed box beside the text (a « Note » box) is read as a column of its own, no longer interleaved with the
  text beside it (family « framed side box »).
- A one-line bold text under an image whose face matches body lines elsewhere on the page is a heading, not the
  image's caption (family « heading under an image »).
- A Word footnote number spaced from its note by one space stays on its note's line (family « Word-spaced note
  number »); table cells keep the general rule.
- An image painted twice on the same box is published once.
- A word hyphenated at the foot of a column read as a one-row table joins its end at the head of the next cell.
- A lone larger heading line no longer extends a column line; a single line beside an image that crosses its
  middle is read after the image.

## [4.14.0] - 2026-12-13

### Changed

- A fill-in form keeps its blank answer column all the way to the page: the family's table carries
  `keepsBlankColumns: true`, which `doc-ir` 0.7.0 (now required) reads before dropping empty columns.
- A list item whose capitals run-in label continues on the next line is no longer cut in two.
- A stencil mask coded with `CCITTFaxDecode` is read (it was counted unread, cause `mask`).
- Shorter README: same sections, titles and code.

## [4.13.0] - 2026-12-13

### Added

- Case families (`src/tables/families/`): named layouts, each born from a real page, decided before the general table
  rules, every specimen replayed by a test. Family 1, « fill-in form »: a ruled grid whose labels fill one column and whose
  other column (at least a quarter of the width) is blank stays a table, its blank column kept, instead of being published
  as flat paragraphs. Over the 58 PDFs of the application's bench, three pages change, all forms of that shape.

## [4.12.1] - 2026-12-13

### Fixed

- A bullet under a list item whose marker is glued to its text (« - que … : » then « ◼ Contrat … ») opens an item of its
  own instead of being joined to the line above. Over the 65 PDFs of the fixtures, one page changes.

## [4.12.0] - 2026-12-12

### Fixed

- A glyph written in the Wingdings font is read as the character it draws (`doc-ir` 0.6.0, `wingdingsFontText`, the
  table of ISO/IEC JTC1/SC2/WG2 N4384), never as the letter its code stands for: Word's square and round bullets
  came out as « n » and « l ». The square bullet ◼ now opens a bulleted list like the other bullets.

## [4.11.0] - 2026-12-12

### Added

- `copyPdfPages(bytes, pages, { withoutPictures: true })` (`pdf-skryba/pages`): every image XObject of the copy is a
  1×1 stencil mask that paints nothing, so the copied page keeps its text and its drawing and loses the text its pictures
  hold. Inline images and logos drawn with paths are kept.

## [4.10.3] - 2026-12-12

### Fixed

- The conservation source (`conservationSource.runs`) carries the runs with the spaces the reader repaired: a word set
  with letter spacing (« p e ut », « L I V R E T ») reaches a conservation check whole, as it is published. Until now
  the check read it spaced, and a glued-word repair built on it put the spaces back on the published page. The letters
  are unchanged (a run is respaced only when both readings hold the same letters).

### Changed

- The preparation of the runs (respacing, link spans, rotated lines) has its own file. No output changes (0 pages on
  134 reference PDFs).

## [4.10.2] - 2026-12-12

### Fixed

- A word set with letter spacing no longer comes out with spaces inside it (« p e ut êtr e » reads « peut être »):
  within a line, two pieces of one size are one word below 0.1 em of white, and a word whose letters are spaced as
  evenly as its neighbours' words are not is joined again, in the page flow and in table cells.
- A list item that opens with a label set smaller than its text is no longer cut after its first line.
- A page's own number is no longer published as a heading on a page whose body is smaller than it.
- An ordinal suffix raised just past the end of its line (« 10 » then « th ») goes back onto its number instead of
  becoming a line of its own.
- A turned letter is never taken for a drop cap.
- A baseline holding more than 10 000 glyphs is no longer scanned once per run (a hostile page could stall the
  reader), and a lowercase test on a line opening with a long blank runs in linear time.

### Changed

- The reader's own decisions moved further into its modules (page walk of the table detector, page images). No output
  changes from these moves.
- One judgement of « painted » serves both the shelter of white text and the visible marks: white text on a fill that
  is not painted (opacity 0, outside its clip) is no longer kept as sheltered. No page of the 120 reference PDFs holds
  such a case.

## [4.10.1] - 2026-12-11

### Fixed

- A table whose shaded header cells are taller than three times their text is no longer published as a chart picture:
  a fill that lies on the lines of a detected table is the table's own ink when it holds a text (a shaded cell) or is
  no thicker than a rule (a border drawn as a fill). Since 4.10.0 such a table, with the title above it, came out as
  an SVG and its words only in the alternative text.
- A wide gap in the middle of a sentence no longer cuts the paragraph.

### Changed

- The reader is split into modules with one entry each (tables, superscripts, columns, paragraphs, lists, headings,
  page furniture, reading order, image anchoring, figures, cut words, links, page plan), held by a test. No output
  changes (0 pages on 120 reference PDFs).
- Written limit: a narrow table cell may keep one line break too many.

## [4.10.0] - 2026-12-10

### Changed

- The layout reads only the page's geometry, style and grid: nothing a PDF declares (`/Artifact` marks, tags) decides
  what is published any more. A figure's labels are found by their geometry.
- A zone of text that is not a column of prose is read as a table from the coordinates of its text, rows and columns,
  with its rules when it has some; a document read as an article keeps its columns and no rows. A table without rules
  that we cut into rows is published as paragraphs, in reading order.
- A vector chart whose labels and ink agree is published as one SVG picture, stopped at its frame; inside a chart's
  frame every text belongs to the chart.

### Fixed

- Tables drawn by Word: the edges of cell shading are no longer columns nor rows; a text underline no longer cuts a cell
  into two rows, nor its two ends outvote the borders; rules win over the line backgrounds they frame; nested header
  borders are one table; an unpainted band merges nothing; a header row set above the first rule, or a row under the
  last one, joins its table; tables shaded every other row, with no vertical rule, are read as tables. A pile of
  shaded lines, one column wide, is no table.
- Lists and paragraphs: aligned lines that each open on a mark of the same kind are two items; a numbered line that
  stops short goes on in its item; a bullet at the head of a line ends a wrap; a word cut without a hyphen is joined
  again when geometry and document agree; a gap much wider than the line spacing opens a paragraph.
- A raised lowercase letter opening a note is a superscript, like a number. White text is sheltered by a fill when the
  middle of the letter lies on it. A stroke laid on the edge of its clip stays visible.
- Columns: a line of text above two columns stops their line instead of removing it; two pieces of one word stay in one
  column; a white piece glues nothing; a side holding only marks is no column; a cut that only passes between two words
  is none.

### Security

- Bounds against a hostile page, none of which changes the output of 120 real documents: fill points kept per page
  (40 000) and per document; banded tables (5 000 fills), underlines (10 000 lines), coordinate tables (64 column gaps)
  abstain past their bounds; a figure's picture holds at most 2 000 paths and 20 000 points, an ink group 500 labels,
  and a page compares at most one region's pairs of marks; the neighbour searches use sorted windows; no extent is
  computed by spreading a page-sized list as arguments (a `RangeError` at 200 000 texts).

## [4.9.1] - 2026-12-07

### Security

- A picture our reader encodes itself (cut by its clip, or read from its pixels) is encoded once per window, whatever
  the number of placements, and charged to a budget per document (the same 200 MB ceiling as the bytes it inflates).
  Past it, the picture is reported lost as `too-large`, never encoded. Since 4.8.0 a page placing one large picture
  thousands of times under a clip encoded it each time. A small picture drawn inside a line is bounded the same way.

## [4.9.0] - 2026-12-07

### Fixed

- A page whose lines end a hair apart (justified text) keeps its gutters under a byline or a photo. The search for big
  whites reopened one copy of every white at each edge of the page; past 1 000 copies it gave up and the page lost every
  big white. It now keeps one white per height, the widest.
- A narrow run of dates or numbers left of a text (under 40 pt) is no longer made a column by measuring it from a word
  further down the page: each date stays on the line of its title.

## [4.8.0] - 2026-12-07

### Changed

- A picture is placed and published as the page shows it: cut to its clip. A logo drawn in the middle of a transparent
  sheet takes its place in its row instead of falling under the text the sheet overlapped; a photo cropped by its page
  is published cropped, never with the part its author hid. A clip taking 1 pt or less from every edge cuts nothing; a
  turned picture keeps its pixels whole. A cropped picture is re-encoded as a PNG.

## [4.7.0] - 2026-12-07

### Fixed

- A page in columns whose lines sit a hair apart from one column to the next (under 0.5 pt) is read column by column
  again, no longer in rows across its columns. Since 4.3.0 a « line joint » built from the end of a right column back
  to the start of a left one barred every gutter. The joints are gone: a written space blocks a column where it
  stands, and the texts on either side of a gutter must stand half an em apart. The seam of two pictures side by side
  stays a gutter however narrow.

### Changed

- A contents list with a white between its titles and its page numbers, and no space written, is published as one
  table row per entry, each title facing its number, like the other contents lists.

## [4.6.0] - 2026-12-07

### Changed

- Text wholly outside the finished page drawn by crop marks is not published: the ends of a neighbour page's column
  peeking into the bleed. The marks must stand in all four corners, two corners agreeing on each edge; a page without
  them is read as before. The dropped text is a deliberate removal, not counted lost.

## [4.5.0] - 2026-12-07

### Changed

- An image's caption, rule rewritten: the lines right under the image that keep one face and one spacing, standing
  further from the text after them than from each other, and differing from it in font, size, bold, italic or spacing.
  A caption may be wider than its image; an image kept in its cell, or within one column, carries its caption too.
  Known gap: a bold heading right under a page-top logo is taken as its caption.
- A note call raised beside a caption line stays with it; a line that carries on the text just above it is no caption.

### Fixed

- Widening a caption line to its neighbours no longer grows in cubic time on a page set one glyph per run.

## [4.4.0] - 2026-12-06

### Added

- Big vertical whites are columns where no full-width white opens one: a sidebar beside an article, the article's
  gutters under its title.
- Column zones as a tree: a line that holds others cuts the page first (a sidebar read whole, then the article); a
  gutter that steps is one cut. The title over some columns spans them; a block beside them spans their rows.
- An image of a zone of columns is placed by the share of each column it covers: one column touched, it stays in its
  cell; more than half of two columns or more, a row of its own with one cell across them; more than half of one column
  and a spill into another, it leaves the table, under it, with its caption.
- An image's caption: the lines right under it, each within its width, in a face apart from the body (another size,
  another font, bold or italic).
- A drop cap opens a paragraph. « Demi » font names are bold.

### Changed

- A column line ends under the last thing beside it, not only at a white across the whole page; a big white that covers
  the pieces of a broken gutter replaces them.

### Fixed

- A soft hyphen the document writes inside a line is dropped instead of being published as a visible hyphen; at the
  end of a line it is the hyphen of a cut word. Table cells keep theirs (written limit).

## [4.3.0] - 2026-12-06

### Changed

- A table of contents read as two columns (titles | page numbers) is published as one table row per entry, each title
  facing its number, instead of one row whose right cell piled every number. Two readings must agree: page numbers
  only between the first and the last entry, each facing a title line, and numbers that never go down. What stands
  above the first entry (running header, title, logo) comes before the table, what stands below the last one after it.
  Indentation of sub-entries is not published: Confluence drops it inside a table cell. A contents list whose title and
  number are one stretched space apart has no column and stays one line per entry, its number with it.

### Fixed

- A column line no longer runs between two words of one line (the line joints): a paragraph whose word spaces happen
  to align from one line to the next is no longer cut into two cells.
- A line opened by a painted bullet (a small round dot drawn before its first word, not in the text) opens a new
  paragraph: two items of a narrow column are no longer joined as one wrapped sentence. No list is made from it.

## [4.2.0] - 2026-12-06

### Added

- Page columns: a page is cut into column zones from what is visible on it (vertical lines no text crosses, bounded by
  what they meet), and each zone is read as one row of cells, top to bottom, its pictures in the cell of their centre.
  A borderless table of contents or table is read in columns.
- A zone cell that holds a published picture and no text is still a cell: a list beside a picture comes out side by
  side, no longer the picture alone at the end of the page. A zone of pictures with no text is one row of pictures, at
  its height.

### Fixed

- Nothing the reader does not see makes a table line: strokes and fills are cut to the clip in force (a clipping path,
  a form XObject's `/BBox`, ISO 32000-1 §8.5.4, §8.10.1), a stroke or fill at opacity 0 draws none, and a glyph wholly
  outside a clipping path is hidden. Colour on colour is still counted.
- A fill that covers the whole sheet, edge to edge, is the page's background: its sides no longer make one table of the
  whole page (a Canva document lost its headings and its paragraphs to it).

### Known limits

- A list number set apart from its first word by a gap can be glued to it (« 1.Confirmer ») where the page was read as
  a table cell before.

## [4.1.1] - 2026-12-05

### Fixed

- A form XObject's `/BBox` now hides only the WORDS drawn outside it; its strokes and fills are read whole again, as in
  4.0.3. Cutting them to the window removed the whole-page tables of a Canva document whose cells joined its short lines
  into sentences: it came out with one paragraph per line. On the 133 PDF of our fixtures, the CAD document still loses
  its 17 hidden words; the Canva document is read as in 4.0.3.

## [4.1.0] - 2026-12-05

### Fixed

- What a form XObject draws outside its `/BBox` is no longer read (ISO 32000-1 §8.10.1): a page that places a whole
  drawing and shows one window of it published the hidden words (a CAD title block: DRAWN, CHECKED, TITLE…) and built
  false tables from the hidden strokes. A glyph wholly outside the window is hidden (`clip`), one partly inside is kept;
  a stroke is cut to the window, a flat fill wholly outside it is dropped; nested forms intersect their windows. On the
  133 PDF of our fixtures: one document loses 17 hidden words and no visible one, one Canva document keeps every word
  and loses its false whole-page tables (the page border crossed its form's window).

## [4.0.3] - 2026-12-03

### Changed

- About twice as fast to read a PDF, output identical: the rule that drops a glyph drawn twice a hair apart (fake bold,
  double strike) files glyphs under nested number keys (character, size, column, row) instead of a string built at every
  lookup, and skips a character or size never filed. On 38 documents it fell from about 53 % of the reading time to 3 %;
  the cells compared, the thresholds and the bounds against hostile files are unchanged.

## [4.0.2] - 2026-12-03

### Fixed

- `openPdfPageCopier().sizeOf` counts each piece of the copy as it is made and keeps none: measuring an encrypted
  batch no longer holds every decrypted stream at once (up to the reader's whole byte budget) before the sum.

## [4.0.1] - 2026-12-03

### Fixed

- `copyPdfPages` numbers a reference by its object number alone, as the reader resolves it: `7 0 R` … `7 9999 R`
  are one object, copied once (a hostile file of a few hundred KB made one object copied ten thousand times).
- `openPdfPageCopier().sizeOf` does the copy's own work (same reads, same refusals, the reader's whole byte budget),
  its pieces counted and never joined: the size is exact for every file, encrypted or truncated, and a size measured
  refuses wherever its copy would. No parsed document is kept between calls.

## [4.0.0] - 2026-12-03

### Removed

- The `PageTextReader` and `PageText` types (`pdf-skryba/light`): no AI in this reader; the port lives with
  `pdf-vizyr`. Needs `doc-ir` 0.5.0.

### Changed

- A scan is refused as `SCANNED_PDF` (was `SCANNED_PDF_NEEDS_AI_OCR`, renamed in `doc-ir` 0.5.0). Comments and README no
  longer speak of an AI reading: the pages door is what a caller that reads some pages another way builds on.

### Added

- `openPdfPageCopier` (the `pages` entry): one PDF opened once, `sizeOf(pages)` the length a copy of those pages
  would have, without writing it nor reading a stream (exact for an unencrypted file, never below it for an encrypted
  one), and `copy(pages)`, each copy opened afresh with the reader's whole byte budget.

### Fixed

- `copyPdfPages` writes a reference to an object the file does not have as `null` in place (ISO 32000-1 §7.3.10),
  instead of making an object for it. The objects copied are now among those the file has, which the reader already
  bounds; a hostile file naming millions of missing objects ran the copy out of memory. Each object is written in one
  chunk (three for a stream) instead of at least three.

## [3.1.1] - 2026-12-03

### Fixed

- `copyPdfPages` (the `pages` entry) copies in linear time. Its queue of objects was emptied with `Array.shift`,
  quadratic in the objects met: a page naming 200 000 references took 53 s, a hostile file could hold the reading
  for minutes.

## [3.1.0] - 2026-12-02

### Changed

- `jpeg-skryba` `^0.5.0`. A JPEG picture drawn smaller than its own size is now libjpeg-turbo's scaled decode (its
  reduced inverse DCTs, at 1/2, 1/4 or 1/8 of the picture, then the nearest sample to the size asked for), where it
  was the full-size picture sampled: more faithful, in less time. Its bytes change; a picture at its own size, the
  text and the structure do not.

### Fixed

- The AI reading library is named `pdf-vizyr` (npm refused `pdf-vision`, too close to an existing name): the README and
  the comments that named it say so.

## [3.0.0] - 2026-12-02

### Changed (breaking)

- No AI reading in this package any more: `extractPdf(bytes, options?)` takes no `PageTextReader`, and the options
  `canUseOcr`, `shouldReadAllPages` and `languages` are gone. A page with no text layer is counted and published as
  it is; a scan is refused (`SCANNED_PDF_NEEDS_AI_OCR`) unless `shouldReturnScansAsImages`. Reading scanned pages with
  a model is the new `pdf-vision` library.
- `@cantoo/pdf-lib` is no longer a dependency (it sliced the batches of the AI reading, with none of this reader's
  bounds).

### Added

- `pdf-skryba/pages`: what a reader of scanned pages builds on — `readPdfPages`, `planPdfReading`,
  `composePdfReading`, and `copyPdfPages`, our own writer of some pages as a PDF of their own, decrypted, through this
  reader's bounds (the copy of all pages of nine fixtures renders pixel-identical with PDFium).

## [2.2.0] - 2026-12-02

The published surface and the output are unchanged.

### Changed

- The colour conversion of a JPEG's components (grey and YCbCr to RGB, YCCK to CMYK) is `jpeg-skryba`'s
  (`^0.4.0`), no longer a copy of libjpeg's tables in this package: the same conversion, every pixel unchanged.
  A grey, YCbCr or RGB JPEG is decoded straight to RGB, each row converted as it is decoded: the buffer of
  components is no longer held beside the pixels.
  The notice of the Independent JPEG Group's software leaves `THIRD-PARTY.md` with the tables; `jpeg-skryba` carries
  it.

## [2.1.1] - 2026-12-02

### Security

- The JPEG decoder is `jpeg-skryba` 0.3.0: a progressive JPEG whose scans would walk more than 8 times its
  coefficients is refused before it is decoded (hundreds of tiny refinement scans cost seconds of CPU before). Such a
  picture is counted unreadable, like any other the decoder refuses.

### Fixed

- The links of the versions published as `skryba`, withdrawn from npm on 2026-12-02: the 0.6.x versions point to
  their source snapshot in the repository; the older ones have none.

## [2.1.0] - 2026-12-02

The published surface (`pdf-skryba`, `pdf-skryba/light`, their types) is unchanged. What changes is the output: the
pixels of JPEG pictures, which JPEGs are read, and the reading order or grouping of some lines.

### Changed

- JPEG pictures are decoded by our own decoder, rendered like libjpeg-turbo: its accurate integer inverse DCT, its
  fancy upsampling (4:2:2, 4:2:0, 4:4:0) and its YCbCr → RGB and YCCK → CMYK conversion. On the repository's 95 JPEGs
  and on built layouts, the components and the RGB are libjpeg-turbo's, byte for byte. The pixels of a JPEG picture
  therefore differ from 2.0.0's.
- The decoder is the `jpeg-skryba` package, a new dependency (`^0.2.0`, MIT), installed beside this one, not bundled.
- A JPEG whose format the decoder does not read (arithmetic-coded, lossless or hierarchical frames, 12-bit samples,
  more than four components) is read from its frame header: it is neither published as it is nor decoded, and the
  existing `pdf-image-unread` notice counts it with cause `codec`. A malformed stream of a format the decoder reads is
  still found by decoding: cause `bytes`.
- Text set on a circle (a badge's ring, one tilted letter per run) is read as one horizontal line, when the letters'
  places fall on one circle and their tilts follow its tangent. Otherwise nothing changes.
- A small block of two lines or more set beside a bigger one, on the band of its lines, is read right after the
  bigger block instead of between its words. Not on a page read in columns or as a table, nor for text set beside a
  picture.
- Two consecutive heading lines of one block (one size, one weight, on a common left edge, right edge or centre) are
  one heading, their lines joined by a line break, instead of two headings.

### Added

- `pdf-skryba/first-party/reader` (not covered by Semantic Versioning): the page plan given to `onPagePlan` carries
  each picture with the text read beside it (`asides`).

### Removed

- The vendored jpeg-js decoder. The decoder above answers alone, with no fallback; what it refuses is counted as an
  unread picture.

### Fixed

- README: the scanned-page port receives `{ bytes, mimeType }`, not the bytes; the versioning sentence states
  Semantic Versioning for a 2.x package; three code examples fixed. A test now type-checks every code example of the
  README against the public entries and runs the complete one.

## [2.0.0] - 2026-11-30

Moves to `doc-ir` 0.4.0, whose types state facts of the document and name no consumer. Every change below breaks the
published surface; no deprecated alias is kept.

### Changed (breaking)

- Dependency `doc-ir`: `^0.2.0` → `^0.4.0`.
- `PageLanguage` (`pdf-skryba/light`, `ExtractOptions.pageLanguage`): `"fr" | "en"` → `string`, a BCP 47 language tag
  (RFC 5646). It is folded by its primary subtag, case ignored: French labels and the French hyphenation table for
  `fr` (`fr-FR`, `fr_CA`…), English for any other tag. `"fr"` and `"en"` give the same output as before.
- `VisionPort` → `PageTextReader`, `VisionResult` → `PageText` (`pdf-skryba/light`). The port's method
  `analyzeDocument(doc, opts?)` → `readPages(pdf, opts?)`: same arguments, one `{ text, confidence }` per page.
  `extractPdf(bytes, vision, options?)` keeps its signature and takes a `PageTextReader`.
- `PageText` has no `altSummary` nor `structuredTables`: the reader never read them.
- The representation re-exported by `pdf-skryba/light` (`IRBlock`, `ImageRef`, `Inline`…) follows `doc-ir` 0.4.0:
  `ImageRef.payloadRef` is removed; a `columns` block has no `layout` field (and `ColumnsLayout` is gone); a chart
  drawing is written in the words of ECMA-376 (`plot`, `barDirection`, `grouping`) instead of `type`; `Inline.href` is
  an external href as the file declares it, or `#<name>`. This reader writes none of these fields, so its output is
  unchanged.

### Unchanged

- Links: a link annotation keeps its href only for `http`, `https` and `mailto`, any case; any other scheme (`drive:`,
  `#…`, `javascript:`…) gives no link and keeps the words.

## [1.0.2] - 2026-11-29

### Fixed

- A form XObject drawn many times is read once per document into what each reader acts on, and each call walks only
  what adds to its output: 350 000 operators that add nothing, drawn 1 000 times, took 52 s and now take 0.2 s. The
  font walk is fixed likewise (32 s to 0.2 s at 9 999 calls). The output is identical.
- An object whose read fails is parsed once per document, its refusal remembered, and the bytes the failed parse read
  are charged once to the document's budget; a page drawing it 200 times no longer reparses it (12 s to 0.1 s).
- A parser bound tripped inside one image (its decode parameters, colour space, mask) skips that image, counted by the
  existing `pdf-image-unread` notice; tripped inside an XObject's own dictionary, before its kind is known, it skips
  that object, counted by `pdf-part-unread`. Inline images, and every other place, still refuse the document.
- An object read while the decryptor is being built that needs the decryptor itself is refused for security
  (`encrypt-reentrant`) instead of being read without decryption. What the key is derived from — the trailer `/ID`
  and the `/Encrypt` dictionary's string values, direct or indirect — is read without decryption, as ISO 32000-1
  §7.6.1 says; any other object the build reads is decrypted when read for itself.

### Added

- The refusal reason `encrypt-reentrant`, a refusal for security.

## [1.0.1] - 2026-11-29

### Fixed

- A page that paints more than 100 000 glyphs kept no text at all (above 1 000 000 the whole document was refused); it
  now keeps the text of its first 100 000 glyphs and carries the existing `pdf-text-unread` notice with reason
  `limit`. No glyph past the bound is decoded.
- Work that a hostile page could make quadratic is now bounded or near-linear, with the same output on real pages:
  the tie components of the reading order, the images of a table cell, the most frequent line start of a band, and
  the drop-cap search (above 1 000 candidates in one call — 55 at most measured on 197 real PDFs — no drop cap is
  lifted or seated).
- The glued-word repair no longer throws on an empty source-word key; such a token is left as is.
- Images inside a footnote, a section or a tab are now registered like the others (no such block reaches the
  published output today).
- One rule decides « bold from the font » (the name says bold, black or heavy, or the declared weight does); the
  narrower second rule, called by nothing in production, is removed.

### Removed

- `MAX_SHOWN_GLYPHS_PER_PAGE` and the refusal reason `glyphs-too-many`: the glyph cut above makes them unreachable.

## [1.0.0] - 2026-11-29

The first stable version. Every published name now follows one vocabulary: functions are verbs, booleans start
with `is`, `has`, `can` or `should`, and no name is abbreviated. Nothing changes in what the reader publishes: the
pages of 197 reference PDFs are byte-identical to 0.10.2.

### Changed (breaking)

- `pdf-skryba/light`: `noWorse` → `isGluedRepairNoWorse`, `joinNoWorse` → `isParagraphJoinNoWorse`.
- `ExtractOptions`: `ocr` → `canUseOcr`, `scanAsImages` → `shouldReturnScansAsImages`, `readAll` →
  `shouldReadAllPages`.
- The result of `extractPdf`: `doc` → `document`, `docFacts` → `documentFacts`; in `PdfDocumentFacts`, `tagged` →
  `isTagged`, `linearized` → `isLinearized`, `form` → `hasForm`.
- `pdf-skryba/first-party` (not covered by Semantic Versioning, listed for the record): `chunk` → `splitIntoChunks`,
  `PUBLISHED_SCHEME` → `PUBLISHED_LINK_SCHEME_PATTERN`, `ReferenceCycle` → `ReferenceTextRun` (its fields `artifact`,
  `rotated`, `hidden`, `note`, `middle` → `isArtifact`, `isRotated`, `isHidden`, `isInNote`, `verticalCentre`),
  `PdfConservationSource.letters` → `letterReading`, and the property names of the objects the reader entry returns
  (`PdfReference.objectNumber`/`generationNumber`, `dictionary`, `visibleBox`, `operator`/`operands`…).
- About 200 names inside the reader, reachable from no entry, take the same vocabulary.

### Removed

- `PdfTextRun.dir`, always `"ltr"` and read by nothing.
- `MAX_STATE_DEPTH`: it was the same bound as `GRAPHICS_STATE_MAX_DEPTH` (256), which stays.

### Other

- The column evidence value `"chars"` (`extractPdfPages` option `columns`) is now `"characters"`.
- `PathBuilder`'s members are truly private (`#private` in the published declaration).
- The type check covers the development scripts under `tools/`.

## [0.10.2] - 2026-11-28

### Fixed

- A Type 1 font program that names an encoding inherited from `Object.prototype` (`/Encoding toString def`) now
  abstains instead of throwing, which lost the glyphs of that font.
- A content-stream operator named `toString`, `__proto__`, `constructor` or `valueOf` is no longer mapped to an
  operator whose name is not a string.

### Changed

- The whole reader was cleaned for readability, with no change of behaviour: the published type declarations are
  byte-identical to 0.10.1, and what 197 reference PDFs publish is byte-identical too.
- Two property tests found failing by the weekly ×100 fuzz were wrong, not the reader: the test writer no longer
  writes a cross-reference stream with no subsection (ISO 32000-1 §7.5.4), and the decryption property accepts the
  security refusal a damaged image may raise, as designed.

## [0.10.1] - 2026-11-28

### Changed

- No change to the published code. The tests that read only public documents are back in this repository, and
  the development dependencies are at their latest (TypeScript 7 checks the types beside TypeScript 6).

## [0.10.0] - 2026-11-24

### Added

- A `pdf-part-unread` notice (`doc-ir` 0.2.0) names the pages where an object could not be read
  and the page was published without it: its kind was in the damaged bytes, so it may have been a
  picture or a block of text. It is never counted as a lost picture.
- `detectPdfTableGrids` on the first-party reader entry.
- Fuzz property tests, lots 0 to 8, in the repository: the content-stream tokenizer, values, stream
  filters, fonts, the cross-reference table, then the whole document damaged outside its text,
  encrypted, and updated incrementally.

### Changed

- `doc-ir` moves to `^0.2.0`.
- One damaged part that carries no text no longer refuses the whole document: the document
  information, an outline item, an image, a link annotation. That part is left out and the read
  goes on, with the same words.
- A refusal for security still refuses the whole document, never only the part: a bound of the
  reader that bit, such as the work budget. A stream that decodes past the reader's ceiling is now
  refused with its own reason, `stream-too-large`, instead of `stream-decode`.
- Comments and test titles are in English.

### Fixed

- The images of an encrypted file drawn with CCITT fax compression are decrypted before they are
  decoded, like the other images. They were lost.
- After an AI reading, a `table-withheld` notice is kept: only the two loss notices were composed
  again, and the others were dropped.
- The abbreviation `/LZW` of a stream filter is served like `LZWDecode`, and a chain ending in `/Fl`
  or `/LZW` keeps its predictor.
- Every control character is removed from the text of a glyph, not only a glyph made of them.

## [0.9.1] - 2026-11-23

### Fixed

- Faster on long pages: the size test of a drop cap reads a column's smallest line once, instead of
  scanning every line for each short run.
- Less memory: the plan of each page is kept only when a caller asks for it (`onPagePlan`).
- The search for figures set aside skips a page that holds no picture.
- No change to what a document reads as: the published output is the same as 0.9.0.

## [0.9.0] - 2026-11-20

### Changed

- `doc-ir` becomes a dependency taken from the npm registry (`^0.1.0`): the base both readers share
  — the representation a read document comes back in, and the measure that says no word was lost —
  now installs as its own package instead of shipping inside this one.
- Licence: MIT (was AGPL-3.0-or-later up to 0.8.0). The versions already published keep their
  licence. `THIRD-PARTY.md` now carries every third-party notice the bundle owes: the hyphenation
  patterns, the Adobe glyph list and font metrics, the DeviceCMYK conversion, and the text of the
  Apache License 2.0.
- The type declarations of the package's own modules moved inside the archive, from
  `dist/types/packages/doc-read/src/…` to `dist/types/packages/reader/src/…`. The `exports` map
  follows, so the four entries resolve as before; only a deep import of a declaration file sees it.
- The declarations of the layout modules and of the byte gate that only this reader uses moved too,
  from `dist/types/packages/doc-ir/src/…` and `dist/types/packages/doc-gate/src/…` to
  `dist/types/packages/reader/src/…`. What stays under `dist/types/packages/doc-ir/` is what both
  readers share. The four entries resolve as before.

## [0.8.0] - 2026-11-17

### Added

- `require("pdf-skryba")` works from CommonJS on the announced Node.js versions: every entry is
  served under the `default` condition of `exports`. It is the same ES module; no CommonJS build is
  added.
- This changelog ships in the package.

### Changed

- The package announces Node.js 24 or later (`engines`), instead of 20: these are the versions its
  checks run on. npm warns on an older Node and still installs.

### Fixed

- The type declarations name their files with an extension (`./pdf.js`). A project compiled with
  `moduleResolution` set to `node16` or `nodenext` resolved none of the package's internal type
  imports, so every type of the package became `any`.

## [0.7.0] - 2026-11-17

### Changed

- Renamed from `skryba` to `pdf-skryba`.
- The package ships readable code: `dist/index.js` is the default entry, with its source map, and
  the same code minified is available as `pdf-skryba/min` and `pdf-skryba/light/min`.
- A page whose text could not be read never counts as a scanned page, and a file none of whose
  pages gave text is refused (`EXTRACT_FAILED`) instead of being published empty.
- A font that cannot be read publishes no stand-in letters: its words are missing, and said so.

### Added

- A `pdf-text-unread` notice names the pages published without their text, and those where a font
  could not be read (reason `font`). Text a viewer would not show raises none.

## [0.6.2] - 2026-11-16

Published as `skryba`.

### Fixed

- The published type declarations no longer import a package that is not published, so they
  resolve.

## [0.6.1] - 2026-11-14

Published as `skryba`.

### Changed

- `repository` points to the public source repository, and the licence section says the
  Corresponding Source is published there. No code change.

## [0.6.0] - 2026-11-13

Published as `skryba`.

### Changed

- **Breaking for deep type imports**: the declaration files moved from `dist/types/src/` to
  `dist/types/packages/doc-read/src/`. The declared entries are not affected.
- The reader's code changed since 0.5.0; those changes are not itemised here.

## [0.5.0] - 2026-11-11

Published as `skryba`.

### Changed

- A catalogue page laid out in two columns is read column by column. `BandLayout` gains the values
  `items` and `item-cells`; `item-cells` is the default.

## [0.4.0] - 2026-11-10

Published as `skryba`.

### Added

- The `bands` option, with the `rows` layout as its default.
- The `color` and `background` fields.

## [0.3.1] - 2026-11-10

Published as `skryba`.

### Changed

- Hyphenation: a paragraph that ends on a cut word and the next one, starting in lower case, become
  one paragraph; the hyphen stays when both halves are words of the document; the hyphenation table
  is the one of the document's language, where it was English unless the caller named a language.

## [0.3.0] - 2026-11-09

Published as `skryba`.

### Changed

- **Breaking**: the package reads PDF only. The readers of Word, PowerPoint, Excel and Google
  formats moved to the new package [`docs-scribe`](https://www.npmjs.com/package/docs-scribe).
- **Breaking**: `conservationOfRender`, `ConservationSource` and `StructureSets` left the main
  entry. The check is published by the light entry (`skryba/light`, now `pdf-skryba/light`): it
  takes the published text block by block and returns edits in block coordinates, instead of
  writing a page's markup.
- The ceilings shaped by one destination left the reader: the caller sets its own limits.

A version 0.2.0 was prepared and never published.

## [0.1.3] - 2026-11-07

Published as `skryba`.

### Changed

- README and package description corrected to match the code. Documentation only.

## [0.1.2] - 2026-11-07

Published as `skryba`.

### Changed

- Built from the most recent source of the day, so that `latest` carries it. What it changes
  against 0.1.0 is not itemised here.

## [0.1.1] - 2026-11-07

Published as `skryba`.

### Changed

- The first version published from continuous integration. It was built from a source tree two
  days older than the one of 0.1.0; its exact difference from 0.1.0 is not established.

## [0.1.0] - 2026-11-07

Published as `skryba`.

### Added

- First release under the name `skryba`.

The registry also lists `0.0.0-stage` for each name, a placeholder npm creates for staged
publishing. It is not a release.

[3.1.1]: https://www.npmjs.com/package/pdf-skryba/v/3.1.1
[3.1.0]: https://www.npmjs.com/package/pdf-skryba/v/3.1.0
[3.0.0]: https://www.npmjs.com/package/pdf-skryba/v/3.0.0
[2.2.0]: https://www.npmjs.com/package/pdf-skryba/v/2.2.0
[2.1.1]: https://www.npmjs.com/package/pdf-skryba/v/2.1.1
[2.1.0]: https://www.npmjs.com/package/pdf-skryba/v/2.1.0
[2.0.0]: https://www.npmjs.com/package/pdf-skryba/v/2.0.0
[1.0.2]: https://www.npmjs.com/package/pdf-skryba/v/1.0.2
[1.0.1]: https://www.npmjs.com/package/pdf-skryba/v/1.0.1
[1.0.0]: https://www.npmjs.com/package/pdf-skryba/v/1.0.0
[0.10.2]: https://www.npmjs.com/package/pdf-skryba/v/0.10.2
[0.10.1]: https://www.npmjs.com/package/pdf-skryba/v/0.10.1
[0.10.0]: https://www.npmjs.com/package/pdf-skryba/v/0.10.0
[0.9.1]: https://www.npmjs.com/package/pdf-skryba/v/0.9.1
[0.9.0]: https://www.npmjs.com/package/pdf-skryba/v/0.9.0
[0.8.0]: https://www.npmjs.com/package/pdf-skryba/v/0.8.0
[0.7.0]: https://www.npmjs.com/package/pdf-skryba/v/0.7.0
[0.6.2]: https://github.com/numiastowski-design/pdf-skryba/tree/50bb28e
[0.6.1]: https://github.com/numiastowski-design/pdf-skryba/tree/78dda50
[0.6.0]: https://github.com/numiastowski-design/pdf-skryba/tree/aa52669
