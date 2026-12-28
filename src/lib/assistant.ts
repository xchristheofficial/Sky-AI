// What Sky asks for, and how it reads the answer back.
//
// The exact answers — letters, arithmetic, units, document highlights, facts already in
// the conversation — live in lib/quick/, because each is a self-contained rule set.
import { answerHead, cutRepetition, trimSignOff } from './answer-text';
import { arithmetic } from './quick/math';
import { countLetters } from './quick/letters';
import { dateMath } from './dates';
import { highlights } from './quick/highlights';
import { recall } from './quick/recall';
import { requestSky } from './api';
import type { Turn, Profile, Mode, Source } from './types';

export function makeTitle(turn: Turn) {
  const file = turn.document?.name;
  if (file && /^(?:summari[sz]e (?:this document|the attachments)|describe the attached images)[.!]?$/i.test(turn.text)) {
    return (file + ((turn.document?.files?.length ?? 0) > 1 ? ' & related files' : ' · Review')).slice(0, 75);
  }
  const raw = turn.text.split(/\n|```/)[0].trim();
  const topic = ((turn.search ? null : imagePrompt(raw)) || raw)
    .replace(/^(?:hi|hey|hello)(?: there| sky(?: ai)?)?[,!. ]+/i, '')
    .replace(/^(?:(?:i(?: would|['’]d) like|i want|i need) to (?:know|learn|understand)(?: more)?(?: about)?|(?:can you )?tell me (?:some )?(?:interesting |fun )?facts about|(?:can you )?explain to me|(?:i['’]m|i am) trying to)\s+/i, '');
  let phrase = topic.replace(/\s+/g, ' ').replace(/^(?:(?:hi|hey|hello)(?: sky)?[,! ]+|(?:please|could you|can you|would you|will you|i need(?: help with)?|i want(?: you to)?|i'd like(?: to)?|help me(?: with)?|show me|tell me about|give me|find me|find|search(?: the web)?(?: for)?|what(?:['’]s| is| are| was)|how (?:can|do) i|explain|describe|summari[sz]e|generate|write|make|create|build|design|implement|develop|for me|\/(?:image|imagine|code)|me|an?|the)\s+)+/i, '')
    .replace(/^difference between (.+?) and (.+)/i, '$1 vs $2').replace(/^(.+?) (?:that|which) (?:can |will )?(.+?)$/i, '$1: $2')
    .replace(/\s+(?:and (?:please |make sure |also )|so that |in (?:simple terms|detail|one sentence)|step by step\b|to (?:me|us)\b|for (?:me|us)\b|about (?:it|this|that)\b|as well\b|please\b).*$/i, '').replace(/[.?!,:;]+$/, '').trim();
  if (htmlSource(turn.text) || /^<(?:!doctype|html|head|body|div)\b/i.test(phrase)) phrase = turn.text.match(/<(?:title|h1)\b[^>]*>([^<]{1,60})<\//i)?.[1] || 'HTML preview';
  if (raw.length < 80 && /^solve\b[^=]*=.+/i.test(raw)) phrase = raw.replace(/^solve(?: for [a-z])?\s*:?\s*/i, '');
  if (!phrase && turn.text.startsWith('```')) {
    const language = turn.text.match(/^```([\w+#-]+)/)?.[1];
    const symbol = turn.text.match(/\b(?:function|def|class|const|func)\s+(\w+)/)?.[1];
    phrase = `${language || 'Code'} review${symbol ? ': ' + symbol : ''}`;
  }
  if (!phrase) phrase = file || raw || 'Code review';
  phrase = phrase.replace(/\b(?:html|css|sql|ai|api|js|pdf|csv|xml|json)\b/gi, t => t.toUpperCase()).replace(/\bjavascript\b/gi, 'JavaScript');
  const heading = phrase.split(' ').slice(0, 8).join(' ');
  const short = (heading.length <= 54 ? heading : heading.slice(0, 55).replace(/\s+\S*$/, '')).replace(/(?:\s+(?:a|an|the|to|of|for|from|in|at|with|and|on))+$/i, '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function imagePrompt(text: string, previous?: Turn) {
  const query = text.trim().replace(/^(?:(?:hey sky[,!]?)\s+|please\s+|(?:could|would|can) you\s+)+/i, '');
  const command = query.match(/^\/(?:imagine|image|draw)\b\s*:?\s*([\s\S]*)/i);
  if (command) return command[1];
  if (htmlSource(query) || /\b(?:html|webpage|website|javascript|typescript)\b/i.test(query)) return null;
  if (/\b(?:image (?:generator|prompt|generation|processing)|(?:in|with|using) (?:html|python|css|javascript|js|typescript|code|svg)|(?:app|prompt|code) for|draw (?:a )?(?:conclusion|comparison|distinction))\b/i.test(query)) return null;
  const match = query.match(/^(?:draw|paint|sketch|illustrate|render)\b\s*(?:me\s+)?[:\s]*([\s\S]*)/i);
  if (match) return match[1].replace(/\?$/, '').trim();
  const visual = query.match(/^(?:(?:generate|make|create|design|show|give|i want|i’d like|i'd like)\s+(?:me\s+)?(?:an?\s+|some\s+)?((?:[\w-]+\s+){0,4}?)|(?:an? )?)(image|picture|photo|illustration|painting|drawing|artwork|art|render|poster|wallpaper|logo|icon|portrait|sketch|watercolor)\b\s*(?:(?:of|showing|featuring|with|for)\s+)?[:\s]*([\s\S]*)/i);
  if (visual && visual[1] === undefined && !/^(?:an? )?\w+ of /i.test(query)) return null;
  if (visual) {
    const subject = visual[3].replace(/\?$/, '').trim();
    const style = `${visual[1] ?? ''}${/^(?:image|picture)$/i.test(visual[2]) ? '' : visual[2]}`.trim();
    return subject && style ? `${subject}, ${style}` : subject;
  }
  if (previous?.image && /^(?:make (?:it|the (?:image|picture))|add |change |another version|try (?:it|again)|now (?:draw|add|make))\b/i.test(query)) {
    return `${query.replace(/^(?:make it|now make it) /i, '')}, ${previous.text}`.slice(0, 420);
  }
  return null;
}

export function htmlSource(text: string) {
  const candidate = text.trim().replace(/^(?:show|render|preview)(?: this)?(?: html)?\s*:?\s*/i, '').replace(/^```html\s*/i, '').replace(/\s*```$/, '');
  return /^<(?:!doctype html|html|body|style|head|main|section|header|footer|article|nav|div|span|button|canvas|h[1-6]|p|table|form|input|ul|ol|a|svg)\b/i.test(candidate) && candidate.endsWith('>') ? candidate : '';
}

export function codingTask(turns: Turn[]) {
  const turn = turns[turns.length - 1];
  return /```|^\/code\b|\b(?:debug|refactor|programming|code|coding|javascript|js|typescript|python|html|css|react\.js|java|php|sql|regex|stack trace|compiler|syntax error)\b|\b(?:write|build|implement|create|make)\b.*\b(?:function|script|program|webpage|website|app|class|component|calculator|game)\b/i.test(turn.text)
    || /\b(?:build|code|implement|write|create|develop|make|design)\b.*\b(?:web page|landing page|web ?app|browser game|api endpoint|algorithm|form|snippet)\b|\b(?:c\+\+|rust|golang|node\.js|vue|jsx|tsx|swift|kotlin)\b/i.test(turn.text)
    || /\.(?:js|ts|jsx|tsx|py|java|cpp|rs|go|html|css|sql|php|rb)$/i.test(turn.document?.name ?? '')
    || (!!turns.at(-2)?.text.includes('```') && /^(?:fix|now|make|add|update|change|why|explain|can you|convert|rewrite|test)\b/i.test(turn.text));
}

// Reserve room in the model's small context for relevant older turns and passages,
// rather than always using just the beginning of an attached file.

function focusedTurns(turns: Turn[]) {
  const question = turns[turns.length - 1];
  const keywords = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\d_]{3,}/gu)?.map(w => w.replace(/^([a-z]{4,}[^s])s$/, '$1')));
  const terms = keywords(question.text);
  for (const term of terms) if (/^(?:what|when|where|which|who|why|did|this|that|the|for|and|you|are|from|was|how|have|please|file|document|does|about)$/.test(term)) terms.delete(term);
  const score = (s: string) => {
    let hits = 0;
    for (const word of keywords(s)) if (terms.has(word)) hits++;
    return hits;
  };
  // Unrelated answers can bias a new factual question. Keep the surrounding
  // conversation for follow-ups and seek relevant details beyond that window.
  const standalone = /^(?:who|what|when|where|which|why|how)\b/i.test(question.text)
    && !/\b(it|this|that|they|them|he|she|her|him|his|their|its|those|these|we|my|our|you|above|earlier|previous|about|else|more|instead|again)\b/i.test(question.text);
  const windowSize = standalone ? 1 : 5;
  const prior = turns.slice(0, -windowSize).map((turn, i) => ({ turn, i, hits: score(turn.text) })).filter(row => row.hits >= (standalone ? 2 : 1))
    .sort((a, b) => b.hits - a.hits || b.i - a.i).slice(0, 3).sort((a, b) => a.i - b.i);
  const selected: Turn[] = [...prior.map(r => r.turn), ...turns.slice(-windowSize)].map(t => ({ role: t.role, text: t.image ? `Generated image from the prompt: ${t.text}` : t.text }));
  const docs = turns.flatMap(turn => turn.document ? [turn.document] : []).reverse();
  if (docs.length) {
    const passages = docs.flatMap((doc, age) => {
      const rows = [];
      const named = question.text.toLowerCase().includes(doc.name.toLowerCase());
      // Score overlapping windows so a fact next to a chunk boundary stays intact.
      for (let i = 0; i < doc.text.length; i += 580) {
        const text = doc.text.slice(i, i + 740);
        const matches = score(text);
        const hits = matches + (named ? 4 : 0) + (!age && question.document ? 2 : 0);
        rows.push({ doc, age, i, hits, matches });
      }
      return rows;
    });
    const ranked = passages.sort((a, b) => b.hits - a.hits || a.age - b.age || a.i - b.i);
    if (question.document || ranked[0]?.hits || /\b(?:files?|attachments?|documents?|reports?|pdfs?|summari[sz]e|notes|spreadsheets?)\b/i.test(question.text)) {
      const best = ranked.filter(p => ranked[0].matches ? p.matches : !ranked[0].hits || p.hits).slice(0, 3).sort((a, b) => a.age - b.age || a.i - b.i);
      const text = best.map(({ doc, i }, j) => {
        const prev = best[j - 1];
        const adjacent = prev?.doc === doc && prev.i + 580 === i;
        return (adjacent ? '' : `\n[${doc.name}]\n`) + doc.text.slice(i + (adjacent ? 160 : 0), i + 740);
      }).join('');
      const full = docs[0].text;
      const includeFull = question.document && full.length <= (codingTask(turns) ? 7400 : 1800);
      selected[selected.length - 1].document = { name: docs[0].name, text: includeFull ? `[${docs[0].name}]\n${full}` : text };
    }
  }
  return selected;
}

