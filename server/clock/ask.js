// What a clock question is asking for, and about which place. These are the shapes
// people actually type; nothing here reads the pack.
// "what time is it in Tokyo", "what's the local date in Osaka?",
// "current time in Lima", "what day is it in Cairo", "time in Berlin".
const WITH_PLACE = /^(?:what(?: s| is)? )?(?:(?:the|today s|today|current|local|exact|now) )*(time|date|day)(?: is it| is it now| is)?(?: now| right now| today)? (?:in|at|for) (?:the )?(?:city of )?(.+)$/;

// The same question without a city: only answerable when the caller knows the
// browser's zone, which is passed through from the client.
// "What is time?" is a definition question, not a clock question: without a place
// the wording has to be asking about now ("what time is it", "the date today").
const WITHOUT_PLACE = /^(?:what(?: s| is)? )?(?:(?:the|today s|today|current|local|exact) )*(time|date|day)(?: is it now| is it| is now| right now| now| today)$/;

export function parseClock(text) {
  const clean = String(text ?? '').trim().toLowerCase()
    .replace(/[?!.;,]+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[’']s\b/g, ' s');
  const withPlace = clean.match(WITH_PLACE);
  if (withPlace) {
    const place = withPlace[2].trim();
    return place && place.length <= 60 ? { kind: withPlace[1], place } : undefined;
  }
  const plain = clean.match(WITHOUT_PLACE);
  return plain ? { kind: plain[1] } : undefined;
}

// "what time zone is Tokyo in", "what is the time zone of Tokyo", "Tokyo's time zone".
const ZONE = [
  /^(?:what|which) (?:time ?zone|tz)(?: is| are| does| do)? (.+?)(?: in| on| use| have)?$/,
  /^(?:what|which) is the (?:time ?zone|tz) (?:of|for|in) (.+)$/,
  /^(?:what|which) is (.+?) (?:time ?zone|tz)$/,
];

export function parseZone(text) {
  const clean = String(text ?? '').trim().toLowerCase().replace(/[?!.;]+$/, '').replace(/\s+/g, ' ')
    .replace(/[’']s\b/g, ' s');
  for (const pattern of ZONE) {
    const match = clean.match(pattern);
    const place = match?.[1].trim();
    if (place && place.length <= 60) return place;
  }
  return '';
}
