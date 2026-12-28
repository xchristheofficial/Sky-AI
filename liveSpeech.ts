import { api } from './api';

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onstart: () => void; onend: () => void; onspeechend: () => void;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onerror: (e: { error: string }) => void;
  start: () => void; abort: () => void;
};
type Recognizer = new () => Recognition;

// Only one recognizer owns the mic. A device without a functioning browser
// speech service switches to the existing PCM/Whisper listener for this call.
export function listenLive(signal: AbortSignal, ready: () => void, heard: (text: string, final: boolean) => void, fallback: () => void) {
  const host = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
  const Engine = host.SpeechRecognition || host.webkitSpeechRecognition;
  if (!Engine) { fallback(); return; }
  let current: Recognition | undefined;
  let restart: number, pause: number, opening: number, partial = '', shortStarts = 0;
  const stop = () => {
    clearTimeout(restart); clearTimeout(pause); clearTimeout(opening);
    const previous = current;
    current = undefined;
    previous?.abort();
  };
  const finish = () => {
    clearTimeout(pause);
    if (partial) heard(partial, true);
    partial = '';
  };
  const switchToServer = () => { stop(); finish(); if (!signal.aborted) fallback(); };
  const start = () => {
    if (signal.aborted) return;
    try {
      const recognition = new Engine();
      const opened = performance.now();
      let committed = 0;
      let lastFinal = '';
      current = recognition;
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (recognition !== current) return;
        clearTimeout(opening);
        ready();
      };
      // Some engines don't finalize until a long pause. Commit stable words
      // once, discarding any late final result from the old recognition cycle.
      const flush = () => { stop(); finish(); restart = window.setTimeout(start, 60); };
      recognition.onresult = event => {
        if (current !== recognition) return;
        clearTimeout(opening);
        // Continuous engines may replay a final result when interim words
        // change. Others start a fresh list on each utterance.
        const prior = event.results[committed - 1];
        if (committed && (!prior?.isFinal || prior[0].transcript !== lastFinal)) committed = 0;
        const changed = Array.from(event.results).slice(committed);
        if (!changed.length) return;
        partial = changed.map(row => row[0].transcript).join(' ').trim();
        clearTimeout(pause);
        if (changed.at(-1)?.isFinal) {
          committed = event.results.length;
          lastFinal = event.results[committed - 1][0].transcript;
          finish();
        } else if (partial) {
          heard(partial, false);
          pause = window.setTimeout(flush, 550);
        }
      };
      recognition.onspeechend = () => {
        if (current !== recognition || !partial) return;
        clearTimeout(pause);
        pause = window.setTimeout(flush, 160);
      };
      recognition.onerror = event => {
        if (current === recognition && !['aborted', 'no-speech'].includes(event.error)) switchToServer();
      };
      recognition.onend = () => {
        if (current !== recognition) return;
        clearTimeout(opening);
        current = undefined;
        finish();
        shortStarts = performance.now() - opened < 350 ? shortStarts + 1 : 0;
        if (shortStarts >= 2) switchToServer();
        else restart = window.setTimeout(start, 100);
      };
      opening = window.setTimeout(switchToServer, 4000);
      recognition.start();
    } catch { switchToServer(); }
  };
  signal.addEventListener('abort', stop, { once: true });
  start();
}

// Preserve word boundaries as the answer streams in. Don't wait for the end
// of a long sentence before speaking its first useful phrase.
export function nextPhrase(text: string, complete: boolean, first: boolean) {
  if (!text) return '';
  if (complete && text.length <= (first ? 86 : 156)) return text;
  const limit = first ? 54 : 128;
  const prefix = text.slice(0, limit + 1);
  const end = prefix.search(/[.!?](?=\s)|[!?]$|[a-z]{2}\.$/);
  if (end >= 0 && /^[a-z]{2}\.$/.test(prefix.slice(end))) return prefix;
  if (end >= 0) return text.slice(0, end + 1);
  const clause = prefix.slice(22).search(/[,;:](?=\s)/);
  if (clause >= 0) return text.slice(0, clause + 23);
  if (complete && text.length <= 164) return text;
  if (text.length < limit) return '';
  const space = text.lastIndexOf(' ', limit);
  if (space > 0) return text.slice(0, space + 1);
  return complete || text.length >= 164 ? text.slice(0, 164) : '';
}

