// The question shapes the fact readers claim. They are checked before the glossary
// fallback, so a field the pack does not hold ("the mass of unobtainium", "the calling
// code for Narnia") stays a question for the model instead of becoming a dictionary note
// about the words in it.
export const FACT_SHAPES = [
  /^(?:what is |which is |what are |which are )?(?:the )?(?:calling|dial?ling|phone|telephone|country) code /,
  /^(?:what|which) languages? /,
  /^(?:what|which) language (?:do|does|is) /,
  /^(?:what is |which is )?(?:the )?currency code /,
  /^(?:which|what) (?:countries|places|territories)(?: and territories)? (?:use|speak) /,
  /^(?:what is |which is )?(?:the )?(?:atomic mass|atomic weight) /,
  /^(?:what is |which is )?(?:the )?(?:melting|boiling) (?:point|temperature) (?:of|for) .*(?: in (?:fahrenheit|celsius|kelvin|°f|°c))?$/,
  /^(?:what is |which is )?(?:the )?density /,
  /^(?:what|which) (?:group|block|type of element|kind of element|category) (?:is|does) /,
  /^when was .+ discovered$/,
  /^(?:what is |which is )?(?:the )?electronegativity /,
  /^(?:what is |what are |give me |tell me )?(?:a |the |some )?(?:synonyms?|antonyms?|opposite) /,
  /^(?:what is |what are )?(?:another word|a word) /,
  /^what is the opposite of /,
];
