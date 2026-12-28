import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, Mic, MicOff, PhoneOff, Square, X } from 'lucide-react';
import { api, requestSky } from '../lib/api';
import { showDialog } from '../lib/dialog';
import { listenLive, liveSpeaker, nextPhrase, type Playback } from '../lib/liveSpeech';
import type { Turn } from '../lib/types';

type Props = { messages: Turn[]; generating: boolean; status: string; error: string; onClose: () => void; onSend: (text: string) => void; onInterrupt: () => void };

function encode(frames: Float32Array[], rate: number) {
  const samples = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
  let offset = 0;
  for (const frame of frames) { samples.set(frame, offset); offset += frame.length; }
  const pcm = Int16Array.from({ length: Math.floor(samples.length * 16000 / rate) }, (_, i) => Math.round(Math.max(-1, Math.min(1, samples[Math.floor(i * rate / 16000)])) * 32767));
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function spoken(s: string) {
  return s.replace(/```[\s\S]*?(?:```|$)/g, 'I’ve put the code in our chat.').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\d)\s*[×*]\s*(?=\d)/g, '$1 times ').replace(/(\d)\s*\+\s*(?=\d)/g, '$1 plus ')
    .replace(/(\d)\s*÷\s*(?=\d)/g, '$1 divided by ').replace(/\s+=\s+/g, ' equals ').replace(/≈/g, ' is about ')
    .replace(/https?:\/\/\S+|[#_`*~]|\[\d+\]/g, '').replace(/\s+/g, ' ').trim();
}

function SoundWave() {
  return <span className="voice-wave">{Array.from({ length: 10 }, (_, i) =>
    <i key={i} style={{ height: 10 + 34 * Math.sin(i * Math.PI / 10), animationDelay: `${-.16 * i}s` }} />)}</span>;
}

export function LiveVoice(props: Props) {
  const { messages, status, generating, error, onClose } = props;
  const [enabled, setEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [playback, setPlayback] = useState<Playback>('idle');
  const [interim, setInterim] = useState('');
  const speaking = playback === 'speaking';
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState('');
  const latest = useRef(props);
  const serverMic = useRef(false);
  const art = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const player = useRef<ReturnType<typeof liveSpeaker> | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const read = useRef(0);
  const playing = useRef(false);
  const boundary = useRef(Infinity);
  const pending = useRef('');
  const [startAt] = useState(messages.length);
  const last = messages.at(-1);
  const incoming = last?.role === 'assistant' ? last : undefined;
  useEffect(() => { latest.current = props; });
  const silence = useCallback(() => {
    player.current?.stop();
    read.current = 0;
    boundary.current = Infinity;
  }, []);
  const interrupt = useCallback(() => {
    pending.current = '';
    silence();
    if (latest.current.generating) latest.current.onInterrupt();
  }, [silence]);
  const submit = useCallback((text: string) => {
    silence();
    // Wait for the previous generator's abort to release the chat before
    // submitting a new turn. A fast final transcript must not be dropped.
    if (latest.current.generating) {
      pending.current = text;
      latest.current.onInterrupt();
      return;
    }
    pending.current = '';
    boundary.current = latest.current.messages.length;
    latest.current.onSend(text);
  }, [silence]);
  useEffect(() => {
    if (!generating && pending.current) submit(pending.current);
  }, [generating, submit]);

  useEffect(() => {
    const modal = dialog.current!;
    showDialog(modal);
    window.speechSynthesis?.cancel();
    // Unlock audio on the opening gesture, independently of microphone access.
    try {
      ctx.current = new AudioContext({ latencyHint: 'interactive' });
      void ctx.current.resume().catch(() => undefined);
    } catch { /* Device speech can still work without Web Audio. */ }
    player.current = liveSpeaker(ctx.current, next => {
      playing.current = next === 'speaking';
      setPlayback(next);
    }, n => art.current?.style.setProperty('--level', String(n)),
    () => setProblem('Couldn’t play audio. Check your speaker or read the transcript below.'));
    return () => {
      modal.close();
      player.current?.stop(); player.current = null;
      void ctx.current?.close().catch(() => undefined); ctx.current = null;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // Best effort only. Don't hold up the first turn for cold model downloads.
    const warm = new AbortController();
    void requestSky('response', 'POST', { warm: 'voice' }, warm.signal).catch(() => undefined);
    if (!window.speechSynthesis?.getVoices?.().length) void api('voice', 'POST', { warm: 'speak' }, warm.signal).catch(() => undefined);
    return () => warm.abort();
  }, [enabled]);

  useEffect(() => {
    if (muted) return;
    const session = new AbortController();
    const { signal } = session;
    let stream: MediaStream | undefined;
    let node: ScriptProcessorNode | undefined;
    const context = ctx.current;
    let processing = false;
    let frames: Float32Array[] = [];
    let voice = 0, quiet = 0, length = 0;
    const ready = () => { setEnabled(true); setProblem(''); };
    const listen = async () => {
      serverMic.current = true;
      try {
        if (!context) throw new Error('No audio device');
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        if (signal.aborted) { stream.getTracks().forEach(t => t.stop()); return; }
        void api('voice', 'POST', { warm: 'listen' }, signal).catch(() => undefined);
        void context.resume().catch(() => undefined);
        const source = context.createMediaStreamSource(stream);
        const rate = context.sampleRate;
        node = context.createScriptProcessor(1024, 1, 1);
        const reset = () => { frames = []; voice = 0; quiet = 0; length = 0; };
        node.onaudioprocess = e => {
          if (signal.aborted || processing) { reset(); return; }
          const frame = e.inputBuffer.getChannelData(0);
          const seconds = frame.length / rate;
          let energy = 0;
          for (const sample of frame) energy += sample * sample;
          const loud = Math.sqrt(energy / frame.length) > (playing.current ? .047 : .014);
          frames.push(frame.slice());
          if (!length) {
            if (frames.length > Math.ceil(.26 / seconds)) frames.shift();
            voice = loud ? voice + seconds : Math.max(0, voice - seconds * .7);
            if (voice < (playing.current ? .16 : .075)) return;
            interrupt(); setHearing(true); setProblem('');
          }
          length += seconds;
          quiet = loud ? 0 : quiet + seconds;
          if (quiet < (length < 4 ? .36 : .48) && length < 22) return;
          const tail = Math.max(0, Math.floor((quiet - .12) / seconds));
          const audio = encode(frames.slice(0, frames.length - tail), rate);
          processing = true; reset(); setHearing(false); setTranscribing(true);
          void api<{ text: string }>('voice', 'POST', { audio }, signal).then(({ text }) => {
            if (!signal.aborted && text.trim() && !/^\s*(?:\[.*\]|\(.*\))\s*$/.test(text)) submit(text.trim());
            else if (!signal.aborted) setProblem('I didn’t catch that. Please repeat it.');
          }).catch(() => { if (!signal.aborted) setProblem('I couldn’t transcribe that. Try again or type below.'); })
            .finally(() => { processing = false; if (!signal.aborted) setTranscribing(false); });
        };
        source.connect(node); node.connect(context.destination);
        stream.getAudioTracks().forEach(track => { track.onended = () => { if (!signal.aborted) { setHearing(false); setEnabled(false); setProblem('Microphone disconnected.'); } }; });
        ready();
      } catch (err) {
        stream?.getTracks().forEach(t => t.stop());
        if (signal.aborted) return;
        setEnabled(false);
        setProblem(err instanceof DOMException && err.name === 'NotAllowedError' ? 'Allow microphone access in your browser. If you’re in a preview, open Sky in its own tab.' : 'No microphone available. Connect one or type below for spoken replies.');
      }
    };
    if (serverMic.current) void listen();
    else listenLive(signal, ready, (text, final) => {
      if (signal.aborted || player.current?.echoes(text)) return;
      if (!final) interrupt();
      setHearing(!final);
      setInterim(final ? '' : text);
      if (final) submit(text);
    }, listen);
    return () => {
      session.abort();
      if (node) { node.onaudioprocess = null; node.disconnect(); }
      stream?.getTracks().forEach(t => t.stop());
    };
  }, [attempt, muted, interrupt, submit]);

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
    if (!incoming || messages.length <= boundary.current || (generating && incoming.text.includes('```'))) return;
    const response = incoming.image ? 'Your image is ready in the chat.' : spoken(incoming.text);
    while (read.current < response.length) {
      const part = nextPhrase(response.slice(read.current), !generating, read.current === 0);
      if (!part) break;
      read.current += part.length;
      player.current?.add(part.trim());
    }
  }, [generating, incoming, messages.length, interim]);
  const label = hearing ? 'I’m listening…' : transcribing ? 'Transcribing…' : speaking ? 'Sky is speaking' : playback === 'buffering' ? 'Preparing audio…' : generating ? status || 'Thinking…' : muted ? 'Microphone muted' : enabled ? 'Listening' : problem ? 'Voice paused' : 'Connecting…';
  return <dialog className="modal voice-modal" aria-label="Voice conversation" ref={dialog} onCancel={e => { e.preventDefault(); onClose(); }}>
    <header className="dialog-head"><h2><AudioLines size={20} />Live voice</h2><button className="icon-btn" onClick={onClose} aria-label="Close voice"><X size={19} /></button></header>
    <div className="voice-stage">
      <div ref={art} className={`voice-art${hearing ? ' pulsing' : ''}${speaking ? ' talking' : ''}`} aria-hidden="true">
        {speaking && <SoundWave />}
        <div className="voice-face"><img src="/sky-cloud.webp" alt="" />{speaking && <i />}</div>
        {speaking && <SoundWave />}
      </div>
      <strong role="status">{label}</strong>
      {problem ? <p className="voice-issue" role="alert">{problem} {!enabled && <button onClick={() => { setProblem(''); setAttempt(n => n + 1); }}>Retry microphone</button>}</p> : <p>Speak in English. You can interrupt at any time.</p>}
      {error && !hearing && !transcribing && !/stopped/i.test(error) && <p className="voice-issue">{error}</p>}
      <div className="voice-transcript" ref={output}>{messages.slice(startAt).map((m, i) => <div key={i}><small>{m.role === 'user' ? 'You' : 'Sky AI'}</small>{m.image ? 'Image ready in chat.' : spoken(m.text)}</div>)}
        {interim && <div className="text-[var(--muted)]"><small>You</small>{interim}</div>}
      </div>
      <form className="voice-field" onSubmit={e => { e.preventDefault(); if (!typed.trim() || generating || transcribing) return; submit(typed.trim()); setTyped(''); }}>
        <input aria-label="Type in voice chat" placeholder="Or type here…" maxLength={1000} value={typed} onChange={e => setTyped(e.target.value)} />
        <button className="icon-btn" aria-label="Send in voice chat" disabled={!typed.trim() || generating || transcribing}><ArrowUp size={18} /></button>
      </form>
      <div className="voice-tools">
        <button className="icon-btn" onClick={() => { setMuted(!muted); setInterim(''); setTranscribing(false); setHearing(false); }} disabled={!enabled} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={muted} title={muted ? 'Unmute microphone' : 'Mute microphone'}>{muted ? <MicOff size={21} /> : <Mic size={21} />}</button>
        <button className="icon-btn hangup" aria-label="End voice conversation" title="End conversation" onClick={onClose}><PhoneOff size={22} /></button>
        <button className="icon-btn" title="Interrupt Sky" aria-label="Interrupt Sky" disabled={!generating && playback === 'idle'} onClick={interrupt}><Square size={17} fill="currentColor" /></button>
      </div>
      <small>Your browser’s speech service or Sky processes your voice. Sky doesn’t store audio.</small>
    </div>
  </dialog>;
}