export function searchQuery(turns: Turn[]) {
  const question = turns.at(-1)!.text.trim();
  const previous = turns.at(-3);
  const response = turns.at(-2);
  if (!previous?.search || !response?.sources?.length) return question;
  const topic = previous.text.trim().replace(/[?!.]+$/, '');
  const period = question.match(/^(?:and |(?:what|how) about )?(today|tomorrow|tonight|this week)[?.!]*$/i);
  if (period && /\b(?:weather|forecast|rain|temperature)\b/i.test(topic)) {
    return (topic.replace(/\b(today|tomorrow|tonight|right now|this week)\b/gi, '') + ' ' + period[1]).replace(/\s+/g, ' ');
  }
  const follow = question.match(/^(?:(?:and |but )?(?:what|how) about |and (?:in |for )?)(?:in |for )?(.+?)[?!.]*$/i);
  if (follow && !/\b(what|why|how|who|which|when|where|is|does|do|are|did|can)\b/i.test(follow[1])) {
    const prefix = topic.match(/^(.+?\b(?:in|of|for|about|from|wrote|directed|invented)\s+)/i)?.[1];
    if (prefix) return prefix + follow[1] + '?';
  }
  const subject = response.text.match(/\*\*([^*\n]{2,72})\*\*/)?.[1];
  if (subject && /^[\p{L}][\p{L} .’'-]+$/u.test(subject)) return question.replace(/\b(he|she|they|him|it)\b/i, subject).replace(/\b(his|her|its|their)\b/i, subject + '’s');
  return question;
}

export async function answer(turns: Turn[], mode: Mode, profile: Profile, signal: AbortSignal, status: (text: string) => void, update: (text: string) => void, sources?: Source[]) {
  const user = turns[turns.length - 1];
  const text = user.text.trim();
  const spokenNumbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const math = text.replace(/\b[a-z]+\b/gi, word => { const i = spokenNumbers.indexOf(word.toLowerCase()); return i < 0 ? word : String(i); });
  let quick = !user.document ? countLetters(text) ?? dateMath(text) ?? await arithmetic(text) ?? (math !== text ? await arithmetic(math) : undefined) ?? recall(turns, text) : undefined;
  if (!user.document && /^(hi|hello|hey|hey there|good (morning|evening|afternoon)|hello there)( sky( ai)?)?[\s.,!?👋]*$/iu.test(text)) {
    quick = `Hi${profile.name && profile.name !== 'Guest user' ? ', ' + profile.name.split(' ')[0] : ''}! I’m Sky. What would you like to work on today?`;
  } else if (user.voice && /^(?:(?:hi|hello|hey)[ ,!]+)?(?:sky[ ,!]+)?(?:can you hear me|are you there|are you listening)[\s?.!]*$/i.test(text)) {
    quick = 'Yes, I’m here. What’s on your mind?';
  } else if (user.voice && /^(?:who are you|what(?:['’]s| is) your name|what can you do)[\s?.!]*$/i.test(text)) {
    quick = 'I’m Sky, your AI assistant. We can talk through a question, write code, look things up with Search, or create an image.';
  } else if (!user.document && /^(?:what (?:is|can) skyact(?: do)?|how (?:do i|can i) (?:use skyact|install sky ai|download sky ai)|can you control my computer)[\s!?.]*$/i.test(text)) {
    quick = 'Open **SkyAct** in the sidebar or type `/act` followed by a task. You can create files, review edits, work inside a chosen folder or capture a single screenshot.\n\nSelect **Download Sky AI** for the desktop app. It can also open supported apps and adjust volume after you approve each action. Sky doesn’t get unrestricted control of your computer.';
  } else if (!user.document && /^(who are you|what can you do|what is sky ai|what('s| is) your name|can you (?:write code|code|(?:create|generate|make) images?))[\s!?.]*$/i.test(text)) {
    quick = 'I’m **Sky AI**. No account or API key is required.\n\n- **SkyAct:** Use `/act` to create files, review edits or capture a screen. The desktop app also supports approved computer actions.\n- **Search:** Turn on Search for online results and source links.\n- **Files:** Use **+** or drag files here. I can read text, code, documents and analyze pictures. Some formats are attachment-only.\n- **Code:** Generate, edit, download, preview HTML or run standalone JavaScript.\n- **Images:** Select Create image for an AI-upscaled 2048 × 2048 PNG.\n- **Live voice:** Use the waveform button for a spoken conversation in English.';
  } else if (!user.document && /^(?:what(?:['’]s| is) the (?:current )?time|what time is it|current time)(?: (?:right )?now)?[?.!]*$/i.test(text)) {
    quick = `Your device’s local time is **${new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date())}**.`;
  } else if (!user.document && /^(?:what(?:['’]s| is) (?:today['’]s date|the date(?: today)?|today)|what day is (?:it|today)(?: today)?|today['’]s date)[?.!]*$/i.test(text)) {
    quick = `According to your device, today is **${new Intl.DateTimeFormat('en', { dateStyle: 'full' }).format(new Date())}**.`;
  } else if (/^(?:please )?(?:summari[zs]e|give me a summary|extract key points|tldr|tl;dr)\b/i.test(text)) {
    const source = user.document?.text ?? (text.split(/[:\n]/).slice(1).join('\n') || [...turns].reverse().find(t => t.document)?.document?.text || '');
    quick = highlights(source, mode.tokens < 160 ? 3 : 5);
  }
  const files = user.document?.files;
  if (files?.length && files.every(f => f.readable === false)) {
    quick = 'I attached ' + files.map(f => `**${f.name.replace(/[*_`]/g, '')}** (${f.size.toLocaleString()} bytes)`).join(', ') + '. I could read the file details, but not the contents. You can download the original from the attachment or send a text export.';
  } else if (files?.length === 1 && user.document?.text.startsWith('Image ')) {
    const [caption, words] = user.document.text.split('mistakes): ')[1]?.split('\nDetected text (OCR): ') || [];
    if (caption && /^(?:please )?(?:describe|what(?:['’]s| is)(?: in)?|what (?:can |do )?you see in) (?:this|the|my)(?: attached| uploaded)?(?: images?| photos?| pictures?| screenshots?)?[?.!]*$/i.test(text)) {
      quick = caption + (words ? '\n\n**Detected text:** ' + words : '');
    } else if (words && /^(?:please )?(?:transcribe|extract (?:the )?text|read (?:the |this )?(?:text|sign)|what does (?:this|it)(?: image| sign)? say)\b/i.test(text)) {
      quick = '**Detected text**\n\n' + words;
    }
  }
  const pasted = htmlSource(text);
  if (pasted) quick = '```html\n' + pasted + '\n```';
  if (sources?.length) quick = undefined;
  if (quick) {
    if (!user.voice) await new Promise(r => setTimeout(r, 260));
    if (signal.aborted) return '';
    update(quick);
    return quick;
  }
  const context = sources?.length && !user.document ? [{ ...user, text: searchQuery(turns) }] : focusedTurns(turns);
  const excerpts = sources?.map((s, i) => `[${i + 1}] ${s.snippet.startsWith('Headline') ? s.snippet : s.title + ' — ' + s.snippet}`).join('\n');
  let output = '';
  let raw = '';
  let complete = false;
  try {
    const response = await requestSky('response', 'POST', {
      style: mode.key, preference: profile.instructions, web: !!excerpts, voice: !!user.voice,
      // Lets the server answer "what time is it" without a city or a network call.
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      turns: context.map((t, index) => ({ role: t.role, text: t.text.replace(/^\/code\s+/i, '').slice(0, 12000), context: index === context.length - 1 && excerpts ? [excerpts, t.document?.text].filter(Boolean).join('\n\n').slice(0, 10000) : t.document?.text })),
    }, signal);
    if (response.ok && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let done = false;
      // A piece arrives every few tens of milliseconds; repainting Markdown of the whole
      // answer that often burns a phone's battery for no visible gain.
      let painted = 0;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const packet = JSON.parse(line);
          if (packet.status) status(packet.status);
          if (packet.piece) {
            raw += packet.piece;
            output = cutRepetition(answerHead(raw));
            const now = Date.now();
            if (!excerpts && now - painted >= 80) {
              painted = now;
              update(output);
            }
          }
          if (packet.done) complete = true;
          if (packet.done || packet.unavailable) done = true;
        }
      }
      reader.releaseLock();
      output = trimSignOff(cutRepetition(answerHead(raw, true)));
    }
  } catch {
    if (signal.aborted) return output;
  }
  // The last piece of a throttled stream still has to reach the screen.
  if (!excerpts && output) update(output);
  if (sources?.length) {
    if (signal.aborted) return '';
    // Don't flash an unverified streamed draft or attach arbitrary citation
    // numbers. Figures in a factual answer must be present in its evidence.
    const cited = [...output.matchAll(/\[(\d+)\]/g)].map(m => sources[Number(m[1]) - 1]);
    const numbers = (s: string) => s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    const support = new Set(numbers([...sources.map(s => s.title + ' ' + s.snippet), text, user.document?.text].join(' ')));
    const unfounded = mode.key !== 'code' && numbers(output.replace(/\[\d+\]|^\s*\d+\. /gm, '')).some(n => !support.has(n));
    if (!output.trim() || !complete || unfounded || cited.some(s => !s)) {
      return 'I couldn’t verify a full answer. Here’s the closest evidence I found:\n\n' + sources.slice(0, 2).map((s, i) => `> ${s.snippet.replace(/([\\*_\x60[\]<>])/g, '\\$1')} [${i + 1}]`).join('\n\n');
    }
  }
  if (!signal.aborted && output.trim() && !complete) throw new Error('Sky’s response was interrupted. Retry or ask for a shorter answer.');
  if (signal.aborted || output.trim()) return output;
  throw new Error('Sky’s server is busy. Please retry in a moment.');
}