export type Playback = 'idle' | 'buffering' | 'speaking';
type Segment = { text: string; audio?: Promise<AudioBuffer | null> };
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function liveSpeaker(context: AudioContext | null, state: (s: Playback) => void, level: (n: number) => void, failed: () => void) {
  const synth = window.speechSynthesis;
  let device = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
  if (device) synth.getVoices?.(); // Populate the platform voice list during microphone setup.
  const queue: Segment[] = [];
  let session = new AbortController();
  let recent = '', echoUntil = 0;
  const started = (text: string) => {
    recent = (recent + ' ' + words(text)).slice(-330);
    echoUntil = Infinity;
    state('speaking');
    level(1);
  };

  function sayOnDevice(text: string, signal: AbortSignal) {
    return new Promise<boolean>(resolve => {
      const line = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices?.() ?? [];
      const local = voices.filter(v => v.localService && /^en\b/i.test(v.lang));
      line.voice = local.find(v => v.default) ?? local[0] ?? null;
      line.lang = line.voice?.lang ?? 'en-US';
      line.rate = 1.05;
      let playing = false, timer: number, pulse: number;
      const finish = () => {
        clearTimeout(timer); clearTimeout(pulse);
        line.onstart = line.onend = line.onerror = line.onboundary = null;
        signal.removeEventListener('abort', cancel);
        resolve(playing);
      };
      const cancel = () => { finish(); synth.cancel(); };
      line.onstart = () => {
        playing = true; clearTimeout(timer);
        started(text);
        timer = window.setTimeout(cancel, 20000);
      };
      line.onboundary = () => {
        level(1.12); clearTimeout(pulse);
        pulse = window.setTimeout(() => level(.74), 100);
      };
      line.onend = finish;
      line.onerror = () => { playing = false; finish(); };
      signal.addEventListener('abort', cancel, { once: true });
      timer = window.setTimeout(cancel, 750);
      try { if (synth.paused) synth.resume(); synth.speak(line); } catch { cancel(); }
    });
  }

  // Synthesize the next segment while the current one is playing. Keep only
  // one segment ahead so interrupting doesn't waste a whole answer of audio.
  function prefetch(signal: AbortSignal) {
    if (device || !context) return;
    for (const segment of queue.slice(0, 2)) {
      segment.audio ??= api<{ pcm: string; rate: number }>('voice', 'POST', { speak: segment.text }, signal).then(({ pcm, rate }) => {
        if (!pcm || signal.aborted) return null;
        const samples = new Int16Array(Uint8Array.from(atob(pcm), c => c.charCodeAt(0)).buffer);
        const buffer = context.createBuffer(1, samples.length, rate);
        buffer.copyToChannel(Float32Array.from(samples, n => n / 32768), 0);
        return buffer;
      }).catch(() => null);
    }
  }

  async function playBuffer(segment: Segment, signal: AbortSignal) {
    const audio = await segment.audio;
    if (signal.aborted) return;
    if (!audio || !context) throw new Error('No audio');
    if (context.state !== 'running') await context.resume();
    if (signal.aborted) return;
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    await new Promise<void>(resolve => {
      const start = context.currentTime;
      const samples = audio.getChannelData(0);
      source.start();
      started(segment.text);
      const meter = window.setInterval(() => {
        const offset = Math.floor((context.currentTime - start) * audio.sampleRate);
        let power = 0;
        for (let i = offset; i < offset + 512; i++) power += (samples[i] || 0) ** 2;
        if (!signal.aborted) level(.35 + Math.min(.85, Math.sqrt(power / 512) * 7));
      }, 45);
      const done = () => {
        clearInterval(meter); signal.removeEventListener('abort', cancel);
        source.onended = null;
        source.disconnect(); resolve();
      };
      const cancel = () => { source.stop(); done(); };
      source.onended = done;
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  async function drain(signal: AbortSignal) {
    try {
      while (queue.length && !signal.aborted) {
        const segment = queue[0];
        state('buffering');
        if (device) {
          const played = await sayOnDevice(segment.text, signal).catch(() => false);
          if (signal.aborted) return;
          if (!played) { device = false; state('buffering'); }
        }
        if (!device) { prefetch(signal); await playBuffer(segment, signal); }
        if (signal.aborted) return;
        queue.shift();
        echoUntil = performance.now() + 650;
      }
    } catch {
      if (!signal.aborted) { queue.length = 0; failed(); }
    } finally { if (!signal.aborted) state('idle'); }
  }

  return {
    add(text: string) {
      if (!text) return;
      queue.push({ text });
      if (queue.length === 1) void drain(session.signal);
      else prefetch(session.signal);
    },
    echoes(text: string) {
      const phrase = words(text);
      return performance.now() < echoUntil && !!phrase && ` ${recent} `.includes(` ${phrase} `);
    },
    stop() {
      session.abort(); session = new AbortController();
      queue.length = 0; echoUntil = 0; recent = '';
      state('idle');
    },
  };
}
