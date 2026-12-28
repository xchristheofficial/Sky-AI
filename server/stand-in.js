// What a build without a model can still answer on its own: the social half of a conversation,
// and what Sky knows about itself.
//
// A preview has no model binary and no key, so "hello" used to come back as "the model could not
// be reached" — a dead end in the first message a person ever sends. Every line here is
// deterministic and true, which is the standard the reference pack is held to as well: nothing
// here guesses, and nothing here claims a capability this build does not have.
//
// This is not a replacement for a model and does not pretend to be one: open questions still
// reach the model, or the fallback that explains itself. It covers the things a model is not
// needed for.

const plain = (said) => String(said ?? '')
  .replace(/[\u2018\u2019]/g, "'")
  .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

const said = (text, pattern) => pattern.test(plain(text));

/** Greetings people actually open with, including the Swahili ones a Mombasa morning starts. */
const GREETING = /^(?:hi|hii+|hey|heyy+|hello|helo|hallo|howdy|yo|sup|greetings|good (?:morning|afternoon|evening|day)|morning|afternoon|evening|habari|habari yako|jambo|hujambo|mambo|salamu|salaam|assalamu alaikum|shalom|bonjour|hola|ciao|salut|hallo|namaste|sawubona|sannu|merhaba|привет|مرحبا|السلام عليكم|こんにちは|你好|안녕하세요)(?: there| again| sky| friend| everyone)?$/;

const HOW_ARE_YOU = /\b(?:how are you|how're you|how are you doing|how do you do|how is it going|how's it going|hows it going|how are things|umezidi|habari gani)\b/;

