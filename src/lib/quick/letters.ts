/** How many letters, how many of a letter: "how many r in strawberry" is not arithmetic. */
export function countLetters(text: string) {
  const match = text.match(/^how many (?:times does (?:the letter )?[“"'‘]?([\p{L}])[”"'’]? (?:appear|occur)|(?:letter )?[“"'‘]?([\p{L}])[”"'’]?(?:['’]?s)?|letters) (?:are (?:there )?)?in (?:the word )?["'“‘`]?([\p{L}]+)["'”’`]?\s*[?.!]*$/iu);
  if (!match) return;
  const letter = match[1] || match[2];
  const word = match[3];
  const count = [...word].filter(c => !letter || c.toLowerCase() === letter.toLowerCase()).length;
  return letter ? `The letter **${letter}** appears **${count}** ${count === 1 ? 'time' : 'times'} in “${word}”.` : `“${word}” has **${count}** ${count === 1 ? 'letter' : 'letters'}.`;
}

// Rank sentences by the distribution of important words without sending the file elsewhere.
