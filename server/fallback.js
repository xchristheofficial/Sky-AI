// What to say when the model cannot answer. A dead end is a bug: the person asked a question,
// and there is always something true and useful to say back — what the reference pack knows,
// what would make the question answerable, or which switch turns on the missing capability.
const RETRY = 'Try again in a moment';

/** What this build can answer without a model — the same list the stand-in gives. */
const BUILT_IN = 'a fact, a sum, a percentage, a date, a conversion, a country, a code or a word';

/**
 * @param {{ reason?: string, reference?: { answer?: string, label?: string }, question?: string }} context
 * @returns {{ answer: string, label: string }}
 */
export function fallbackAnswer({ reason = 'model', reference, question = '' } = {}) {
  const known = reference?.answer?.replaceAll('**', '');
  const opening = {
    capacity: 'The model is busy with another answer right now.',
    storage: 'The model could not be unpacked on this machine (no space left).',
    runtime: 'This server cannot run the model binary.',
    timeout: 'The model took too long to answer.',
    early: 'The answer stopped early.',
    model: 'The model could not be reached.',
    // No model is attached to this build at all: "try again" would be a promise it cannot keep.
    offline: 'This build has no language model attached, so I can’t write new prose here.',
  }[reason] ?? 'The model could not be reached.';

  // A reference answer is the best thing to offer: it is exact, and it is not the model.
  if (known) {
    return {
      answer: `${opening} What the reference pack knows about this: ${known}`,
      label: reference.label ? `Reference: ${reference.label}` : 'Reference pack',
    };
  }

  const live = /\b(?:today|current(?:ly)?|latest|recent|news|price|rate|weather|score|who is the (?:president|prime minister|ceo))\b/i.test(question);
  if (reason === 'offline') {
    return { answer: `${opening} Ask me ${BUILT_IN} and the answer is exact. Or connect a model to this deployment — then open questions like this one are answered by it, not by an apology.`, label: 'Sky' };
  }
  const advice = live
    ? 'This one needs a current source: turn on **Search** in the prompt bar and ask again.'
    : `Ask me ${BUILT_IN} and I will answer from what is built in.`;
  return { answer: `${opening} ${advice} ${RETRY}.`, label: 'Sky' };
}

/** The reason codes the API reports, from whatever the failure threw. */
export function reasonFor(error = {}) {
  if (/ended early|interrupted/i.test(error?.message ?? '')) return 'early';
  if (error?.message === 'Limited model memory') return 'capacity';
  if (/storage/i.test(error?.message ?? '')) return 'storage';
  if (error?.code === 'MODULE_NOT_FOUND' || error?.code === 'ERR_DLOPEN_FAILED') return 'runtime';
  if (error?.name === 'TimeoutError') return 'timeout';
  return 'model';
}

/**
 * What a started stream writes when generation fails: the piece, and the label the client
 * shows. Kept here so the handler stays a transport and this stays testable.
 * @param {unknown} error
 * @param {{ reference?: { answer?: string, label?: string }, question?: string }} context
 */
export function failurePiece(error, { reference, question = '' } = {}) {
  const reply = fallbackAnswer({ reason: reasonFor(error), reference, question });
  return { piece: reply.answer, fallback: reply.label };
}
