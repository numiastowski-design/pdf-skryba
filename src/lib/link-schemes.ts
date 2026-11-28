/** The URI schemes an external link may keep when it is published: http, https and mailto. Any other scheme
 *  (javascript:, file:, tel:…) can run code or reach the reader's machine, so its words stay plain text.
 *  One definition, shared by the link annotation reader (`extractor/pdf-links.ts`) and the publisher's application. */
export const PUBLISHED_SCHEME = /^(?:https?|mailto):/i;
