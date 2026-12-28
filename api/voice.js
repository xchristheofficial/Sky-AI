import supabase from './db-client.js';
import { clientRequest } from '../server/desktop-request.js';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';

export const maxDuration = 75;
let transcription, speech;
const options = { intraOpNumThreads: 2, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false };
async function loadListener() {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.cacheDir = tmpdir() + '/sky-asr';
  return pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', {
    dtype: 'q8', revision: '51eefc0af78b103839eda9e7e4f4186acc6517fe', session_options: options,
  });
}

async function loadSpeaker() {
  const base = 'https://huggingface.co/rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/en/en_US/kristin/medium/en_US-kristin-medium.onnx';
  const get = async (suffix, digest) => {
    const result = await fetch(base + suffix, { signal: AbortSignal.timeout(25000) });
    const data = Buffer.from(await result.arrayBuffer());
    if (!result.ok || createHash('sha256').update(data).digest('hex') !== digest) throw new Error('Voice model unavailable');
    return data;
  };
  const [{ Tensor, InferenceSession }, { phonemize }, config, weights] = await Promise.all([
    import('onnxruntime-node'), import('phonemizer'),
    get('.json', '5681426d4aead22195de70531eeeeddb46493cfaffc5764b2ea3db73428b651c'),
    get('', '5849957f929cbf720c258f8458692d6103fff2f0e3d3b19c8259474bb06a18d4'),
  ]);
  const voice = await InferenceSession.create(weights, options);
  const { phoneme_id_map: phones, audio } = JSON.parse(config.toString());
  return async text => {
    const phonemes = await phonemize(text, 'en-us');
    const ids = [1, 0];
    for (const char of phonemes.join(', ').slice(0, 480)) if (phones[char]) ids.push(...phones[char], 0);
    ids.push(2);
    if (ids.length < 6) return { pcm: '', rate: audio.sample_rate };
    const { output } = await voice.run({
      input: new Tensor('int64', ids.map(BigInt), [1, ids.length]), input_lengths: new Tensor('int64', [BigInt(ids.length)], [1]),
      scales: new Tensor('float32', [.52, .99, .44], [3]),
    });
    const samples = Int16Array.from(output.data, v => Math.max(-32768, Math.min(32767, Math.round(v * 32767))));
    return { pcm: Buffer.from(samples.buffer).toString('base64'), rate: audio.sample_rate };
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  const input = clientRequest(req, res);
  if (!input) return;
  if (input.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const id = input.workspace;
    if (!/^[a-f0-9-]{36}$/i.test(id)) return res.status(401).json({ error: 'Reopen Sky to use voice.' });
    const { data, error } = await supabase.from('sky_workspaces').select('id').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(401).json({ error: 'Reopen Sky to use voice.' });
    const { speak, audio, warm } = input.body ?? {};
    // Share in-flight loads with the first real utterance. A warmup contains no audio.
    if (warm === 'speak' || (typeof speak === 'string' && speak.trim() && speak.length <= 340)) {
      speech ??= loadSpeaker().catch(err => { speech = undefined; throw err; });
      const say = await speech;
      return res.status(200).json(warm === 'speak' ? { ready: true } : await say(speak));
    }
    if (warm === 'listen') {
      transcription ??= loadListener().catch(err => { transcription = undefined; throw err; });
      await transcription;
      return res.status(200).json({ ready: true });
    }
    if (typeof audio !== 'string' || audio.length > 1150000) return res.status(400).json({ error: 'Please send a short audio clip.' });
    // 16-bit mono PCM at 16 kHz. The waveform never enters storage or chat history.
    const bytes = Buffer.from(audio, 'base64');
    if (bytes.length < 4000 || bytes.length % 2) return res.status(400).json({ error: 'I didn’t catch that. Try speaking again.' });
    const samples = Float32Array.from(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2), n => n / 32768);
    transcription ??= loadListener().catch(err => { transcription = undefined; throw err; });
    const result = await (await transcription)(samples, { max_new_tokens: 140, do_sample: false, num_beams: 1 });
    return res.status(200).json({ text: result.text.trim() });
  } catch (error) {
    console.error('Voice inference error:', error.name);
    return res.status(503).json({ error: 'Voice processing is temporarily unavailable. Try again or type a message.' });
  }
}
