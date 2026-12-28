import supabase from './db-client.js';
import { createHash, randomUUID } from 'node:crypto';
import { Tokenizer } from '@huggingface/tokenizers';
import { PNG } from 'pngjs';
import { paint } from '../inference/paint.js';
import { workspaceOf } from '../server/desktop-request.js';

export const maxDuration = 300;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const bucket = supabase.storage.from('sky-files');
const base = 'Fcouprie/sdxs-512-texte-image/resolve/764f20782842d0b7927a605241c63850c37ad460/';
let ready;
let finishing;
let drawing = false;

// Only pinned public model files are fetched. Text, noise, inference and safety checks stay on this server.
async function weights(path, size, digest) {
  const response = await fetch('https://huggingface.co/' + path, { signal: AbortSignal.timeout(35000) });
  if (!response.ok || !response.body) throw new Error('Failed to load image model');
  const hash = createHash('sha256');
  const bytes = Buffer.alloc(size);
  let offset = 0;
  for await (const part of response.body) {
    bytes.set(part, offset);
    hash.update(part);
    offset += part.length;
  }
  if (offset !== size || hash.digest('hex') !== digest) throw new Error('Incorrect model file');
  return bytes;
}

async function session(...file) {
  const { InferenceSession } = await import('onnxruntime-node');
  return InferenceSession.create(await weights(...file), {
    executionProviders: ['cpu'], intraOpNumThreads: 2, interOpNumThreads: 1,
    enableCpuMemArena: false, enableMemPattern: false, logSeverityLevel: 3,
  });
}

function filters() {
  finishing ??= (async () => {
    const { Tensor } = await import('onnxruntime-node');
    const safety = await session('onnx-community/nsfw_image_detection-ONNX/resolve/1ceb3c7fe1e9f3f2507e6df577437f23a9149fd5/onnx/model_quantized.onnx', 87333629, 'd9afb1e057104e6cc8616d174f0f6a8b8b0389c839eea7d5efa4bdf1a77efd27');
    const upscale = await session('techycoder/realesrgan-general-x4v3/resolve/ec6f6298b4a0c6d9afcc01dca1aee8c1873f0e07/realesr-general-x4v3-dn50.onnx', 4858936, '152a44621a7906878d0a580c0347e8bcce78bafeb949af99383fba13e81f253a');
    return { Tensor, safety, upscale };
  })().catch(error => { finishing = undefined; throw error; });
  return finishing;
}

async function loadModels() {
  // Load in sequence to bound peak memory. Keep sessions warm for subsequent requests.
  const vocab = await weights(base + 'tokenizer/tokenizer.json', 3642245, '39f8b8dd34444cd7a8e6ef638b3302f81c451e4cf1c1a27a02e7a1777700b7af');
  const tokenizer = new Tokenizer(JSON.parse(vocab.toString()), { model_max_length: 77 });
  const clip = await session(base + 'onnx/text_encoder_int8.onnx', 342066926, 'a9b6c65156474bcc9fd5cf7b586ef58e7a67a1cd424d69a873450f93e53f439c');
  const unet = await session('kishanhk/sdxs-unet-u8/resolve/0903101eb523f805fb1189e0e3baa1d1b0e44561/unet_int8_u8.onnx', 329815241, '7cec21e485014269d49a37e0b360b6e9c57ff051f5afdbae3fde8995cf58fa80');
  const vae = await session(base + 'onnx/vae_decoder.onnx', 4912786, 'c321b1cc229615629ac31f705e6ae70c433f9cfee793c2903179a1f2ec3325cd');
  const ranker = await session('Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/model_quantized.onnx', 153695702, '0898a3facfdb27f0a041e57649b4989cfd094e4a0040d6ae75ed69917dfc7328');
  return { ...await filters(), tokenizer, clip, unet, vae, ranker };
}

function tokens(tokenizer, prompt) {
  const ids = tokenizer.encode(prompt).ids.slice(0, 77).map(BigInt);
  ids[ids.length - 1] = 49407n;
  return ids;
}

