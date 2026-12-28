// Questions arrive with contractions, "please", abbreviations and the occasional "author
// of". These two functions are the only place that tidy-up happens, so every reader sees
// the same sentence.
import { normalize } from './normalize.js';

export const cleanQuestion = text => normalize(text.replace(/\b(?:[a-z]\.)+[a-z]\b\.?/gi, token => token.replaceAll('.', ''))
  .replace(/\b(what|where|who)[’']s\b/gi, '$1 is').replace(/[’']s\b/gi, ' s'))
  .replace(/^(?:please |can you |could you |would you )+/, '').replace(/ please$/, '')
  .replace(/^(?:who (?:is|was) )?(?:the )?author of /, 'who wrote ');

/** The subject of a question with the question words taken off the front. */
// "define the word entropy" is a definition of entropy; "define word" is a definition of
// the word "word", so the extra "word" is only dropped when something follows it.
export const subject = q => q.replace(/^(?:(?:what|who) (?:is|was|are|were)|tell me about|explain|describe|define|definition of|meaning of) (?:the |an? )?(?:word (?=\S))?/, '')
  .replace(/^(?:the )?(?:meaning|definition) of (?:the word )?/, '').replace(/^what does (?:the word )?(.+) mean$/, '$1');
