// "What is the capital and currency of Kenya?" is two questions about one subject, so it
// becomes two: the parts are answered separately and joined only when both answer, which
// keeps a false split ("a language and a dialect of English") from inventing one.
const LONGEST_ITEM = 40;
const LONGEST_SUBJECT = 60;

export function splitCompound(q) {
  const match = q.match(/^(?:what|which) (?:is|are) (?:the )?(.+?) and (.+?)(?: of| in| for) (.+)$/);
  if (!match) return undefined;
  const [, first, second, subject] = match;
  // "latitude and longitude" is one answer, not two questions: they are read as a pair.
  if (/^(?:lat|latitude)$/.test(first) && /^(?:long|longitude)$/.test(second)) return undefined;
  if (first.length > LONGEST_ITEM || second.length > LONGEST_ITEM || subject.length > LONGEST_SUBJECT) return undefined;
  // "the" is kept: "what is population of Tokyo" is not the shape the readers parse.
  return [`what is the ${first} of ${subject}`, `what is the ${second} of ${subject}`];
}