async function candidate({ Tensor, tokenizer, clip, unet, vae, safety, ranker }, prompt, target) {
  const input = new BigInt64Array(77).fill(49407n);
  input.set(tokens(tokenizer, prompt));
  const encoded = await clip.run({ input_ids: new Tensor('int64', input, [1, 77]) });
  // SDXS-512: one denoising step at t=999 followed by the tiny autoencoder.
  const shape = [1, 4, 64, 64];
  const noise = Float32Array.from({ length: 4 * 64 * 64 }, () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
  const predicted = await unet.run({
    sample: new Tensor('float32', noise, shape), timestep: new Tensor('int64', [999n], []),
    encoder_hidden_states: encoded[clip.outputNames[0]],
  });
  const epsilon = predicted[unet.outputNames[0]].data;
  const alpha = 0.00466009508818388;
  const latent = noise.map((v, i) => (v - Math.sqrt(1 - alpha) * epsilon[i]) / Math.sqrt(alpha));
  const decoded = await vae.run({ latents: new Tensor('float32', latent, shape) });
  const pixels = decoded[vae.outputNames[0]].data;
  const area = 512 * 512;
  const normalized = new Float32Array(3 * 224 * 224);
  for (let i = 0; i < 224 * 224; i++) {
    const x = Math.floor((i % 224 + 0.5) * 512 / 224);
    const y = Math.floor((Math.floor(i / 224) + 0.5) * 512 / 224);
    for (let c = 0; c < 3; c++) normalized[c * 224 * 224 + i] = Math.min(1, Math.max(-1, pixels[c * area + y * 512 + x]));
  }
  const { logits } = await safety.run({ pixel_values: new Tensor('float32', normalized, [1, 3, 224, 224]) });
  if (!(logits.data[0] - logits.data[1] > 2)) return null;
  // Measure alignment with the actual request, not the composition hints.
  const mean = [.48145466, .4578275, .40821073], scale = [.26862954, .26130258, .27577711];
  for (let i = 0; i < normalized.length; i++) {
    const channel = Math.floor(i / 50176);
    normalized[i] = ((normalized[i] + 1) * .5 - mean[channel]) / scale[channel];
  }
  const scores = await ranker.run({
    pixel_values: new Tensor('float32', normalized, [1, 3, 224, 224]),
    input_ids: new Tensor('int64', target, [1, target.length]),
    attention_mask: new Tensor('int64', new BigInt64Array(target.length).fill(1n), [1, target.length]),
  });
  return { pixels, score: scores.logits_per_image.data[0] };
}

async function render(prompt, style, stopped) {
  ready ??= loadModels().catch(error => { ready = undefined; throw error; });
  const models = await ready;
  const { Tensor, tokenizer, upscale } = models;
  const medium = {
    photo: 'editorial photograph, natural light, realistic textures, fine focus, 50mm lens',
    illustration: 'hand-drawn storybook illustration, expressive shapes, delicate details, rich colors',
    watercolor: 'watercolor on textured paper, delicate washes, natural pigment',
    render: '3D render, detailed materials, global illumination, soft shadows',
    pixel: 'pixel art, crisp pixel edges, carefully limited color palette',
  };
  const look = Object.hasOwn(medium, style) ? medium[style] : '';
  const target = tokens(tokenizer, [prompt, look].filter(Boolean).join(', '));
  let best;
  for (const composition of ['balanced composition, crisp details, beautiful lighting', 'depth, fine textures, subtle contrast, high detail', '']) {
    if (stopped()) return;
    const result = await candidate(models, [prompt, look, composition].filter(Boolean).join(', '), target);
    if (result && (!best || result.score > best.score)) best = result;
  }
  if (!best || stopped()) return;
  // Real-ESRGAN predicts a high-resolution RGB image, not a stretched thumbnail.
  const rgb = best.pixels.map(v => Math.min(1, Math.max(0, (v + 1) / 2)));
  const { output } = await upscale.run({ input: new Tensor('float32', rgb, [1, 3, 512, 512]) });
  const area = 2048 * 2048;
  const png = new PNG({ width: 2048, height: 2048 });
  for (let i = 0; i < area; i++) {
    for (let c = 0; c < 3; c++) png.data[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, output.data[c * area + i])));
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png, { colorType: 2, deflateLevel: 6 });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store, no-transform');
  const workspace = workspaceOf(req);
  if (!uuid.test(workspace)) return res.status(401).json({ error: 'Reopen your workspace to use images.' });
  try {
    if (req.method === 'GET') {
      const { id } = req.query;
      if (!uuid.test(id)) return res.status(400).json({ error: 'Invalid image.' });
      const path = `${workspace}/${id}.png`;
      let signed = await bucket.createSignedUrl(path, 300);
      if (signed.error) signed = await supabase.storage.from('sky-images').createSignedUrl(path, 300);
      if (signed.error || !signed.data) return res.status(404).json({ error: 'Image not found.' });
      return res.status(200).json({ src: signed.data.signedUrl });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const { prompt, temporary, style } = req.body || {};
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 420) return res.status(400).json({ error: 'Describe an image in 1–420 characters.' });
    const clean = prompt.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim();
    if (/\b(?:nsfw|sexual\w*|child\s*abuse|nude\w*|nudity|naked|undress\w*|unclothed|topless|lewd|nipslip|lingerie|erotic\w*|fetish\w*|sexy|hentai|porn\w*|xxx|gore|behead\w*|explicit|genitals?|breasts?|nipples?|loli\w*)\b/i.test(clean)) return res.status(422).json({ error: 'Sky can only create non-explicit images. Please change your description.' });
    const { data: owner, error } = await supabase.from('sky_workspaces').select('id').eq('id', workspace).maybeSingle();
    if (error) throw error;
    if (!owner) return res.status(401).json({ error: 'Reopen your workspace to generate an image.' });
    if (drawing) return res.status(429).json({ error: 'Another image is rendering. Try again in a moment.' });
    drawing = true;
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    const stream = req.body.stream === true;
    const send = packet => { if (stream && !res.destroyed) res.write(JSON.stringify(packet) + '\n'); };
    const progress = status => send({ status });
    let heartbeat;
    try {
      // Stream actual stage changes to new clients. Older desktop clients still
      // receive the same JSON or binary PNG response as before.
      if (stream) {
        res.status(200).setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        progress('Interpreting your description');
        heartbeat = setInterval(() => send({}), 12000);
      }
      let png;
      try {
        png = await paint(clean, style, filters, progress, abort.signal);
      } catch (err) {
        if (abort.signal.aborted || res.destroyed) return;
        console.error('High-detail renderer unavailable:', err.message?.slice(0, 110));
        progress('High-detail rendering unavailable · using the fast model');
        png = await render(clean, typeof style === 'string' ? style : '', () => res.destroyed);
      }
      if (res.destroyed) return;
      if (!png) {
        const error = 'The generated image didn’t pass the safety check. Try a different description.';
        if (stream) { send({ error }); return res.end(); }
        return res.status(422).json({ error });
      }
      progress('Preparing the full-resolution PNG');
      if (temporary === true) {
        if (stream) {
          const encoded = png.toString('base64');
          for (let i = 0; i < encoded.length; i += 65536) send({ png: encoded.slice(i, i + 65536) });
          send({ done: true });
          return res.end();
        }
        // Keep temporary images out of storage. Stream the same full PNG that
        // the save action uses, without a lossy canvas or base64 proxy response.
        res.status(200);
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', 'attachment; filename="sky-image.png"');
        for (let i = 0; i < png.length; i += 65536) res.write(png.subarray(i, i + 65536));
        return res.end();
      }
      const image = randomUUID();
      const { error: uploadError } = await bucket.upload(`${workspace}/${image}.png`, png, { contentType: 'image/png' });
      if (uploadError) throw uploadError;
      if (stream) { send({ image, done: true }); return res.end(); }
      return res.status(201).json({ image });
    } finally { clearInterval(heartbeat); drawing = false; }
  } catch (error) {
    if (res.destroyed) return;
    console.error('Image generation failed:', error.name, error.code || error.message?.slice(0, 95));
    if (res.headersSent) return res.end(JSON.stringify({ error: 'Sky couldn’t finish rendering this image. Please try again.' }) + '\n');
    return res.status(503).json({ error: 'Sky couldn’t generate this image. Please try again in a moment.' });
  }
}
