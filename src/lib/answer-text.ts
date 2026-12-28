/**
 * Cleanup for streamed answers, kept pure so it can be tested without a model.
 *
 * A small model opens half its answers with "Certainly!" or "Sure, here's how…"
 * even when the system prompt asks it not to, and closes them with "Let me know
 * if you need anything else!". Both are noise in a chat transcript whose first
 * line should be the answer, so they are removed here — before rendering for the
 * opener, at the end for the sign-off.
 */

const OPENERS = [
  'certainly', 'of course', 'absolutely', 'no problem', 'great question',
  'good question', 'happy to help', 'sure thing', 'sure', 'okay', 'alright', 'got it',
];

const OPENER = new RegExp(
  `^(?:${OPENERS.map(word => word.replaceAll(' ', '\\s+')).join('|')})\\s*[,!.:;—–-]+\\s*`,
  'i',
);

const capitalise = (text: string) => text.replace(/^([a-z])/, letter => letter.toUpperCase());

/**
 * Text to render for the stream so far. While the leading word could still turn
 * into an opener ("Sur" → "Sure,") nothing is returned, so a dropped opener never
 * flashes on screen first.
 */
export function answerHead(raw: string, done = false): string {
  const lead = raw.replace(/^\s+/, '');
  const opener = lead.match(OPENER);
  if (opener) return capitalise(lead.slice(opener[0].length).replace(/^\s+/, ''));
  const lower = lead.toLowerCase();
  // "Certainly" alone is still holding: the punctuation that makes it an opener is one
  // packet away, and painting it first is exactly the flash this avoids.
  if (!done && OPENERS.some(word => word.startsWith(lower))) return '';
  return lead;
}

const SIGN_OFF = /\n{0,2}(?:i hope (?:this|that) helps|hope (?:this|that) helps|let me know if|feel free to (?:ask|reach out)|happy to help further|is there anything else|would you like me to|do you (?:want|need) me to)\b[^\n]*\s*$/i;

/** Drop a closing offer of further help from the end of a finished answer. */
export function trimSignOff(text: string): string {
  const match = text.match(SIGN_OFF);
  if (!match || match.index === undefined) return text.trimEnd();
  // The phrase must follow something: "Let me know if is a phrase…" is the answer here.
  const before = text.slice(0, match.index).trimEnd();
  return before || text.trimEnd();
}

/**
 * Small models derail into a loop now and then and repeat a sentence until the token
 * limit. The useful answer is the first copy, so the stream stops advancing at the
 * second: an exact 80-character repeat is a loop, while a chorus or a repeated short
 * line is shorter than the window and survives.
 */
export function cutRepetition(text: string): string {
  if (text.length < 160) return text;
  // Cheap pre-check: the last 60 characters have to have occurred earlier for a loop to
  // be in progress at all, which keeps the backreference search off the normal path.
  const tail = text.slice(-60);
  if (text.indexOf(tail) === text.length - 60) return text;
  // Three copies of the same 40–200 characters: a chorus line is not repeated that far.
  const repeat = text.match(/([\s\S]{40,200}?)\1{2}/);
  if (!repeat || repeat.index === undefined) return text;
  return trimSignOff(text.slice(0, repeat.index + repeat[1].length)).trimEnd();
}
