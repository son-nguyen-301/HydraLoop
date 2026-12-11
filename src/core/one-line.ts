// Makes any text one line: the fold the log line uses (D-041), shared so a
// never-rule from config and a log message fold the same way. Not exported
// from the core.

/** A run of line breaks: CR, LF, VT, FF, U+0085, U+2028 and U+2029. */
const LINE_BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/

/** True for a control character other than a tab: U+0000 to U+001F and U+007F to U+009F. */
function isControl(code: number): boolean {
  return (code < 0x20 && code !== 0x09) || (code >= 0x7f && code <= 0x9f)
}

/** The text with each control character but a tab made a space, so ESC cannot move the cursor. */
function blankControls(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    out += isControl(text.charCodeAt(i)) ? ' ' : text[i]
  }
  return out
}

/**
 * The text as one line. A run of line breaks and the spaces around it become one space, any
 * other control character but a tab becomes a space, and the text is trimmed. Linear time: no
 * regex backtracks over a run of spaces.
 */
export function oneLine(text: string): string {
  return text
    .split(LINE_BREAKS)
    .map((part) => blankControls(part).trim())
    .filter((part) => part !== '')
    .join(' ')
}
