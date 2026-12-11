/** The URI schemes an external link may keep when it is published: http, https and mailto. A link whose
 *  target is not a web page or a mail address is not one a published page vouches for (`javascript:` runs a script,
 *  `file:` points at the reader's own disk), so the words of any other scheme stay plain text. */
export const PUBLISHED_LINK_SCHEME_PATTERN = /^(?:https?|mailto):/i;