const IDENTITY = /\b(?:who are you|what are you|what is your name|whats your name|what's your name|your name|who is this|what should i call you|are you (?:a )?(?:human|real|person|bot|robot|human being)|are you an? (?:ai|artificial intelligence|language model|chatbot|machine)|are you chatgpt|are you gpt|are you openai|are you claude|are you gemini|which (?:ai|model|llm) are you|what (?:ai|model|llm) (?:are you|do you use)|do you have feelings|are you alive|are you conscious|wewe ni nani)\b/;

const MAKER = /\b(?:who (?:made|built|created|developed|programmed|designed|owns) you|who is behind you|who is your (?:maker|creator|developer|owner)|where do you come from)\b/;

const CAPABILITY = /^(?:what can you do|what can i ask|what do you do|what are you good at|how do i use (?:you|this|sky)|how does (?:this|sky) work|what are you for|what should i ask|help|help me|menu|options|commands|features|what can this do|what else can you do)(?: please)?$/;

const THANKS = /^(?:thanks|thank you|thankyou|thx|ty|cheers|asante|asante sana|shukran|merci|gracias|danke|arigato|much appreciated|appreciate it|nice one|well done|good job|great|awesome|perfect|brilliant|impressive)(?: (?:a lot|so much|very much|man|sky|friend))?$/;

const FAREWELL = /^(?:bye|byebye|bye bye|goodbye|good bye|see you|see ya|see you later|see you soon|later|good night|goodnight|night|kwaheri|ciao|adios|au revoir|tutaonana|catch you later|i am done|im done|that is all|thats all|that's all|nothing else)(?: (?:sky|friend|then|for now))?$/;

const APOLOGY = /^(?:sorry|so sorry|i am sorry|im sorry|my bad|apologies|forgive me|never mind|nevermind|ignore that|forget it)(?: (?:about that|sky))?$/;

const AFFIRMATION = /^(?:ok|okay|k|kk|cool|nice|great|wow|lol|lmao|haha|hahaha|hehe|yes|yeah|yep|yup|no|nope|na|sure|right|indeed|fair enough|interesting|good|sawa|ndiyo|hapana|got it|i see|oh|ah|hmm|mhm|mm|alright|fine|true|exactly|absolutely|definitely)(?: (?:then|thanks|ok|okay|then sky))?$/;

const JOKE = /\b(?:tell me a joke|say something funny|make me laugh|tell a joke|another joke|got any jokes|know any jokes)\b/;

const LOVE = /\b(?:i love you|i like you|you are (?:the best|great|awesome|amazing|nice|good|helpful|smart|cool)|you're (?:the best|great|awesome|amazing|nice|good|helpful|smart|cool)|nice work|well done)\b/;

const WELLBEING = /\b(?:i am (?:sad|tired|stressed|anxious|lonely|happy|excited|bored|angry)|im (?:sad|tired|stressed|anxious|lonely|happy|excited|bored|angry)|i feel (?:sad|tired|stressed|anxious|lonely|happy|excited|bored|angry)|good morning to you|nimechoka|nimefurahi)\b/;

const DATE = /^(?:what(?:'s| is)? (?:the )?(?:date|day)(?: today| is it| is it today)?|what(?:'s| is)? today(?:'s| is)? date|today(?:'s)? date|what day is (?:it|today)|what is the day today|which day is today|ni tarehe gani leo)(?: today| now| please)?$/;

/** Six jokes, because a jokeless assistant is a worse assistant. Chosen by the question, so the
 *  same joke answers the same request twice — nothing here is random. */
const JOKES = [
  'I asked the reference pack for a joke. It gave me a fact and a source — which is, honestly, the driest punchline in the business.',
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'There are two hard things in computing: cache invalidation, naming things, and off-by-one errors.',
  'A SQL query walks into a bar, approaches two tables and asks: may I join you?',
  'Why did the developer go broke? Because he used up all his cache.',
  'The optimist says the glass is half full. The pessimist says it is half empty. The engineer says the glass is twice as big as it needs to be.',
];

const CAPABILITIES = 'facts and definitions, arithmetic and percentages, dates and holidays, unit conversions, country facts, and codes, letters and word counts';

function clock(now, zone) {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  }
}

/** Honest about this build: it answers from what is built in, and says so where that matters. */
const MODEL_NOTE = 'This build answers from what is built in rather than from a language model, so it is exact about facts and quiet about open questions.';

/**
 * A deterministic answer to a message that needs no model, or `undefined` when the message is a
 * real question. Callers put this after the exact layers and before the model.
 *
 * @param {string} text   the user's message
 * @param {{ now?: Date, zone?: string }} context
 * @returns {{ answer: string, label: string }|undefined}
 */
export function standIn(text, { now = new Date(), zone = '' } = {}) {
  const said_ = String(text ?? '');
  if (!said_.trim() || said_.length > 240) return undefined;
  const line = plain(said_);
  if (!line) return undefined;

  if (GREETING.test(line)) {
    return { answer: `Hello. Ask me anything — a fact, a sum, a date, a conversion or a country, and I will answer it exactly.`, label: 'Sky' };
  }
  if (DATE.test(line)) {
    return { answer: `Today is **${clock(now, zone)}**.`, label: 'Calendar' };
  }
  if (JOKE.test(line)) {
    const pick = JOKES[[...line].reduce((sum, character) => sum + character.codePointAt(0), 0) % JOKES.length];
    return { answer: pick, label: 'Sky' };
  }
  if (IDENTITY.test(line)) {
    return { answer: `I’m **Sky**, an assistant that runs on your own machine and on a reference pack of exact answers. ${MODEL_NOTE}`, label: 'Sky' };
  }
  if (MAKER.test(line)) {
    return { answer: 'Sky is a small open-source assistant: a React client, a serverless API and a reference pack of exact answers. It is not a wrapper around a single model — the pack answers what it can, and a model is only asked what the pack cannot.', label: 'Sky' };
  }
  if (CAPABILITY.test(line)) {
    return { answer: `Without a model I answer ${CAPABILITIES}. Ask one of those and you get the answer, not an apology.`, label: 'Sky' };
  }
  if (HOW_ARE_YOU.test(line)) {
    return { answer: 'I’m here and ready. What would you like to know?', label: 'Sky' };
  }
  if (THANKS.test(line)) {
    return { answer: 'You’re welcome. Anything else?', label: 'Sky' };
  }
  if (FAREWELL.test(line)) {
    return { answer: 'Goodbye for now. Your chats are saved — come back any time.', label: 'Sky' };
  }
  if (APOLOGY.test(line)) {
    return { answer: 'No need to apologise. Ask again in whatever words suit you.', label: 'Sky' };
  }
  if (LOVE.test(line)) {
    return { answer: 'That’s kind of you. Let’s put it to work — what do you want to know?', label: 'Sky' };
  }
  if (WELLBEING.test(line)) {
    return { answer: 'I hear you. I’m a program rather than a person, so I won’t pretend to feel it — but I can be useful: ask me for a fact, a figure or a date and you’ll get a straight answer.', label: 'Sky' };
  }
  if (AFFIRMATION.test(line)) {
    return { answer: 'Alright. What next?', label: 'Sky' };
  }
  return undefined;
}
