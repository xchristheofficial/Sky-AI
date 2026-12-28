// Every string that reaches the ChatML template goes through here first. The template
// delimiters are stripped so a quote, a document or a web snippet cannot close a turn and
// open a system one; whitespace is folded so a line count is a real line count.
export const clean = text => String(text).replaceAll('<|', '').replaceAll('|>', '').replaceAll('\u0000', '');


export const oneLine = text => clean(text).replace(/\s+/g, ' ').trim();

// What the person asked carries the thread; a replay of replies does not. Keep the
// first question (the topic), the most recent ones, and only if there is room the
// opening of the last answer.

export function line(message, cut) {
  const text = oneLine(message.text).replace(/```[^`]*```/g, '[code]');
  if (text.length < 3) return '';
  return text.length > cut ? text.slice(0, cut).replace(/\s+\S*$/, '') + '…' : text;
}
